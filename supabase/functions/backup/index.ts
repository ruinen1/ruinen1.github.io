// Wekelijkse back-up van alle teamgegevens naar de (besloten) opslag 'backups'.
// Alleen aan te roepen met het ophaalgeheim (pg_cron). De 10 nieuwste back-ups blijven bewaard.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const TABELLEN = ['seizoenen', 'wedstrijden', 'stand', 'spelers', 'opstellingen', 'doelpunten', 'kaarten', 'wedstrijdrollen', 'kratje',
  'taakrooster', 'opvallend', 'afmeldingen', 'afmeldredenen', 'statuten', 'vrijstellingen', 'blakers', 'instellingen', 'profielen',
  'uitnodigingen', 'toegangsaanvragen', 'tegenstanders', 'trainingsschema', 'trainingsrust', 'trainingen', 'trainingsafmeldingen',
  'trainingsredenen', 'motm_stemmen', 'mededelingen'];
const BEWAREN = 10;
const antwoord = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const { data: ok } = await db.rpc('ophaal_geheim_klopt', { p_geheim: req.headers.get('x-ophaal-geheim') ?? '' });
  if (!ok) return antwoord({ fout: 'Niet toegestaan' }, 401);
  try {
    const uit: Record<string, unknown> = { gemaakt_op: new Date().toISOString() };
    for (const t of TABELLEN) {
      const rijen: unknown[] = [];
      for (let van = 0; ; van += 1000) {
        const { data, error } = await db.from(t).select('*').range(van, van + 999);
        if (error) { uit[t] = { fout: error.message }; break; }
        rijen.push(...data);
        if (data.length < 1000) { uit[t] = rijen; break; }
      }
    }
    const naam = `ruinen1-${new Date().toISOString().slice(0, 10)}.json`;
    const { error } = await db.storage.from('backups').upload(naam, new Blob([JSON.stringify(uit)], { type: 'application/json' }), { upsert: true, contentType: 'application/json' });
    if (error) throw new Error(error.message);
    // Oude back-ups opruimen
    const { data: lijst } = await db.storage.from('backups').list('', { sortBy: { column: 'created_at', order: 'desc' }, limit: 100 });
    const weg = (lijst ?? []).slice(BEWAREN).map((f) => f.name);
    if (weg.length) await db.storage.from('backups').remove(weg);
    return antwoord({ ok: true, naam, verwijderd: weg.length });
  } catch (e) {
    return antwoord({ fout: String(e).slice(0, 300) }, 500);
  }
});
