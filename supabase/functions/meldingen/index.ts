// Pushmeldingen naar telefoons van teamleden.
//   { actie: 'ronde' }               elk uur (pg_cron): kratje/hapjes de avond ervoor, aanmelden twee dagen ervoor
//   { actie: 'training', id }        training afgelast of verplaatst
//   { actie: 'wedstrijd', id }       wedstrijd afgelast of aftrap verschoven
//   { actie: 'rooster', tekst }      meerdere trainingen tegelijk aangepast (één seintje)
//   { actie: 'mededeling', id }      mededeling van de trainer of beheerder
//   { actie: 'test' }                testmelding naar je eigen telefoon(s); met je eigen inlog
// Elk bericht komt ook in de berichtenlijst in de app (belletje), ook voor wie geen pushmeldingen heeft.
// Alleen met het ophaalgeheim, behalve 'test'. Elke melding gaat hooguit één keer uit (tabel intern.verstuurd).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';
import nodemailer from 'npm:nodemailer@6.9.16';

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

type Bericht = { titel: string; tekst: string; url?: string; tag?: string; acties?: { action: string; title: string }[] };
async function stuur(profielen: string[] | null, soort: string, b: Bericht) {
  // Altijd in de berichtenlijst van de app
  if (!profielen || profielen.length) {
    await db.from('berichten').insert({ titel: b.titel.slice(0, 120), tekst: b.tekst.slice(0, 400), url: b.url ?? SITE, ontvangers: profielen });
  }
  await sleutels();
  // 'altijd' (beveiliging, toegangsaanvragen) gaat naar elk apparaat; de rest alleen als die soort aanstaat
  let q = soort === 'altijd' ? db.from('push_abonnementen').select('*') : db.from('push_abonnementen').select('*').contains('soorten', [soort]);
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
        JSON.stringify({ titel: b.titel, tekst: b.tekst, url: b.url ?? SITE, tag: b.tag, acties: b.acties, soort }), { TTL: 6 * 3600, urgency: 'normal' });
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
  if (uur >= 4 && await eersteKeer(`opruimen:${vandaag}`)) verslag.push(`foto's opgeruimd: ${await opruimen()}`);
  // Alleen de blakers-omgeving in gebruik: geen herinneringen, takenlijst of storingsmeldingen van de teamsite
  const { data: ab } = await db.from('instellingen').select('waarde').eq('sleutel', 'alleen_blakers').maybeSingle();
  if (ab?.waarde === true) { verslag.push('alleen blakers', ...await blakerRonde(vandaag, uur)); return verslag; }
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
        url: SITE + '#/w/' + w.id, tag: `aanmelden-${w.id}`,
        acties: [{ action: 'ja', title: '✅ Ik ben erbij' }, { action: 'nee', title: '❌ Kan niet' }] });
      verslag.push(`aanmelden ${tegen}: ${n}`);
    }
  }
  // Dagelijks om 19 uur: dringende beheertaken naar beheerders en trainers
  if (uur >= 19 && await eersteKeer(`taken:${vandaag}`)) {
    const { data: dringend } = await db.rpc('dringende_taken');
    if (dringend?.length) {
      const { data: staf } = await db.from('profielen').select('id').in('rol', ['beheerder', 'trainer']).eq('status', 'actief');
      const n = await stuur((staf ?? []).map((p) => p.id), 'beheer', {
        titel: `🗒️ ${dringend.length} beheertaak${dringend.length === 1 ? '' : 'en'} openstaand`,
        tekst: dringend.slice(0, 3).map((x: { titel: string }) => x.titel).join(' · '), url: SITE + '#/beheer', tag: 'beheertaken' });
      verslag.push(`beheertaken: ${n}`);
    }
  }
  // Storing in het ophalen: eigenaar(s) krijgen één keer per dag een seintje
  const { data: status } = await db.from('sitestatus').select('*').maybeSingle();
  const oud = !status?.laatst_gelukt || Date.now() - new Date(status.laatst_gelukt).getTime() > 36 * 3600e3;
  if (uur >= 8 && (status?.storing || oud) && await eersteKeer(`storing:${vandaag}`)) {
    const { data: eigenaren } = await db.from('profielen').select('id').eq('eigenaar', true).eq('status', 'actief');
    const n = await stuur((eigenaren ?? []).map((p) => p.id), 'beheer', {
      titel: '⚠️ Uitslagen en stand worden niet bijgewerkt',
      tekst: status?.storing || 'Het ophalen is al meer dan 36 uur niet gelukt. Kijk bij Beheer → Systeemstatus.', url: SITE + '#/beheer/status', tag: 'storing' });
    verslag.push(`storing: ${n}`);
  }
  return verslag;
}

