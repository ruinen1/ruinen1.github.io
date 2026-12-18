// Pushmeldingen naar telefoons van teamleden.
//   { actie: 'ronde' }               elk uur (pg_cron): kratje/hapjes de avond ervoor, aanmelden twee dagen ervoor
//   { actie: 'training', id }        training afgelast of verplaatst
//   { actie: 'wedstrijd', id }       wedstrijd afgelast of aftrap verschoven
//   { actie: 'rooster', tekst }      meerdere trainingen tegelijk aangepast (één seintje)
//   { actie: 'test' }                testmelding naar je eigen telefoon(s); met je eigen inlog
// Alleen met het ophaalgeheim, behalve 'test'. Elke melding gaat hooguit één keer uit (tabel intern.verstuurd).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const db = createClient(URL_SB, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SITE = 'https://ruinen1.github.io/';
const TZ = 'Europe/Amsterdam';
const antwoord = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, ...o }).format(d);
const dag = (d: Date) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
const tijd = (d: Date) => fmt(d, { hour: '2-digit', minute: '2-digit' });
const lokaleDatum = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const lokaalUur = (d: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(d));
const plusDagen = (datum: string, n: number) => { const d = new Date(datum + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

let sleutelsKlaar = false;
async function sleutels() {
  if (sleutelsKlaar) return;
  let { data } = await db.rpc('vapid_sleutels');
  if (!data?.geheim) {
    const k = webpush.generateVAPIDKeys();
    await db.rpc('zet_vapid', { p_publiek: k.publicKey, p_geheim: k.privateKey });
    ({ data } = await db.rpc('vapid_sleutels'));
  }
  webpush.setVapidDetails('mailto:voetbal.ruinen.1@gmail.com', data.publiek, data.geheim);
  sleutelsKlaar = true;
}

// Eén keer versturen: true als deze sleutel nieuw is
async function eersteKeer(sleutel: string) {
  const { data, error } = await db.rpc('eerste_keer', { p_sleutel: sleutel });
  if (error) throw new Error(error.message);
  return data === true;
}

type Bericht = { titel: string; tekst: string; url?: string; tag?: string };
async function stuur(profielen: string[] | null, soort: string, b: Bericht) {
  await sleutels();
  let q = db.from('push_abonnementen').select('*').contains('soorten', [soort]);
  if (profielen) { if (!profielen.length) return 0; q = q.in('profiel_id', profielen); }
  const { data: abos } = await q;
  // Alleen naar actieve teamleden
  const ids = [...new Set((abos ?? []).map((a) => a.profiel_id))];
  const { data: actief } = ids.length ? await db.from('profielen').select('id').in('id', ids).eq('status', 'actief') : { data: [] };
  const mag = new Set((actief ?? []).map((p) => p.id));
  let n = 0;
  for (const a of abos ?? []) {
    if (!mag.has(a.profiel_id)) continue;
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
        JSON.stringify({ titel: b.titel, tekst: b.tekst, url: b.url ?? SITE, tag: b.tag }), { TTL: 6 * 3600, urgency: 'normal' });
      n++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_abonnementen').delete().eq('endpoint', a.endpoint);
      else console.error('push mislukt', code, String(e).slice(0, 200));
    }
  }
  return n;
}

// Profielen (actief) bij spelers
async function profielenVan(spelerIds: string[]) {
  if (!spelerIds.length) return [];
  const { data } = await db.from('profielen').select('id').in('speler_id', spelerIds).eq('status', 'actief');
  return (data ?? []).map((p) => p.id);
}

async function ronde() {
  const nu = new Date();
  const vandaag = lokaleDatum(nu);
  const uur = lokaalUur(nu);
  const { data: inst } = await db.from('instellingen').select('sleutel,waarde').eq('sleutel', 'onderdelen').maybeSingle();
  const ond = (inst?.waarde ?? {}) as Record<string, boolean>;
  const { data: ws } = await db.from('wedstrijden').select('*').eq('status', 'gepland')
    .gte('aftrap', nu.toISOString()).lte('aftrap', new Date(nu.getTime() + 4 * 864e5).toISOString());
  const verslag: string[] = [];
  for (const w of ws ?? []) {
    const aftrap = new Date(w.aftrap);
    const datum = lokaleDatum(aftrap);
    const tegen = w.ruinen_thuis ? w.uitteam : w.thuisteam;
    // Kratje of hapjes: de avond ervoor vanaf 18 uur
    if (ond.koeljoppe && datum === plusDagen(vandaag, 1) && uur >= 18) {
      const rol = w.ruinen_thuis ? 'koeljoppe' : 'hapjes';
      const { data: rollen } = await db.from('wedstrijdrollen').select('speler_id').eq('wedstrijd_id', w.id).eq('rol', rol);
      const spelers = (rollen ?? []).map((r) => r.speler_id);
      if (spelers.length && await eersteKeer(`kratje:${w.id}`)) {
        const { data: namen } = await db.from('spelers').select('id,naam').in('id', spelers);
        const n = await stuur(await profielenVan(spelers), 'kratje', {
          titel: w.ruinen_thuis ? '🍺 Morgen kratje bier mee' : '🥨 Morgen hapjes voor de trein',
          tekst: `${(namen ?? []).map((x) => x.naam).join(' & ')}: jullie zijn aan de beurt (${w.ruinen_thuis ? 'thuis tegen' : 'uit bij'} ${tegen}).`,
          url: SITE + '#/kratje', tag: `kratje-${w.id}` });
        verslag.push(`kratje ${tegen}: ${n}`);
      }
    }
    // Aanmelden: twee dagen ervoor vanaf 19 uur, aan wie nog niet heeft gereageerd
    if (ond.afmelden && datum === plusDagen(vandaag, 2) && uur >= 19 && await eersteKeer(`aanmelden:${w.id}`)) {
      const [{ data: spelers }, { data: antw }] = await Promise.all([
        db.from('spelers').select('id').eq('actief', true).eq('gast', false),
        db.from('afmeldingen').select('speler_id').eq('wedstrijd_id', w.id),
      ]);
      const gereageerd = new Set((antw ?? []).map((a) => a.speler_id));
      const nog = (spelers ?? []).map((s) => s.id).filter((id) => !gereageerd.has(id));
      const n = await stuur(await profielenVan(nog), 'aanmelden', {
        titel: `Ben je er ${fmt(aftrap, { weekday: 'long' })} bij?`,
        tekst: `${w.thuisteam} – ${w.uitteam}, ${dag(aftrap)}${w.tijd_bekend ? ' om ' + tijd(aftrap) : ''}. Tik om je aan of af te melden.`,
        url: SITE + '#/', tag: `aanmelden-${w.id}` });
      verslag.push(`aanmelden ${tegen}: ${n}`);
    }
  }
  return verslag;
}

