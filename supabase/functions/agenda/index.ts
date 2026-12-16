// Persoonlijke agendalink (iCalendar). Bevat alleen wedstrijdgegevens, geen namen.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

Deno.serve(async (req) => {
  const sleutel = new URL(req.url).searchParams.get('k') ?? '';
  if (!/^[0-9a-f]{48}$/.test(sleutel)) return new Response('Niet gevonden', { status: 404 });
  const { data: s } = await db.from('agenda_sleutels').select('profiel_id').eq('sleutel', sleutel).maybeSingle();
  if (!s) return new Response('Niet gevonden', { status: 404 });
  const { data: p } = await db.from('profielen').select('status').eq('id', s.profiel_id).maybeSingle();
  if (p?.status !== 'actief') return new Response('Niet gevonden', { status: 404 });

  const { data: instellingen } = await db.from('instellingen').select('sleutel,waarde').in('sleutel', ['verzamelen_thuis_min', 'verzamelen_uit_min']);
  const min = Object.fromEntries((instellingen ?? []).map((i) => [i.sleutel, Number(i.waarde)]));
  const { data: wedstrijden } = await db.from('wedstrijden').select('*').order('aftrap');

  const regels = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ruinen 1//Teamsite//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Ruinen 1', 'X-WR-TIMEZONE:Europe/Amsterdam', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H'];
  for (const w of wedstrijden ?? []) {
    const aftrap = new Date(w.aftrap);
    const verzamel = w.verzameltijd ? new Date(w.verzameltijd)
      : new Date(aftrap.getTime() - (w.ruinen_thuis ? min.verzamelen_thuis_min ?? 60 : min.verzamelen_uit_min ?? 75) * 60000);
    const eind = new Date(aftrap.getTime() + 105 * 60000);
    const titel = `${w.status === 'afgelast' ? 'AFGELAST: ' : ''}${w.thuisteam} - ${w.uitteam}${w.status === 'gespeeld' && w.goals_thuis != null ? ` (${w.goals_thuis}-${w.goals_uit})` : ''}`;
    const plek = [w.sportpark, w.adres, w.plaats].filter(Boolean).join(', ');
    const uitleg = w.tijd_bekend ? `Verzamelen ${verzamel.toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' })}` : 'Aftrap nog niet bekend';
    regels.push('BEGIN:VEVENT', `UID:${w.id}@ruinen1.github.io`, `DTSTAMP:${utc(new Date(w.bijgewerkt_op))}`,
      `DTSTART:${utc(w.tijd_bekend ? verzamel : aftrap)}`, `DTEND:${utc(eind)}`, `SUMMARY:${esc(titel)}`,
      `DESCRIPTION:${esc(uitleg)}`, ...(plek ? [`LOCATION:${esc(plek)}`] : []),
      `STATUS:${w.status === 'afgelast' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
  }
  regels.push('END:VCALENDAR');
  return new Response(regels.join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900' },
  });
});