async function mededeling(id: string) {
  const { data: m } = await db.from('mededelingen').select('*').eq('id', id).maybeSingle();
  if (!m || !await eersteKeer(`mededeling:${id}`)) return 0;
  return stuur(null, 'mededeling', { titel: '📌 Mededeling', tekst: m.tekst, url: SITE + '#/', tag: `mededeling-${id}` });
}

// Blakers: voor de transparantie krijgt het hele team een melding bij een nieuwe indiening,
// een beoordeling en een gegeven blaker.
const BLAKERS = SITE + 'blakers/';
async function indiening(id: string) {
  const { data: i } = await db.from('blaker_indieningen').select('*, blakers(reden), spelers(naam)').eq('id', id).maybeSingle();
  if (!i || i.status !== 'ingediend' || !await eersteKeer(`indiening:${i.foto_pad ?? id}`)) return 0;   // één melding per foto
  const { data: alle } = await db.from('blaker_indieningen').select('blakers(reden)').eq('foto_pad', i.foto_pad ?? '').eq('status', 'ingediend');
  const redenen = (alle?.length ? alle : [i]).map((x) => x.blakers?.reden).filter(Boolean).join(', ');
  return stuur(null, 'inlossen', { titel: '📸 Blaker ingediend', tekst: `${i.spelers?.naam ?? 'Iemand'} wil inlossen: ${redenen}. Bekijk de foto.`, url: BLAKERS + '#/indieningen', tag: `indiening-${id}` });
}
async function beoordeeld(id: string) {
  const { data: i } = await db.from('blaker_indieningen').select('*, blakers(reden), spelers(naam)').eq('id', id).maybeSingle();
  if (!i || i.status === 'ingediend' || !await eersteKeer(`beoordeeld:${i.foto_pad ?? id}:${i.status}`)) return 0;
  const goed = i.status === 'goedgekeurd';
  const wie = i.beoordeeld_door_naam ?? 'de commissieleider';
  return stuur(null, 'inlossen', {
    titel: goed ? '✅ Blaker ingelost' : '❌ Indiening afgekeurd',
    tekst: goed ? `${i.spelers?.naam ?? 'Iemand'}: ${i.blakers?.reden ?? 'blaker'} is ingelost (goedgekeurd door ${wie}).`
      : `${i.spelers?.naam ?? 'Iemand'}: ${i.blakers?.reden ?? 'blaker'} afgekeurd door ${wie}: ${i.reden ?? ''}`.trim(),
    url: BLAKERS + '#/indieningen', tag: `beoordeeld-${id}` });
}
// Gegeven blakers: in één keer aan meerdere spelers gegeven (zelfde reden, zelfde gever) = één melding
async function blaker(id: string) {
  const { data: b } = await db.from('blakers').select('*, spelers(naam)').eq('id', id).maybeSingle();
  if (!b) return 0;
  const van = new Date(new Date(b.aangemaakt_op).getTime() - 120e3).toISOString();
  let q = db.from('blakers').select('id, spelers(naam)').eq('reden', b.reden).gte('aangemaakt_op', van).lte('aangemaakt_op', b.aangemaakt_op);
  q = b.gegeven_door ? q.eq('gegeven_door', b.gegeven_door) : q.is('gegeven_door', null);
  const { data: groep } = await q;
  const ids = (groep ?? []).map((x) => x.id).sort();
  if (!await eersteKeer(`blakergroep:${ids[0] ?? id}`)) return 0;
  const namen = (groep?.length ? groep : [b]).map((x) => x.spelers?.naam).filter(Boolean);
  return stuur(null, 'blaker_nieuw', { titel: '🍺 Blaker gegeven', tekst: `${namen.join(', ')}: ${b.reden}${b.gegeven_door ? ` (door ${b.gegeven_door})` : ''}. Bezwaar kan binnen 48 uur.`, url: BLAKERS + '#/', tag: `blaker-${id}` });
}
async function bezwaar(id: string, beslist: boolean) {
  const { data: z } = await db.from('blaker_bezwaren').select('*, blakers(reden), spelers(naam)').eq('id', id).maybeSingle();
  if (!z || !await eersteKeer(`bezwaar:${id}:${z.status}`)) return 0;
  const wie = z.spelers?.naam ?? 'Iemand', wat = z.blakers?.reden ?? 'blaker';
  const b = !beslist
    ? { titel: '⚖️ Bezwaar gemaakt', tekst: `${wie} maakt bezwaar tegen "${wat}": ${z.reden}` }
    : z.status === 'toegekend'
      ? { titel: '⚖️ Bezwaar toegekend', tekst: `Blaker van ${wie} ("${wat}") vervalt. Besloten door ${z.beslist_door_naam ?? 'de commissieleider'}.` }
      : { titel: '⚖️ Bezwaar afgewezen', tekst: `Blaker van ${wie} ("${wat}") blijft staan. ${z.beslist_door_naam ?? 'De commissieleider'}: ${z.toelichting ?? ''}`.trim() };
  return stuur(null, 'bezwaar', { ...b, url: BLAKERS + '#/', tag: `bezwaar-${id}` });
}
// Verjaardag wijzigen: verzoek en beslissing zijn voor iedereen zichtbaar
async function verjaardag(id: string, beslist: boolean) {
  const { data: v } = await db.from('verjaardag_verzoeken').select('*, spelers(naam)').eq('id', id).maybeSingle();
  if (!v || !await eersteKeer(`verjaardag:${id}:${v.status}`)) return 0;
  const M = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const oud = v.oud_dag ? `${v.oud_dag} ${M[v.oud_maand - 1]}` : '?', nieuw = `${v.dag} ${M[v.maand - 1]}`;
  const wie = v.spelers?.naam ?? 'Iemand';
  const b = !beslist ? { titel: '🎂 Verjaardag wijzigen?', tekst: `${wie} wil zijn verjaardag van ${oud} naar ${nieuw}: ${v.reden}` }
    : v.status === 'goedgekeurd' ? { titel: '🎂 Verjaardag aangepast', tekst: `${wie}: ${oud} → ${nieuw} (goedgekeurd door ${v.beslist_door_naam ?? 'de commissieleider'}).` }
    : { titel: '🎂 Verjaardag blijft staan', tekst: `${wie} blijft op ${oud}. ${v.beslist_door_naam ?? 'De commissieleider'}: ${v.toelichting ?? ''}`.trim() };
  return stuur(null, 'verjaardag', { ...b, url: BLAKERS + '#/', tag: `verjaardag-${id}` });
}
// Nieuwe toegangsaanvraag: alleen naar de beheerders, zonder e-mailadres
async function aanvraag(id: string) {
  const { data: a } = await db.from('toegangsaanvragen').select('naam,status,aangevraagd_op').eq('id', id).maybeSingle();
  if (!a || a.status !== 'open' || !await eersteKeer(`aanvraag:${id}:${a.aangevraagd_op}`)) return 0;
  const { data: b } = await db.from('profielen').select('id').eq('rol', 'beheerder').eq('status', 'actief');
  return stuur((b ?? []).map((x) => x.id), 'toegang', { titel: '👤 Nieuwe aanvraag', tekst: `${a.naam} vraagt toegang tot de app. Toestaan of afwijzen kan direct vanuit deze melding.`, url: SITE + `#/beheer/toegang?aanvraag=${encodeURIComponent(id)}`, tag: `aanvraag-${id}`,
    acties: [{ action: 'goed', title: '✅ Toestaan' }, { action: 'af', title: '❌ Afwijzen' }] });
}
// Regel toegevoegd, gewijzigd of gearchiveerd: het hele team krijgt een melding (met de oude versie erbij)
async function regel(id: string, soort: string) {
  const { data: r } = await db.from('statuten').select('*').eq('id', id).maybeSingle();
  if (!r || !await eersteKeer(`regel:${id}:${r.gewijzigd_op}`)) return 0;
  const door = r.gewijzigd_door ? ` (door ${r.gewijzigd_door})` : '';
  const b = soort === 'insert' ? { titel: '📜 Nieuwe regel', tekst: `${r.tekst} = ${r.prijs} blaker${Number(r.prijs) === 1 ? '' : 's'}${door}` }
    : r.gearchiveerd ? { titel: '📜 Regel geschrapt', tekst: `${r.tekst}${door}` }
    : r.vorige_tekst != null && (r.vorige_tekst !== r.tekst || Number(r.vorige_prijs) !== Number(r.prijs))
      ? { titel: '📜 Regel aangepast', tekst: `Was: ${r.vorige_tekst} (${r.vorige_prijs}). Nu: ${r.tekst} (${r.prijs})${door}` }
      : { titel: '📜 Regel terug', tekst: `${r.tekst} (${r.prijs})${door}` };
  return stuur(null, 'regels', { ...b, url: BLAKERS + '#/statuten', tag: `regel-${id}` });
}
// Verwijderde blaker: bijbehorende foto's weghalen, maar alleen als niets anders ze nog gebruikt
async function ruimFotosOp(paden: string[]) {
  const weg: string[] = [];
  for (const pad of [...new Set(paden)].slice(0, 50)) {
    if (!/^[\w-]+\/[\w-]+\.(jpg|webp)$/.test(pad)) continue;
    const [{ count: a }, { count: b }, { count: c }] = await Promise.all([
      db.from('blakers').select('id', { count: 'exact', head: true }).eq('foto_pad', pad),
      db.from('blaker_indieningen').select('id', { count: 'exact', head: true }).eq('foto_pad', pad),
      db.from('blaker_indieningen').select('id', { count: 'exact', head: true }).eq('duim_pad', pad)]);
    if (!a && !b && !c) weg.push(pad);
  }
  if (weg.length) await db.storage.from('bewijzen').remove(weg);
  return weg.length;
}
// Inloggen met een wachtwoord: seintje aan de eigenaar van het account (push, berichtenlijst en, als er een
// mailwachtwoord is ingesteld als geheim SMTP_WACHTWOORD, ook een e-mail)
function apparaatNaam(ua: string) {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'een onbekend apparaat';
  const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return br ? `${br} op ${os}` : os;
}
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
async function mail(aan: string, onderwerp: string, tekst: string, knop?: { tekst: string; url: string }) {
  const ww = Deno.env.get('SMTP_WACHTWOORD');
  if (!ww) return false;
  const van = Deno.env.get('SMTP_GEBRUIKER') ?? 'voetbal.ruinen.1@gmail.com';
  const t = nodemailer.createTransport({ host: Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com', port: 465, secure: true, auth: { user: van, pass: ww } });
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#141B2D"><div style="background:#26314F;color:#fff;padding:16px 20px;border-radius:12px 12px 0 0;font-weight:700;font-size:18px">Blakers · Ruinen 1</div>
<div style="border:1px solid #E3E7F0;border-top:0;padding:20px;border-radius:0 0 12px 12px"><h2 style="margin:0 0 12px;font-size:18px">${esc(onderwerp)}</h2><p style="line-height:1.5">${esc(tekst)}</p>
${knop ? `<p><a href="${esc(knop.url)}" style="display:inline-block;background:#1F4FBF;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700">${esc(knop.tekst)}</a></p>` : ''}
<p style="color:#5B6478;font-size:12px">Deze mail is automatisch verstuurd door de blakers-app van Ruinen 1.</p></div></div>`;
  await t.sendMail({ from: `Blakers Ruinen 1 <${van}>`, to: aan, subject: onderwerp, text: tekst + (knop ? `\n\n${knop.tekst}: ${knop.url}` : ''), html });
  return true;
}
async function inlog(b: { gebruiker?: string; op?: string; apparaat?: string }) {
  const uid = String(b.gebruiker ?? ''); const op = new Date(b.op ?? Date.now());
  if (!uid || !await eersteKeer(`inlog:${uid}:${op.toISOString()}`)) return 0;
  const { data: p } = await db.from('profielen').select('id,status').eq('id', uid).maybeSingle();
  if (!p || p.status !== 'actief') return 0;
  const tekst = `Er is ingelogd met je wachtwoord op ${dag(op)} om ${tijd(op)}, met ${apparaatNaam(String(b.apparaat ?? ''))}. Was jij dit? Dan hoef je niets te doen. Was jij dit niet? Wijzig dan meteen je wachtwoord bij Mijn instellingen en laat het een beheerder weten.`;
  const n = await stuur([uid], 'beveiliging', { titel: '🔐 Ingelogd met je wachtwoord', tekst, url: BLAKERS + '#/instellingen', tag: `inlog-${op.getTime()}` });
  try {
    const { data: u } = await db.auth.admin.getUserById(uid);
    if (u?.user?.email) await mail(u.user.email, 'Er is ingelogd met je wachtwoord', tekst, { tekst: 'Naar Mijn instellingen', url: BLAKERS + '#/instellingen' });
  } catch (e) { console.error('mail mislukt', String(e).slice(0, 200)); }
  return n;
}
// Inloskoning(en): de meeste blakers ingelost tussen twee datums (gelijkspel = gedeelde kroon)
async function inloskoningen(vanaf: string, tot = '9999-12-31') {
  const { data } = await db.from('blakers').select('speler_id,prijs,ingelost_op,datum,spelers(naam)').eq('status', 'ingelost');
  const t: Record<string, number> = {}, naam: Record<string, string> = {};
  for (const b of data ?? []) {
    const d = b.ingelost_op ? lokaleDatum(new Date(b.ingelost_op)) : b.datum;
    if (d < vanaf || d > tot) continue;
    t[b.speler_id] = (t[b.speler_id] ?? 0) + Number(b.prijs); naam[b.speler_id] = b.spelers?.naam ?? '?';
  }
  const max = Math.max(0, ...Object.values(t));
  const ids = max ? Object.keys(t).filter((id) => t[id] === max).sort() : [];
  return { ids, namen: ids.map((id) => naam[id]), aantal: max };
}
// Seizoen afgesloten: de inloskoning bekendmaken, met een link naar ieders seizoen in cijfers
async function seizoen(id: string) {
  const { data: z } = await db.from('blaker_seizoenen').select('*').eq('seizoen', id).maybeSingle();
  if (!z || !await eersteKeer(`seizoen:${id}`)) return 0;
  const { data: sz } = await db.from('seizoenen').select('start,eind').eq('id', id).maybeSingle();
  const kon = sz ? await inloskoningen(sz.start, sz.eind) : { namen: [] as string[], aantal: 0 };
  const k = (z.klassement ?? []) as { naam: string; aantal: number }[];
  const meest = k.length ? k.filter((x) => x.aantal === k[0].aantal).map((x) => x.naam).join(' en ') : null;
  const tekst = [kon.namen.length ? `👑 Inloskoning: ${kon.namen.join(' en ')} (${kon.aantal} ingelost).` : null, meest ? `Meeste blakers: ${meest} (${k[0].aantal}).` : null,
    `In totaal ${z.ingelost} ingelost. Bekijk je seizoen in cijfers!`].filter(Boolean).join(' ');
  return stuur(null, 'regels', { titel: `🏁 Seizoen ${id.replace('-', '/')} afgesloten`, tekst, url: BLAKERS + '#/wrapped/' + id, tag: `seizoen-${id}` });
}
// Fotomuur: van goedgekeurde inlosfoto's een kleine versie maken (blijft bewaard als de grote na 60 dagen weg is)
async function maakDuimen() {
  const { data } = await db.from('blaker_indieningen').select('foto_pad').eq('status', 'goedgekeurd').is('duim_pad', null).not('foto_pad', 'is', null).limit(40);
  const paden = [...new Set((data ?? []).map((x) => x.foto_pad as string))].slice(0, 6);
  let n = 0;
  for (const pad of paden) {
    try {
      const naam = pad.split('/')[1].replace(/\.(jpg|webp)$/, '');
      const { data: blob, error } = await db.storage.from('bewijzen').download(pad);
      if (error || !blob) continue;
      const img = await Image.decode(new Uint8Array(await blob.arrayBuffer()));
      const f = Math.min(1, 480 / Math.max(img.width, img.height));
      if (f < 1) img.resize(Math.round(img.width * f), Math.round(img.height * f));
      const duim = `muur/${naam}.jpg`;
      const { error: e2 } = await db.storage.from('bewijzen').upload(duim, await img.encodeJPEG(72), { contentType: 'image/jpeg', upsert: true });
      if (e2) continue;
      await db.from('blaker_indieningen').update({ duim_pad: duim }).eq('foto_pad', pad);
      n++;
    } catch (_) { /* volgende keer opnieuw */ }
  }
  return n;
}
// Regel van de week/maand: zelfde keuze als in de app
const periodeNr = (modus: string, datum: string) => (modus === 'week' ? Math.floor((Date.parse(datum + 'T12:00:00Z') - Date.parse('2024-01-01T12:00:00Z')) / (7 * 864e5)) : Number(datum.slice(0, 4)) * 12 + Number(datum.slice(5, 7)) - 1);
// Dagelijkse blakers-taken: verjaardagsblaker, herinnering aan open blakers, zondagse samenvatting
async function blakerRonde(vandaag: string, uur: number) {
  const verslag: string[] = [];
  const [, m, d] = vandaag.split('-').map(Number);
  const dagVdWeek = new Date(vandaag + 'T12:00:00Z').getUTCDay();
  const duimen = await maakDuimen();
  if (duimen) verslag.push(`fotomuur: ${duimen}`);
  const { data: actief } = await db.from('seizoenen').select('id,start').eq('actief', true).maybeSingle();
  // 0a. Inloskoning gewisseld? (overdag; alleen een melding als er iemand bij komt)
  if (actief && uur >= 9 && uur <= 22) {
    const kon = await inloskoningen(actief.start);
    const { data: vorig } = await db.from('instellingen').select('waarde').eq('sleutel', 'inloskoning_nu').maybeSingle();
    const oud = (vorig?.waarde ?? {}) as { ids?: string[]; seizoen?: string };
    if (kon.ids.join(',') !== (oud.ids ?? []).join(',') || oud.seizoen !== actief.id) {
      await db.from('instellingen').upsert({ sleutel: 'inloskoning_nu', waarde: { ids: kon.ids, seizoen: actief.id } });
      const nieuw = kon.ids.filter((id) => !(oud.ids ?? []).includes(id));
      if (vorig && oud.seizoen === actief.id && nieuw.length) {
        await stuur(null, 'koning', { titel: '👑 Nieuwe inloskoning', tekst: `${kon.namen.join(' en ')} ${kon.ids.length > 1 ? 'delen' : 'draagt'} nu de kroon met ${kon.aantal} ingelost. Wie lost er in om hem af te pakken?`, url: BLAKERS + '#/', tag: 'inloskoning' });
        verslag.push('inloskoning');
      }
    }
  }
  // 0b. Regel van de week (maandag) of maand (de 1e), om 10 uur
  const { data: rv } = await db.from('instellingen').select('waarde').eq('sleutel', 'regel_van').maybeSingle();
  const modus = (rv?.waarde ?? 'maand') as string;
  if (uur >= 10 && ((modus === 'week' && dagVdWeek === 1) || (modus === 'maand' && d === 1))) {
    const nr = periodeNr(modus, vandaag);
    const { data: regels } = await db.from('statuten').select('id,tekst,prijs,volgorde').eq('gearchiveerd', false);
    const lijst = (regels ?? []).sort((a, b) => a.volgorde - b.volgorde || a.id.localeCompare(b.id));
    if (lijst.length && await eersteKeer(`regel-van:${modus}:${nr}`)) {
      const r = lijst[nr % lijst.length];
      const { count } = await db.from('blakers').select('id', { count: 'exact', head: true }).eq('regel_id', r.id).neq('status', 'vervallen').gte('datum', actief?.start ?? '2000-01-01');
      await stuur(null, 'regels', { titel: `📜 Regel van de ${modus}`, tekst: `${r.tekst} (${r.prijs}). Dit seizoen ${count ? count + '× gegeven' : 'nog door niemand overtreden'}.`, url: BLAKERS + '#/', tag: 'regel-van' });
      verslag.push(`regel van de ${modus}`);
    }
  }
  // 1. Jarig = blaker (vanaf 8 uur)
  if (uur >= 8) {
    const { data: regel } = await db.from('statuten').select('id,tekst,prijs').eq('gearchiveerd', false).ilike('tekst', 'jarig%').limit(1).maybeSingle();
    const { data: jarigen } = await db.from('spelers').select('id,naam').eq('actief', true).eq('gast', false).eq('verjaardag_dag', d).eq('verjaardag_maand', m);
    for (const s of (regel ? jarigen ?? [] : [])) {
      if (!await eersteKeer(`jarig:${s.id}:${vandaag}`)) continue;
      const { data: nieuw } = await db.from('blakers').insert({ speler_id: s.id, regel_id: regel!.id, reden: regel!.tekst, prijs: regel!.prijs, datum: vandaag, status: 'open', gegeven_door: 'Automatisch (verjaardag)', bron: 'automatisch' }).select('id').single();
      await stuur(null, 'verjaardag', { titel: `🎂 ${s.naam} is jarig!`, tekst: `Gefeliciteerd! Volgens de regels: jarig = blaker. Proost 🍺`, url: BLAKERS + '#/', tag: `jarig-${s.id}` });
      verslag.push(`jarig: ${s.naam}${nieuw ? '' : ' (blaker mislukt)'}`);
    }
  }
  // 2. Herinnering: blakers die langer dan 3 weken open staan (één keer per week, om 18 uur)
  if (uur >= 18) {
    const week = Math.floor(Date.parse(vandaag) / (7 * 864e5));
    const grens = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
    const { data: oud } = await db.from('blakers').select('speler_id').eq('status', 'open').lte('datum', grens);
    const per: Record<string, number> = {};
    for (const x of oud ?? []) per[x.speler_id] = (per[x.speler_id] ?? 0) + 1;
    for (const [sid] of Object.entries(per)) {
      if (!await eersteKeer(`herinnering:${sid}:${week}`)) continue;
      const { count } = await db.from('blakers').select('id', { count: 'exact', head: true }).eq('speler_id', sid).eq('status', 'open');
      await stuur(await profielenVan([sid]), 'herinnering', { titel: '🍺 Nog blakers open', tekst: `Je hebt nog ${count ?? per[sid]} blaker${(count ?? per[sid]) === 1 ? '' : 's'} open. Los ze in met een foto in de app.`, url: BLAKERS + '#/indienen', tag: 'herinnering' });
      verslag.push(`herinnering: ${sid}`);
    }
  }
  // 2b. Maandag 18 uur: wie zijn verjaardag nog niet heeft ingevuld, krijgt een seintje
  if (new Date(vandaag + 'T12:00:00Z').getUTCDay() === 1 && uur >= 18 && await eersteKeer(`verjaardag-invullen:${vandaag}`)) {
    const { data: zonder } = await db.from('spelers').select('id').eq('actief', true).eq('gast', false).is('verjaardag_dag', null);
    const ontvangers = await profielenVan((zonder ?? []).map((x) => x.id));
    if (ontvangers.length) {
      await stuur(ontvangers, 'herinnering', { titel: '🎂 Vul je verjaardag in', tekst: 'Je verjaardag staat nog niet in de app. Vul hem in bij Mijn instellingen (daarna staat hij vast).', url: BLAKERS + '#/instellingen', tag: 'verjaardag-invullen' });
      verslag.push(`verjaardag invullen: ${ontvangers.length}`);
    }
  }
  // 3. Zondag 20 uur: samenvatting van de week
  if (new Date(vandaag + 'T12:00:00Z').getUTCDay() === 0 && uur >= 20 && await eersteKeer(`samenvatting:${vandaag}`)) {
    const weekGeleden = new Date(Date.now() - 7 * 864e5).toISOString();
    const [{ count: nieuw }, { count: ingelost }, { data: open }] = await Promise.all([
      db.from('blakers').select('id', { count: 'exact', head: true }).gte('aangemaakt_op', weekGeleden),
      db.from('blaker_indieningen').select('id', { count: 'exact', head: true }).eq('status', 'goedgekeurd').gte('beoordeeld_op', weekGeleden),
      db.from('blakers').select('speler_id, spelers(naam)').eq('status', 'open'),
    ]);
    const tel: Record<string, number> = {};
    for (const x of open ?? []) { const n = x.spelers?.naam ?? '?'; tel[n] = (tel[n] ?? 0) + 1; }
    const top = Object.entries(tel).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, k]) => `${n} (${k})`).join(', ');
    if (nieuw || ingelost || top) {
      await stuur(null, 'overzicht', { titel: '📊 Blakers deze week', tekst: `${nieuw ?? 0} nieuw, ${ingelost ?? 0} ingelost.${top ? ` Meeste open: ${top}.` : ' Niemand heeft nog iets open!'}`, url: BLAKERS + '#/', tag: 'samenvatting' });
      verslag.push('samenvatting');
    }
  }
  return verslag;
}
// Foto's van beoordeelde indieningen na 60 dagen weghalen (zuinig met opslag)
async function opruimen() {
  const grens = new Date(Date.now() - 60 * 864e5).toISOString();
  const { data } = await db.from('blaker_indieningen').select('id,foto_pad').neq('status', 'ingediend').not('foto_pad', 'is', null).lt('beoordeeld_op', grens).limit(200);
  if (!data?.length) return 0;
  await db.storage.from('bewijzen').remove(data.map((x) => x.foto_pad));
  await db.from('blaker_indieningen').update({ foto_pad: null }).in('id', data.map((x) => x.id));
  return data.length;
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
    if (body.actie === 'indiening' && body.id) return antwoord({ ok: true, verstuurd: await indiening(body.id) });
    if (body.actie === 'blaker' && body.id) return antwoord({ ok: true, verstuurd: await blaker(body.id) });
    if (body.actie === 'bezwaar' && body.id) return antwoord({ ok: true, verstuurd: await bezwaar(body.id, false) });
    if (body.actie === 'bezwaar_beslist' && body.id) return antwoord({ ok: true, verstuurd: await bezwaar(body.id, true) });
    if (body.actie === 'verjaardag_verzoek' && body.id) return antwoord({ ok: true, verstuurd: await verjaardag(body.id, false) });
    if (body.actie === 'verjaardag_beslist' && body.id) return antwoord({ ok: true, verstuurd: await verjaardag(body.id, true) });
    if (body.actie === 'aanvraag' && body.id) return antwoord({ ok: true, verstuurd: await aanvraag(String(body.id)) });
    if (body.actie === 'regel' && body.id) return antwoord({ ok: true, verstuurd: await regel(body.id, String(body.soort ?? '')) });
    if (body.actie === 'opruimen' && Array.isArray(body.paden)) return antwoord({ ok: true, weg: await ruimFotosOp(body.paden.map(String)) });
    if (body.actie === 'inlog' && body.gebruiker) return antwoord({ ok: true, verstuurd: await inlog(body) });
    if (body.actie === 'seizoen' && body.id) return antwoord({ ok: true, verstuurd: await seizoen(String(body.id)) });
    if (body.actie === 'team' && typeof body.tekst === 'string') return antwoord({ ok: true, verstuurd: await stuur(null, 'wijziging', { titel: String(body.titel ?? 'Blakers').slice(0, 80), tekst: body.tekst.slice(0, 300), url: BLAKERS + '#/logboek', tag: `team-${Date.now()}` }) });
    if (body.actie === 'beoordeeld' && body.id) return antwoord({ ok: true, verstuurd: await beoordeeld(body.id) });
    if (body.actie === 'mededeling' && body.id) return antwoord({ ok: true, verstuurd: await mededeling(body.id) });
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
