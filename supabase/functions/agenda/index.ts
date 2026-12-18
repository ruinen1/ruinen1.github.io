// Persoonlijke agendalink (iCalendar). Wedstrijden, trainingen en (als het onderdeel aan staat) verjaardagen.
// Persoonlijk: afgemeld staat er met ❌ in, bij een wedstrijd zonder antwoord staat een ❓.
// Alleen voor actieve teamleden met een eigen, geheime sleutel.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
// Datum (jjjjmmdd) in Nederlandse tijd, voor wedstrijden waarvan de aftrap nog niet bekend is (hele dag)
const datum = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).replace(/-/g, '');
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

Deno.serve(async (req) => {
  const sleutel = new URL(req.url).searchParams.get('k') ?? '';
  if (!/^[0-9a-f]{48}$/.test(sleutel)) return new Response('Niet gevonden', { status: 404 });
  const { data: s } = await db.from('agenda_sleutels').select('profiel_id').eq('sleutel', sleutel).maybeSingle();
  if (!s) return new Response('Niet gevonden', { status: 404 });
  const { data: p } = await db.from('profielen').select('status,speler_id').eq('id', s.profiel_id).maybeSingle();
  if (p?.status !== 'actief') return new Response('Niet gevonden', { status: 404 });

  const { data: instellingen } = await db.from('instellingen').select('sleutel,waarde').in('sleutel', ['verzamelen_thuis_min', 'verzamelen_uit_min']);
  const min = Object.fromEntries((instellingen ?? []).map((i) => [i.sleutel, Number(i.waarde)]));
  const { data: wedstrijden } = await db.from('wedstrijden').select('*').order('aftrap');
  const { data: ond } = await db.from('instellingen').select('waarde').eq('sleutel', 'onderdelen').maybeSingle();
  const ik = p.speler_id as string | null;
  const [{ data: antw }, { data: trainingen }, { data: afwezig }] = await Promise.all([
    ik ? db.from('afmeldingen').select('wedstrijd_id,antwoord').eq('speler_id', ik) : Promise.resolve({ data: [] }),
    db.from('trainingen').select('*').gte('begin', new Date(Date.now() - 60 * 864e5).toISOString()).order('begin'),
    ik ? db.from('trainingsafmeldingen').select('training_id').eq('speler_id', ik) : Promise.resolve({ data: [] }),
  ]);
  const antwoord = new Map((antw ?? []).map((a) => [a.wedstrijd_id, a.antwoord]));
  const nietBij = new Set((afwezig ?? []).map((a) => a.training_id));
  const nu = Date.now();
  const stempel = utc(new Date());

  const regels = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ruinen 1//Teamsite//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Ruinen 1', 'X-WR-TIMEZONE:Europe/Amsterdam', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H'];
  for (const w of wedstrijden ?? []) {
    const aftrap = new Date(w.aftrap);
    const verzamel = w.verzameltijd ? new Date(w.verzameltijd)
      : new Date(aftrap.getTime() - (w.ruinen_thuis ? min.verzamelen_thuis_min ?? 60 : min.verzamelen_uit_min ?? 75) * 60000);
    const eind = new Date(aftrap.getTime() + 105 * 60000);
    const mijn = antwoord.get(w.id);
    const toekomst = w.status === 'gepland' && aftrap.getTime() > nu;
    const teken = !ik || !ond?.waarde?.afmelden || !toekomst ? '' : mijn === 'nee' ? '❌ ' : mijn === 'ja' ? '' : '❓ ';
    const titel = `${w.status === 'afgelast' ? 'AFGELAST: ' : ''}${teken}${w.thuisteam} - ${w.uitteam}${w.status === 'gespeeld' && w.goals_thuis != null ? ` (${w.goals_thuis}-${w.goals_uit})` : ''}${teken === '❌ ' ? ' (afgemeld)' : ''}`;
    const plek = [w.sportpark, w.adres, w.plaats].filter(Boolean).join(', ');
    const uitleg0 = w.tijd_bekend ? `Verzamelen ${verzamel.toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' })}` : 'Aftrap nog niet bekend';
    const uitleg = uitleg0 + (teken === '❓ ' ? '\nJe hebt nog niet laten weten of je erbij bent: https://ruinen1.github.io/' : '');
    regels.push('BEGIN:VEVENT', `UID:${w.id}@ruinen1.github.io`, `DTSTAMP:${stempel}`,
      ...(w.tijd_bekend ? [`DTSTART:${utc(verzamel)}`, `DTEND:${utc(eind)}`] : [`DTSTART;VALUE=DATE:${datum(aftrap)}`, `DTEND;VALUE=DATE:${datum(new Date(aftrap.getTime() + 864e5))}`]),
      `SUMMARY:${esc(titel)}`,
      `DESCRIPTION:${esc(uitleg)}`, ...(plek ? [`LOCATION:${esc(plek)}`] : []),
      `STATUS:${w.status === 'afgelast' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
  }
  for (const t of trainingen ?? []) {
    const af = t.status === 'afgelast';
    const weg = nietBij.has(t.id);
    const titel = af ? 'AFGELAST: Training' : weg ? '❌ Training (afgemeld)' : '⚽ Training';
    const uitleg = [t.opmerking, weg && !af ? 'Je bent afgemeld. Toch erbij? Meld je aan op https://ruinen1.github.io/#/trainingen' : null].filter(Boolean).join('\n');
    regels.push('BEGIN:VEVENT', `UID:training-${t.id}@ruinen1.github.io`, `DTSTAMP:${stempel}`,
      `DTSTART:${utc(new Date(t.begin))}`, `DTEND:${utc(new Date(t.eind))}`, `SUMMARY:${esc(titel)}`,
      ...(uitleg ? [`DESCRIPTION:${esc(uitleg)}`] : []), ...(t.locatie ? [`LOCATION:${esc(t.locatie)}`] : []),
      `STATUS:${af ? 'CANCELLED' : 'CONFIRMED'}`, ...(weg ? ['TRANSP:TRANSPARENT'] : []), 'END:VEVENT');
  }
  if (ond?.waarde?.verjaardagen && ond?.waarde?.verjaardagen_agenda) {
    const { data: jarigen } = await db.from('spelers').select('id,naam,verjaardag_dag,verjaardag_maand').eq('actief', true).not('verjaardag_dag', 'is', null);
    const twee = (n: number) => String(n).padStart(2, '0');
    for (const j of jarigen ?? []) {
      const schrikkel = j.verjaardag_maand === 2 && j.verjaardag_dag === 29;
      const begin = `2024${twee(j.verjaardag_maand)}${twee(j.verjaardag_dag)}`;
      const volgende = new Date(Date.UTC(2024, j.verjaardag_maand - 1, j.verjaardag_dag + 1));
      regels.push('BEGIN:VEVENT', `UID:verjaardag-${j.id}@ruinen1.github.io`, `DTSTAMP:${utc(new Date(Date.UTC(2026, 0, 1)))}`,
        `DTSTART;VALUE=DATE:${begin}`, `DTEND;VALUE=DATE:${volgende.toISOString().slice(0, 10).replace(/-/g, '')}`,
        schrikkel ? 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1' : 'RRULE:FREQ=YEARLY',
        `SUMMARY:${esc(`🎉 ${j.naam} jarig`)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
  }
  regels.push('END:VCALENDAR');
  return new Response(regels.join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900' },
  });
});
