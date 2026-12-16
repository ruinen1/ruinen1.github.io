// Ophaaltaak: leest de Ruinen 1-pagina op vvruinen.nl en werkt de database bij.
// Uitgangspunt: liever niets opslaan dan iets fouts. Elk onderdeel wordt apart gecontroleerd.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { ONS, Melding, leesTeampagina, leesWedstrijdpagina, weergavenaam, controleerStand } from './parser.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const BASIS = 'https://www.vvruinen.nl';
const TEAMPAGINA = `${BASIS}/ruinen-1`;
const UA = 'Mozilla/5.0 (compatible; Ruinen1-teamsite/1.0; +https://ruinen1.github.io)';
const wacht = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function haal(url: string): Promise<string> {
  let laatste = '';
  for (const pauze of [0, 2000, 5000]) {
    if (pauze) await wacht(pauze);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
      const t = await r.text();
      if (r.ok && !/kritieke fout/i.test(t)) return t;
      laatste = /kritieke fout/i.test(t) ? `clubsite geeft een foutpagina (status ${r.status})` : `status ${r.status}`;
    } catch (e) {
      laatste = String(e);
    }
  }
  throw new Error(`${url}: ${laatste}`);
}

Deno.serve(async (req) => {
  const { data: ok } = await db.rpc('ophaal_geheim_klopt', { p_geheim: req.headers.get('x-ophaal-geheim') ?? '' });
  if (!ok) return new Response('Niet toegestaan', { status: 401 });
  const planner = (await req.json().catch(() => ({})))?.planner ?? 'onbekend';

  const { data: ronde } = await db.from('ophaalrondes').insert({ planner }).select('id').single();
  const meldingen: Melding[] = [];
  let status: 'gelukt' | 'afgekeurd' | 'mislukt' = 'gelukt';
  let momentopname: unknown = null;

  try {
    const { data: seizoen } = await db.from('seizoenen').select('id,start').eq('actief', true).single();
    const seizoenStart = Number(String(seizoen!.start).slice(0, 4));
    const html = await haal(TEAMPAGINA);
    if (!html.includes(ONS)) throw new Error('teampagina bevat Ruinen 1 niet');
    const gelezen = leesTeampagina(html, seizoenStart, meldingen);

    const stand = controleerStand(gelezen.stand as Record<string, number | string>[], meldingen);
    const seizoenEind = `${seizoenStart + 1}-06-30`, seizoenBegin = `${seizoenStart}-07-01`;
    const wedstrijden = gelezen.wedstrijden.filter((w) => {
      const binnen = String(w.datum) >= seizoenBegin && String(w.datum) <= seizoenEind;
      if (!binnen) meldingen.push({ onderdeel: 'wedstrijden', tekst: `datum buiten seizoen overgeslagen: ${w.datum}` });
      return binnen;
    });
    if (!stand.length && !wedstrijden.length) throw new Error('niets bruikbaars gevonden op de teampagina');

    // Wedstrijdpagina's: alleen voor uitslagen zonder sportpark, max. 3 per ronde
    const { data: bekend } = await db.from('wedstrijden').select('wedstrijdcode').not('sportpark', 'is', null).not('wedstrijdcode', 'is', null);
    const alBekend = new Set((bekend ?? []).map((b) => b.wedstrijdcode));
    const spelers = new Map<string, { sportlink_naam: string; naam: string; functie: string }>();
    for (const code of gelezen.codes.filter((c) => !alBekend.has(c)).slice(0, 3)) {
      try {
        const d = leesWedstrijdpagina(await haal(`${BASIS}/match-details?wedstrijdcode=${code}`));
        const w = wedstrijden.find((x) => x.wedstrijdcode === code);
        if (w) Object.assign(w, { sportpark: d.sportpark, adres: d.adres, plaats: d.plaats });
        const onzeKant = (w?.thuisteam === ONS) ? 'thuisteam' : 'uitteam';
        for (const s of d.lijsten.find((l) => l.titel === onzeKant)?.spelers ?? []) {
          spelers.set(s.sportlink_naam, { ...s, naam: weergavenaam(s.sportlink_naam) });
        }
      } catch (e) {
        meldingen.push({ onderdeel: `wedstrijd ${code}`, tekst: String(e) });
      }
    }

    const payload = {
      stand, wedstrijden, spelers: [...spelers.values()],
      tegenstanders: [...gelezen.tegenstanders].map(([naam, clubcode]) => ({ naam, clubcode })),
    };
    momentopname = payload;
    const { data: resultaat, error } = await db.rpc('importeer_ophaalronde', { p: payload });
    if (error) throw new Error(`opslaan mislukt: ${error.message}`);
    meldingen.push({ onderdeel: 'opslaan', tekst: JSON.stringify(resultaat) });
    await db.rpc('bewaar_paginakopie', { p_url: TEAMPAGINA, p_html: html });
    if (meldingen.some((m) => m.tekst.startsWith('afgekeurd'))) status = 'afgekeurd';
  } catch (e) {
    status = 'mislukt';
    meldingen.push({ onderdeel: 'algemeen', tekst: String(e) });
  }

  await db.from('ophaalrondes').update({ status, meldingen, momentopname, klaar_op: new Date().toISOString() }).eq('id', ronde!.id);
  const nu = new Date().toISOString();
  await db.from('sitestatus').update(status === 'gelukt'
    ? { laatst_gelukt: nu, laatste_poging: nu, storing: null }
    : { laatste_poging: nu, storing: status === 'mislukt' ? 'De clubsite is niet bereikbaar; dit zijn de laatst bekende gegevens.' : null }).eq('id', 1);

  return Response.json({ status, meldingen });
});