async function training(id: string) {
  const { data: t } = await db.from('trainingen').select('*').eq('id', id).maybeSingle();
  if (!t || new Date(t.begin) < new Date()) return 0;
  if (!await eersteKeer(`training:${id}:${t.status}:${t.begin}`)) return 0;
  const b = new Date(t.begin);
  const bericht = t.status === 'afgelast'
    ? { titel: '❌ Training afgelast', tekst: `De training van ${dag(b)} gaat niet door.${t.opmerking ? ' ' + t.opmerking : ''}` }
    : { titel: '🕒 Training gewijzigd', tekst: `Training ${dag(b)} om ${tijd(b)}${t.locatie ? ', ' + t.locatie : ''}.${t.opmerking ? ' ' + t.opmerking : ''}` };
  return stuur(null, 'training', { ...bericht, url: SITE + '#/trainingen', tag: `training-${id}` });
}

async function wedstrijd(id: string) {
  const { data: w } = await db.from('wedstrijden').select('*').eq('id', id).maybeSingle();
  if (!w || new Date(w.aftrap) < new Date()) return 0;
  if (!await eersteKeer(`wedstrijd:${id}:${w.status}:${w.aftrap}`)) return 0;
  const a = new Date(w.aftrap);
  const bericht = w.status === 'afgelast'
    ? { titel: '❌ Wedstrijd afgelast', tekst: `${w.thuisteam} – ${w.uitteam} (${dag(a)}) is afgelast.` }
    : { titel: '🕒 Aftrap gewijzigd', tekst: `${w.thuisteam} – ${w.uitteam}: ${dag(a)} om ${tijd(a)}.` };
  return stuur(null, 'wedstrijd', { ...bericht, url: SITE + '#/programma', tag: `wedstrijd-${id}` });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  const body = await req.json().catch(() => ({}));
  try {
    if (body.actie === 'test') {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data: u } = await db.auth.getUser(jwt);
      if (!u?.user) return new Response('Niet toegestaan', { status: 401, headers: cors(req) });
      const n = await stuurAlle(u.user.id);
      return new Response(JSON.stringify({ verstuurd: n }), { headers: { ...cors(req), 'Content-Type': 'application/json' } });
    }
    const { data: ok } = await db.rpc('ophaal_geheim_klopt', { p_geheim: req.headers.get('x-ophaal-geheim') ?? '' });
    if (!ok) return new Response('Niet toegestaan', { status: 401 });
    if (body.actie === 'ronde') return antwoord({ ok: true, verslag: await ronde() });
    if (body.actie === 'training' && body.id) return antwoord({ ok: true, verstuurd: await training(body.id) });
    if (body.actie === 'wedstrijd' && body.id) return antwoord({ ok: true, verstuurd: await wedstrijd(body.id) });
    if (body.actie === 'rooster' && typeof body.tekst === 'string') return antwoord({ ok: true, verstuurd: await stuur(null, 'training', { titel: '🕒 Trainingen aangepast', tekst: body.tekst.slice(0, 300), url: SITE + '#/trainingen', tag: 'rooster' }) });
    if (body.actie === 'sleutel') { await sleutels(); return antwoord({ ok: true }); }
    return antwoord({ fout: 'onbekende actie' }, 400);
  } catch (e) {
    console.error(e);
    return antwoord({ fout: String(e).slice(0, 300) }, 500);
  }
});

// Testmelding naar alle eigen abonnementen
async function stuurAlle(profiel: string) {
  await sleutels();
  const { data: abos } = await db.from('push_abonnementen').select('*').eq('profiel_id', profiel);
  let n = 0;
  for (const a of abos ?? []) {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
        JSON.stringify({ titel: '⚽ Ruinen 1', tekst: 'Meldingen werken! Je krijgt voortaan een seintje op deze telefoon.', url: SITE, tag: 'test' }), { TTL: 600 });
      n++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_abonnementen').delete().eq('endpoint', a.endpoint);
    }
  }
  return n;
}

function cors(req: Request) {
  const o = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': o === 'https://ruinen1.github.io' || o.startsWith('http://localhost') ? o : 'https://ruinen1.github.io',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}
