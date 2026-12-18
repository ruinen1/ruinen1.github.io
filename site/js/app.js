/* Ruinen 1 teamsite. Geen build-stap: gewone JavaScript.
   Veiligheid: alle tekst gaat via textContent (functie h), nooit via innerHTML. */
(() => {
  'use strict';
  const C = window.R1_CONFIG;
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  const ONS = C.team;
  const TZ = 'Europe/Amsterdam';
  const $ = (s) => document.querySelector(s);

  // ---------- Kleine hulpjes ----------
  function h(tag, attrs, ...kinderen) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kind of kinderen.flat(Infinity)) {
      if (kind === null || kind === undefined || kind === false) continue;
      el.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
    }
    return el;
  }
  const svg = (pad) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', pad); s.append(p);
    return s;
  };
  // Blakers-omgeving (blakers/index.html): zelfde app, alleen de blakers-onderdelen
  const BLAKERMODUS = document.documentElement.dataset.omgeving === 'blakers';
  const BASIS = document.documentElement.dataset.basis || '';
  const ICOON = {
    team: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    programma: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
    stand: 'M4 6h16M4 12h16M4 18h10',
    stats: 'M5 20V10M12 20V4M19 20v-7',
    meer: 'M5 12h.01M12 12h.01M19 12h.01',
    beheer: 'M12 8a4 4 0 1 0 0 .01M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
    vink: 'M5 12l4 4L19 6',
    regelaar: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4',
    slot: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
    deel: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6', bel: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
    plek: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z', potlood: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', prullen: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  };
  const fmt = (ts, opties) => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, ...opties }).format(new Date(ts));
  const dagDatum = (ts) => fmt(ts, { weekday: 'short', day: 'numeric', month: 'long' });
  const kortDatum = (ts) => fmt(ts, { weekday: 'short', day: 'numeric', month: 'short' });
  const tijd = (ts) => fmt(ts, { hour: '2-digit', minute: '2-digit' });
  const afk = (naam) => naam.replace(/\s+\d+$/, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  const komma = (n) => n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Korte melding onderin. Met 'terug' (een functie) komt er 8 seconden een knop 'Ongedaan maken' bij.
  function melding(tekst, terug) {
    const m = $('#melding'); m.replaceChildren(h('span', { class: 'groei', text: tekst })); m.hidden = false;
    if (terug) {
      m.append(h('button', { class: 'ongedaan', type: 'button', text: 'Ongedaan maken', onclick: async () => {
        m.hidden = true;
        try { await terug(); melding('Teruggezet'); toon(); } catch (e) { melding(e.message); }
      } }));
    }
    clearTimeout(melding.t); melding.t = setTimeout(() => { m.hidden = true; }, terug ? 8000 : 3500);
  }
  // Foutmeldingen van de database in gewone woorden
  function nlFout(tekst) {
    const t = String(tekst || '');
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(t)) return 'Geen verbinding. Controleer je internet en probeer het opnieuw.';
    if (/JWT|jwt expired|not authenticated|Auth session missing/i.test(t)) return 'Je bent uitgelogd. Log opnieuw in.';
    if (/row-level security|permission denied|Alleen voor/i.test(t)) return 'Dit mag je niet aanpassen met jouw rol.';
    if (/duplicate key|already exists|unique/i.test(t)) return 'Dit bestaat al.';
    if (/violates foreign key/i.test(t)) return 'Dit wordt nog ergens anders gebruikt en kan daarom niet weg.';
    if (/violates check constraint|invalid input/i.test(t)) return 'Een van de ingevulde waarden klopt niet.';
    if (/timeout|timed out/i.test(t)) return 'Het duurde te lang. Probeer het nog eens.';
    return t;
  }
  async function vraag(belofte) {
    const { data, error } = await belofte;
    if (error) throw new Error(nlFout(error.message));
    return data;
  }
  const kaart = (attrs, ...k) => h('section', { ...attrs, class: 'kaart ' + (attrs?.class || '') }, ...k);
  // Uitslag vanuit Ruinen 1 bekeken
  const voor = (w) => Number(w.ruinen_thuis ? w.goals_thuis : w.goals_uit);
  const tegen = (w) => Number(w.ruinen_thuis ? w.goals_uit : w.goals_thuis);
  const uitkomst = (w) => (voor(w) > tegen(w) ? 'W' : voor(w) < tegen(w) ? 'V' : 'G');
  const UITKOMST = { W: 'Winst', G: 'Gelijk', V: 'Verlies' };
  // Datum als 'jjjj-mm-dd' in Nederlandse tijd, en het aantal kalenderdagen tussen twee momenten
  const lokaal = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
  const dagenTot = (ts) => Math.round((Date.parse(lokaal(ts)) - Date.parse(lokaal(Date.now()))) / 864e5);
  const overDagen = (n) => (n === 0 ? 'vandaag' : n === 1 ? 'morgen' : n === 2 ? 'overmorgen' : `over ${n} dagen`);
  const tegenstander = (w) => (w.ruinen_thuis ? w.uitteam : w.thuisteam);
  const isGespeeld = (w) => w.status === 'gespeeld' && w.goals_thuis != null && w.goals_uit != null;
  const SOORTEN = [['Alles', null], ['Competitie', 'competitie'], ['Beker', 'beker'], ['Oefen', 'oefen']];
  function vormBolletjes(wedstrijden, aantal = 5) {
    const laatste = wedstrijden.filter((w) => isGespeeld(w) && w.soort === 'competitie').slice(-aantal);
    if (!laatste.length) return null;
    return h('div', { class: 'vorm', 'aria-label': 'Vorm laatste wedstrijden: ' + laatste.map(uitkomst).join(' ') },
      h('span', { class: 'klein', text: 'Vorm' }),
      laatste.map((w) => h('span', { class: 'bol ' + uitkomst(w), title: `${tegenstander(w)} ${w.goals_thuis}-${w.goals_uit}`, text: uitkomst(w) })));
  }
  const TAAK = { koeljoppe: 'Kratje bier', hapjes: 'Hapjes' };
  const TAAK_ICOON = { koeljoppe: '🍺', hapjes: '🥨' };
  const taakVan = (w) => (w.ruinen_thuis ? 'koeljoppe' : 'hapjes');
  // ---------- Verjaardagen (alleen dag en maand) ----------
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const verjaardagTekst = (s) => `${s.verjaardag_dag} ${MAANDEN[s.verjaardag_maand - 1]}`;
  function dagenTotVerjaardag(s) {
    const [j, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).split('-').map(Number);
    const vandaag = Date.UTC(j, m - 1, d);
    const datum = (jaar) => {
      const schrikkel = (jaar % 4 === 0 && jaar % 100 !== 0) || jaar % 400 === 0;
      const dag = s.verjaardag_maand === 2 && s.verjaardag_dag === 29 && !schrikkel ? 28 : s.verjaardag_dag;
      return Date.UTC(jaar, s.verjaardag_maand - 1, dag);
    };
    const t = datum(j) >= vandaag ? datum(j) : datum(j + 1);
    return Math.round((t - vandaag) / 864e5);
  }
  const wanneerJarig = (n) => (n === 0 ? 'vandaag' : n === 1 ? 'morgen' : `over ${n} dagen`);
  const metVerjaardag = () => st.spelers.filter((s) => s.actief && !s.gast && s.verjaardag_dag && s.verjaardag_maand)
    .map((s) => ({ ...s, over: dagenTotVerjaardag(s) })).sort((a, b) => a.over - b.over || a.naam.localeCompare(b.naam));
  // Dag- en maandkeuze; geeft [element, () => {dag, maand}] terug
  function verjaardagKiezer(s, id) {
    const dag = h('select', { id: id + '-dag', 'aria-label': 'Dag' }, h('option', { value: '', text: 'Dag' }),
      Array.from({ length: 31 }, (_, i) => h('option', { value: i + 1, text: i + 1, selected: s?.verjaardag_dag === i + 1 })));
    const maand = h('select', { id: id + '-maand', 'aria-label': 'Maand' }, h('option', { value: '', text: 'Maand' }),
      MAANDEN.map((n, i) => h('option', { value: i + 1, text: n, selected: s?.verjaardag_maand === i + 1 })));
    const waarde = () => {
      if (!dag.value && !maand.value) return { dag: null, maand: null };
      if (!dag.value || !maand.value) throw new Error('Kies zowel een dag als een maand');
      const d = Number(dag.value), m = Number(maand.value);
      if (d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]) throw new Error(`${MAANDEN[m - 1]} heeft geen ${d} dagen`);
      return { dag: d, maand: m };
    };
    return [h('div', { class: 'raster2' }, dag, maand), waarde];
  }
  function blokVerjaardagen() {
    if (!st.onderdelen.verjaardagen) return null;
    const lijst = metVerjaardag().filter((s) => s.over <= 7);
    if (!lijst.length) return null;
    const vandaag = lijst.filter((s) => s.over === 0);
    const straks = lijst.filter((s) => s.over > 0);
    return kaart(vandaag.length ? { class: 'accent' } : {}, kaartKop(vandaag.length ? 'Jarig vandaag 🎉' : 'Binnenkort jarig'),
      vandaag.length ? h('b', { class: 'jarig', text: vandaag.map((s) => s.naam).join(' & ') }) : null,
      straks.map((s) => h('div', { class: 'rij' }, h('span', { class: 'groei', text: s.naam }), h('span', { class: 'klein', text: `${verjaardagTekst(s)} · ${wanneerJarig(s.over)}` }))),
      h('a', { href: '#/verjaardagen', class: 'klein', text: 'Alle verjaardagen →' }));
  }
  async function paginaVerjaardagen() {
    if (!isTeamlid()) return paginaInloggen();
    const lijst = metVerjaardag();
    const onbekend = st.spelers.filter((s) => s.actief && !s.gast && !s.verjaardag_dag);
    return [
      kaart({}, kaartKop('Verjaardagen', 'eerstvolgende bovenaan'),
        lijst.length ? lijst.map((s) => h('div', { class: 'rij' + (s.id === st.profiel?.speler_id ? ' ik' : '') },
          h('span', { class: 'groei' }, h('b', { text: s.naam + (s.over === 0 ? ' 🎉' : '') }), h('span', { class: 'sub', text: verjaardagTekst(s) })),
          h('span', { class: s.over <= 7 ? 'etiket' : 'klein', text: wanneerJarig(s.over) })))
          : h('p', { class: 'leeg', text: 'Nog geen verjaardagen ingevuld.' })),
      onbekend.length ? kaart({}, kaartKop('Nog niet ingevuld', `${onbekend.length}`), h('p', { class: 'klein', text: onbekend.map((s) => s.naam).join(', ') }),
        h('p', { class: 'klein', text: isBeheerder() ? 'Vul ze in bij Beheer → Spelerslijst (potloodje), of laat spelers het zelf doen bij Meer → Account.' : 'Je eigen verjaardag vul je in bij Meer → Account.' }),
        isBeheerder() ? h('a', { href: '#/beheer/spelers', class: 'klein', text: 'Naar de spelerslijst →' }) : null) : null,
    ];
  }

  const routeLink = (plek) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(plek)}`;
  const kaartKop = (label, rechts, extra) => h('div', { class: 'kaart-kop' }, h('h3', { class: 'label', text: label }), rechts || extra ? h('span', { class: 'kop-rechts' }, rechts ? h('span', { class: 'klein', text: rechts }) : null, extra || null) : null);
  // Klein rond icoon: link (href) of knop (onclick)
  const icoonKnop = (icoon, label, doel) => typeof doel === 'string'
    ? h('a', { class: 'icoonknop', href: doel, 'aria-label': label, title: label }, svg(icoon))
    : h('button', { class: 'icoonknop', type: 'button', 'aria-label': label, title: label, onclick: doel }, svg(icoon));
  const potlood = (doel, label = 'Bewerken') => (isStaf() ? icoonKnop(ICOON.potlood, label, doel) : null);

  // ---------- Toestand ----------
  const st = { sessie: null, profiel: null, instellingen: {}, onderdelen: {}, spelers: [] };
  const open = { regel: null, account: null, speler: null, schema: null };   // welk item staat opengeklapt om te bewerken
  const isTeamlid = () => st.profiel?.status === 'actief';
  const isBeheerder = () => isTeamlid() && st.profiel?.rol === 'beheerder';
  // Staf = beheerder of trainer/aanvoerder: mag trainingen, uitslagen, opstellingen en het kratje bijwerken
  const isCommissie = () => isTeamlid() && !!st.profiel?.blakercommissie;   // commissieleider: alleen via het vinkje, niet via de rol
  const isStaf = () => isTeamlid() && ['beheerder', 'trainer'].includes(st.profiel?.rol);

  async function laadGebruiker() {
    const { data } = await sb.auth.getSession();
    st.sessie = data.session;
    st.profiel = null;
    if (st.sessie) {
      const { data: p } = await sb.from('profielen').select('*').eq('id', st.sessie.user.id).maybeSingle();
      st.profiel = p;
    }
    if (isTeamlid()) {
      const rijen = await vraag(sb.from('instellingen').select('sleutel,waarde'));
      st.instellingen = Object.fromEntries(rijen.map((r) => [r.sleutel, r.waarde]));
      st.onderdelen = st.instellingen.onderdelen || {};
      st.spelers = await vraag(sb.from('spelers').select('*').order('naam'));
      await Promise.all([laadTeBeoordelen().then(laadTaken), laadBerichten()]);
    } else {
      st.instellingen = {}; st.onderdelen = {}; st.spelers = [];
    }
  }
  // Takenlijst (bepaald door de server) en berichten voor het belletje
  async function laadTaken() {
    st.taken = isStaf() ? await vraag(sb.rpc('beheer_taken')).catch(() => []) : [];
    st.taken = Array.isArray(st.taken) ? st.taken : [];
    if (st.teBeoordelen && isStaf()) st.taken.unshift({ prio: 1, soort: 'blakers', titel: `${st.teBeoordelen} blaker-indiening(en) beoordelen`, sub: 'met foto', link: 'blakers/#/indieningen' });
  }
  async function laadTeBeoordelen() {
    const rij = isTeamlid() ? (await vraag(sb.from('blaker_indieningen').select('id,foto_pad,speler_id').eq('status', 'ingediend')).catch(() => [])) : [];
    st.openIndieningen = new Set(rij.map((x) => x.foto_pad || x.id)).size;   // één foto = één indiening
    st.teBeoordelen = isCommissie() ? new Set(rij.filter((x) => x.speler_id !== st.profiel?.speler_id).map((x) => x.foto_pad || x.id)).size : 0;
  }
  async function laadBerichten() {
    st.berichten = await vraag(sb.from('berichten').select('*').order('op', { ascending: false }).limit(40)).catch(() => []);
  }
  const gelezenTot = () => { try { return localStorage.getItem('r1-gelezen') || ''; } catch { return ''; } };
  const ongelezen = () => (st.berichten || []).filter((b) => b.op > gelezenTot()).length;
  // Dubbelingen: 'Jan de Vries' lijkt op 'jan  de vries' of 'Jan de Vries.'
  const kaal = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const lijktOp = (a, b) => kaal(a) === kaal(b) || (kaal(a).length > 3 && kaal(b).length > 3 && (kaal(a).startsWith(kaal(b)) || kaal(b).startsWith(kaal(a))));
  const spelerNaam = (id) => st.spelers.find((s) => s.id === id)?.naam ?? 'Onbekend';

  // Openbare gegevens (ook offline beschikbaar: alleen clubgegevens, geen spelers)
  // Seizoen: standaard het actieve; oudere seizoenen blijven te bekijken (archief)
  let gekozenSeizoen = null;
  function perSeizoen(d) {
    const actief = (d.seizoenen || []).find((s) => s.actief)?.id;
    const kies = gekozenSeizoen || actief;
    if (!kies) return d;
    return { ...d, seizoen: kies, actiefSeizoen: actief, wedstrijden: d.wedstrijden.filter((w) => !w.seizoen || w.seizoen === kies), stand: d.stand.filter((s) => !s.seizoen || s.seizoen === kies) };
  }
  async function laadOpenbaar() {
    try {
      const [wedstrijden, stand, status, clubs, seizoenen] = await Promise.all([
        vraag(sb.from('wedstrijden').select('*').order('aftrap')),
        vraag(sb.from('stand').select('*').order('positie')),
        vraag(sb.from('sitestatus').select('*').maybeSingle()),
        vraag(sb.from('tegenstanders').select('naam,logo_pad')).catch(() => []),
        vraag(sb.from('seizoenen').select('*').order('start')).catch(() => []),
      ]);
      const d = { wedstrijden, stand, status, clubs, seizoenen, geladen: new Date().toISOString() };
      zetLogos(clubs);
      try { localStorage.setItem('r1-openbaar', JSON.stringify(d)); } catch { /* opslag vol of uit */ }
      return perSeizoen(d);
    } catch (e) {
      const bewaard = (() => { try { return JSON.parse(localStorage.getItem('r1-openbaar')); } catch { return null; } })();
      if (bewaard) {
        zetLogos(bewaard.clubs);
        const el = $('#storing');
        el.textContent = `Offline · bijgewerkt om ${bewaard.geladen ? `${kortDatum(bewaard.geladen)} ${tijd(bewaard.geladen)}` : 'onbekend'}`;
        el.hidden = false; laadOpenbaar.offline = true;
        return perSeizoen(bewaard);
      }
      throw e;
    }
  }
  // Keuze voor een ouder seizoen (alleen als er meer dan één is)
  function seizoenKeuze(d) {
    if (!d.seizoenen || d.seizoenen.length < 2) return null;
    const sel = h('select', { 'aria-label': 'Seizoen', class: 'seizoen-keuze' }, [...d.seizoenen].reverse().map((s) => h('option', { value: s.id, text: `Seizoen ${s.id.replace('-', '/')}${s.actief ? '' : ' (archief)'}`, selected: s.id === d.seizoen })));
    sel.addEventListener('change', () => { gekozenSeizoen = sel.value === d.actiefSeizoen ? null : sel.value; toon(); });
    return sel;
  }
  function toonStoring(status) {
    const el = $('#storing');
    if (laadOpenbaar.offline) { laadOpenbaar.offline = false; return; }   // de offline-melding blijft staan
    const leeftijd = status?.laatst_gelukt ? Date.now() - new Date(status.laatst_gelukt).getTime() : Infinity;
    // Beheerders zien een storing meteen; anderen pas als de gegevens echt oud zijn (een week)
    const tonen = isBeheerder() ? (status?.storing || leeftijd > 36 * 3600e3) : leeftijd > 7 * 864e5;
    if (status && tonen) {
      const wanneer = status.laatst_gelukt ? `${kortDatum(status.laatst_gelukt)} ${tijd(status.laatst_gelukt)}` : 'onbekend';
      // Teamleden: kort. Beheerders: met de technische reden.
      el.textContent = isBeheerder()
        ? `${status.storing || 'De gegevens zijn een tijd niet bijgewerkt.'} Laatst bijgewerkt: ${wanneer}.`
        : `Uitslagen en stand zijn een tijd niet bijgewerkt (laatst: ${wanneer})`;
      el.hidden = false;
    } else el.hidden = true;
  }
  const verzameltijd = (w) => w.verzameltijd ? new Date(w.verzameltijd)
    : new Date(new Date(w.aftrap).getTime() - Number(w.ruinen_thuis ? (st.instellingen.verzamelen_thuis_min ?? 60) : (st.instellingen.verzamelen_uit_min ?? 75)) * 60000);
  // Clublogo's: eigen logo uit de site, tegenstanders uit de Supabase-opslag 'logos'
  const LOGOS = {};
  function zetLogos(clubs) {
    for (const c of clubs || []) if (c.logo_pad) LOGOS[c.naam] = `${C.supabaseUrl}/storage/v1/object/public/logos/${encodeURIComponent(c.logo_pad)}`;
  }
  const logoVan = (naam) => LOGOS[naam] || (naam === ONS ? BASIS + 'icons/logo-96.png' : null);
  function embleem(naam, wij) {
    const url = logoVan(naam);
    const vak = h('div', { class: 'embleem' + (url ? ' metlogo' : wij ? ' wij' : ''), 'aria-hidden': 'true' });
    const tekstVorm = () => { vak.className = 'embleem' + (wij ? ' wij' : ''); vak.replaceChildren(wij ? 'VVR' : afk(naam)); };
    if (url) vak.append(h('img', { src: url, alt: '', loading: 'lazy', onerror: tekstVorm })); else tekstVorm();
    return vak;
  }
  // Klein logo voor in lijsten en tabellen (niets als er geen logo is)
  function miniLogo(naam) {
    const url = logoVan(naam);
    if (!url) return null;
    const img = h('img', { class: 'minilogo', src: url, alt: '', loading: 'lazy', onerror: () => img.remove() });
    return img;
  }
  const metLogo = (naam, attrs = {}) => h('span', { ...attrs, class: 'metlogo-naam' + (attrs.class ? ' ' + attrs.class : '') }, miniLogo(naam) || h('span', { class: 'minilogo leeg-logo', 'aria-hidden': 'true' }), h('span', { text: naam }));

  // ---------- Kop en tabbalk ----------
  function tekenKop(boven, titel) {
    $('#kop-boven').textContent = boven || 'VV Ruinen';
    $('#kop-titel').textContent = titel || ONS;
    const rechts = [];
    if (isTeamlid()) {
      const n = ongelezen();
      rechts.push(h('a', { class: 'kopknop', href: '#/berichten', 'aria-label': n ? `Meldingen, ${n} nieuw` : 'Meldingen', title: 'Meldingen' }, svg(ICOON.bel), n ? h('span', { class: 'teller', text: n > 9 ? '9+' : n }) : null));
    }
    if (isStaf() && !BLAKERMODUS) {
      const n = (st.taken || []).length;
      rechts.push(h('a', { class: 'kopknop', href: '#/beheer', 'aria-label': n ? `Beheer, ${n} taken` : 'Beheer', title: 'Beheer' }, svg(ICOON.regelaar), n ? h('span', { class: 'teller', text: n > 9 ? '9+' : n }) : null));
    }
    $('#kop-rechts').replaceChildren(...rechts);
  }
  function tekenTabbalk(route) {
    if (BLAKERMODUS) {
      const items = isTeamlid() ? [['#/', 'Stand', ICOON.stand], ['#/indienen', 'Indienen', ICOON.camera],
        ['#/indieningen', isCommissie() ? 'Beoordelen' : 'Indieningen', ICOON.vink, isCommissie() ? st.teBeoordelen : st.openIndieningen], ['#/statuten', 'Regels', ICOON.programma]]
        : [['#/', 'Stand', ICOON.stand], ['#/inloggen', 'Inloggen', ICOON.slot]];
      if (isTeamlid()) items.push(['#/meer', 'Meer', ICOON.meer]);
      const nav = $('#tabbalk'); nav.replaceChildren();
      for (const [href, label, icoon, n] of items) {
        const actief = href === '#/' ? route === '' : route.startsWith(href.slice(2));
        nav.append(h('a', { href, 'aria-current': actief ? 'page' : null, class: 'tabmetteller' }, svg(icoon), label, n ? h('span', { class: 'teller', text: n }) : null));
      }
      return;
    }
    const items = [['#/', 'Team', ICOON.team], ['#/programma', 'Programma', ICOON.programma]];
    if (isTeamlid()) items.push(['#/statistieken', 'Statistieken', ICOON.stats], ['#/meer', 'Meer', ICOON.meer]);
    else items.push(['#/stand', 'Stand', ICOON.stand], ['#/inloggen', 'Inloggen', ICOON.slot]);
    const nav = $('#tabbalk'); nav.replaceChildren();
    for (const [href, label, icoon] of items) {
      const actief = href === '#/' ? route === '' : route.startsWith(href.slice(2)) || (href === '#/programma' && route.startsWith('w/'));
      nav.append(h('a', { href, 'aria-current': actief ? 'page' : null }, svg(icoon), label));
    }
  }

  // ---------- Pagina: Team ----------
  async function paginaTeam() {
    const d = await laadOpenbaar();
    toonStoring(d.status);
    const nu = Date.now();
    const komend = d.wedstrijden.filter((w) => w.status !== 'gespeeld' && new Date(w.aftrap).getTime() > nu - 3 * 3600e3);
    const volgende = komend[0];
    const gespeeld = d.wedstrijden.filter((w) => w.status === 'gespeeld');
    const laatste = gespeeld[gespeeld.length - 1];
    const blokken = [];

    if (isTeamlid()) blokken.push(blokStartkaart(), await blokMededelingen());
    // Staf op wedstrijddag (of kort erna): snel naar het invoerscherm
    if (isStaf()) {
      const invullen = d.wedstrijden.filter((w) => {
        const t = new Date(w.aftrap).getTime();
        return w.status !== 'afgelast' && t < nu + 12 * 3600e3 && t > nu - 48 * 3600e3;
      }).pop();
      if (invullen) blokken.push(h('a', { class: 'knop', href: `#/beheer/w/${invullen.id}`, text: `Uitslag invullen: ${tegenstander(invullen)}` }));
    }

    // Jarig vandaag: bovenaan
    const jarig = isTeamlid() && st.onderdelen.verjaardagen && metVerjaardag().some((s) => s.over === 0);
    if (jarig) blokken.push(blokVerjaardagen());

    if (volgende) {
      const wijThuis = volgende.ruinen_thuis;
      const plek = [volgende.sportpark, volgende.adres, volgende.plaats].filter(Boolean).join(', ');
      const n = dagenTot(volgende.aftrap);
      const vandaag = n === 0 && volgende.status !== 'afgelast';
      // Winterstop: een gat van meer dan drie weken in de wintermaanden
      const maand = Number(lokaal(Date.now()).slice(5, 7));
      const winterstop = n > 21 && [11, 12, 1, 2].includes(maand);
      // Vorige ontmoeting met deze tegenstander
      const eerder = gespeeld.filter((w) => tegenstander(w) === tegenstander(volgende) && isGespeeld(w)).pop();
      const taakDuo = isTeamlid() && st.onderdelen.koeljoppe && vandaag
        ? (await vraag(sb.from('wedstrijdrollen').select('speler_id').eq('wedstrijd_id', volgende.id).eq('rol', taakVan(volgende)))).map((r) => spelerNaam(r.speler_id)) : [];
      blokken.push(kaart(vandaag ? { class: 'vandaag' } : {},
        kaartKop(vandaag ? 'Vandaag!' : 'Volgende wedstrijd', `${volgende.soort === 'beker' ? 'Beker' : volgende.soort === 'oefen' ? 'Oefen' : 'Competitie'} · ${wijThuis ? 'thuis' : 'uit'}`),
        volgende.status === 'afgelast' ? h('span', { class: 'etiket rood', text: 'Afgelast' }) : null,
        winterstop ? h('p', { class: 'winterstop', text: `❄️ Winterstop · we spelen weer ${dagDatum(volgende.aftrap)}` }) : null,
        h('div', { class: 'duel' },
          h('div', { class: 'ploeg' }, embleem(volgende.thuisteam, wijThuis), volgende.thuisteam),
          h('div', { class: 'tijd' }, h('b', { text: volgende.tijd_bekend ? tijd(volgende.aftrap) : '--:--' }), h('span', { class: 'klein', text: dagDatum(volgende.aftrap) }),
            n >= 0 && !vandaag ? h('span', { class: 'aftellen', text: overDagen(n) }) : null),
          h('div', { class: 'ploeg' }, embleem(volgende.uitteam, !wijThuis), volgende.uitteam)),
        isTeamlid() && volgende.tijd_bekend ? h('p', { class: vandaag ? 'verzamel groot-verzamel' : 'klein', text: `Verzamelen ${tijd(verzameltijd(volgende))}${wijThuis ? '' : ' (vertrek)'}` }) : null,
        taakDuo.length ? h('p', { class: 'taakregel' }, h('span', { class: 'taakicoon klein-icoon', 'aria-hidden': 'true', text: TAAK_ICOON[taakVan(volgende)] }), h('span', { text: `${TAAK[taakVan(volgende)]}: ${taakDuo.join(' & ')}` })) : null,
        plek ? h('div', { class: 'plek' }, svg(ICOON.plek), h('span', { class: 'groei', text: plek }),
          h('a', { class: 'knop stil klein-knop', href: routeLink(plek), target: '_blank', rel: 'noopener', text: 'Route' })) : null,
        eerder ? h('a', { class: 'eerder', href: `#/w/${eerder.id}` }, h('span', { class: 'klein', text: eerder.soort === 'competitie' && eerder.thuisteam !== volgende.thuisteam ? 'Heenduel' : 'Vorige keer' }),
          h('span', { text: `${eerder.thuisteam} – ${eerder.uitteam}` }), h('span', { class: 'cijfer uitslag ' + uitkomst(eerder), text: `${eerder.goals_thuis}–${eerder.goals_uit}` })) : null,
        isTeamlid() && st.onderdelen.afmelden && volgende.status !== 'afgelast' ? await blokAfmelden(volgende) : null,
      ));
    } else {
      blokken.push(kaart({}, kaartKop('Volgende wedstrijd'), h('p', { class: 'leeg', text: 'Nog geen wedstrijd gepland.' })));
    }

    if (isTeamlid()) blokken.push(await blokVolgendeTraining());

    if (laatste && isGespeeld(laatste)) {
      const u = uitkomst(laatste);
      blokken.push(kaart({ class: 'uitslag-kaart ' + u }, kaartKop('Laatste uitslag', null, h('span', { class: 'etiket uitkomst ' + u, text: UITKOMST[u] })),
        h('a', { class: 'uitslagregel', href: `#/w/${laatste.id}` }, metLogo(laatste.thuisteam), h('span', { class: 'score', text: `${laatste.goals_thuis} – ${laatste.goals_uit}` }), metLogo(laatste.uitteam, { class: 'rechts' })),
        h('div', { class: 'rij kaal' }, h('span', { class: 'klein groei', text: `${dagDatum(laatste.aftrap)} · ${laatste.ruinen_thuis ? 'thuis' : 'uit'}` }), deelKnop(laatste))));
      if (isTeamlid()) blokken.push(await blokStemmen(laatste));
    }

    const competitie = d.stand.filter((s) => !/^Beker/.test(s.poule));
    if (competitie.length) {
      const poule = competitie[0].poule;
      const rijen = competitie.filter((s) => s.poule === poule);
      const i = rijen.findIndex((s) => s.team === ONS);
      const start = Math.min(Math.max(0, i - 2), Math.max(0, rijen.length - 5));
      blokken.push(kaart({}, kaartKop(`Stand ${poule}`), standTabel(i < 0 ? rijen.slice(0, 5) : rijen.slice(start, start + 5)),
        vormBolletjes(d.wedstrijden),
        h('a', { href: '#/stand', text: 'Hele stand →', class: 'klein' })));
    }

    if (komend.length > 1) {
      blokken.push(kaart({}, kaartKop('Programma'), komend.slice(1, 4).map((w) =>
        h('div', { class: 'rij' }, metLogo(tegenstander(w), { class: 'groei' }),
          h('span', { class: 'sub-rechts' }, h('span', { class: 'klein', text: `${kortDatum(w.aftrap)}${w.tijd_bekend ? ' · ' + tijd(w.aftrap) : ''}` }),
            h('span', { class: 'etiket ' + (w.ruinen_thuis ? '' : 'grijs'), text: w.ruinen_thuis ? 'thuis' : 'uit' })))),
        h('a', { href: '#/programma', text: 'Hele programma →', class: 'klein' })));
    }

    if (isTeamlid()) {
      blokken.push(...await blokkenExtra(volgende, d.wedstrijden));
      if (!jarig) blokken.push(blokVerjaardagen());
      blokken.push(await blokMijnSeizoen());
      blokken.push(await blokOpvallend());
    } else {
      blokken.push(kaart({ class: 'donker' }, h('h3', { class: 'label', text: 'Voor teamleden' }),
        h('p', { text: 'Statistieken, topscorers, opstellingen en de agendalink zie je na inloggen.' }),
        h('a', { class: 'knop wit', href: '#/inloggen', text: 'Inloggen' })));
    }
    blokken.push(h('p', { class: 'voet' }, 'Programma en uitslagen ook op ', h('a', { href: C.clubsite, rel: 'noopener', target: '_blank', text: 'vvruinen.nl' })));
    return blokken;
  }

  function standTabel(rijen) {
    return h('table', { class: 'tabel' },
      h('thead', {}, h('tr', {}, h('th', { text: '#', title: 'Plaats' }), h('th', { text: 'Team' }), h('th', { text: 'Gesp', title: 'Gespeeld' }), h('th', { text: 'Saldo', title: 'Doelsaldo' }), h('th', { text: 'Ptn', title: 'Punten' }))),
      h('tbody', {}, rijen.map((s) => h('tr', { class: s.team === ONS ? 'wij' : null },
        h('td', { text: s.positie }), h('td', {}, metLogo(s.team)), h('td', { text: s.gs }), h('td', { text: (s.dv - s.dt > 0 ? '+' : '') + (s.dv - s.dt) }), h('td', { class: 'punten', text: s.pt })))));
  }

  // Aan- en afmelden. Wedstrijd: erbij / kan niet / nog geen antwoord. Training: standaard erbij, alleen afmelden.
  // De reden (optioneel) zien alleen de speler zelf en beheerders.
  const vasteSpelers = () => st.spelers.filter((s) => s.actief && !s.gast);
  function namenLijst(titel, namen, klasse) {
    return namen.length ? h('div', { class: 'namenlijst' }, h('span', { class: 'etiket ' + (klasse || ''), text: `${titel} · ${namen.length}` }), h('span', { class: 'klein', text: namen.join(', ') })) : null;
  }
  function redenVeld(opslaan, huidig) {
    const veld = h('input', { type: 'text', maxlength: 200, placeholder: 'Reden (optioneel)', title: 'Alleen jij en de beheerders zien de reden', value: huidig || '', 'aria-label': 'Reden' });
    return h('div', { class: 'reden' }, veld, h('button', { class: 'knop stil klein-knop', text: 'Bewaar', onclick: async () => { try { await opslaan(veld.value.trim()); melding('Reden bewaard'); } catch (e) { melding(e.message); } } }));
  }
  async function blokAfmelden(w) {
    const mijn = st.profiel?.speler_id;
    const [antwoorden, redenen] = await Promise.all([
      vraag(sb.from('afmeldingen').select('speler_id,antwoord').eq('wedstrijd_id', w.id)),
      vraag(sb.from('afmeldredenen').select('speler_id,reden').eq('wedstrijd_id', w.id)).catch(() => []),
    ]);
    const eigen = antwoorden.find((a) => a.speler_id === mijn)?.antwoord;
    const zet = async (a) => {
      try {
        if (eigen === a) await vraag(sb.from('afmeldingen').delete().eq('wedstrijd_id', w.id).eq('speler_id', mijn));
        else await vraag(sb.from('afmeldingen').upsert({ wedstrijd_id: w.id, speler_id: mijn, antwoord: a, bijgewerkt_op: new Date().toISOString() }));
        melding(eigen === a ? 'Antwoord gewist' : a === 'ja' ? 'Top, je staat erbij!' : 'Afgemeld'); toon();
      } catch (e) { melding(e.message); }
    };
    const bij = (a) => vasteSpelers().filter((s) => antwoorden.find((x) => x.speler_id === s.id)?.antwoord === a).map((s) => s.naam);
    const nog = vasteSpelers().filter((s) => !antwoorden.some((x) => x.speler_id === s.id && x.antwoord !== 'misschien')).map((s) => s.naam);
    const reden = (sid) => redenen.find((r) => r.speler_id === sid)?.reden;
    return h('div', { class: 'aanmelden' },
      mijn ? h('div', { class: 'knoppen' },
        h('button', { class: 'chip ja', 'aria-pressed': String(eigen === 'ja'), text: '✅ Ik ben erbij', onclick: () => zet('ja') }),
        h('button', { class: 'chip nee', 'aria-pressed': String(eigen === 'nee'), text: '❌ Kan niet', onclick: () => zet('nee') }))
        : h('p', { class: 'klein', text: 'Vraag een beheerder je account aan je spelersnaam te koppelen om je aan of af te melden.' }),
      mijn && !eigen ? h('p', { class: 'klein let-op', text: '❓ Je hebt nog niet laten weten of je erbij bent.' }) : null,
      mijn && eigen === 'nee' ? redenVeld(async (t) => {
        if (t) await vraag(sb.from('afmeldredenen').upsert({ wedstrijd_id: w.id, speler_id: mijn, reden: t }));
        else await vraag(sb.from('afmeldredenen').delete().eq('wedstrijd_id', w.id).eq('speler_id', mijn));
      }, reden(mijn)) : null,
      h('details', { class: 'wie' }, h('summary', { text: `${bij('ja').length} erbij · ${bij('nee').length} kan niet · ${nog.length} nog geen antwoord` }),
        namenLijst('Erbij', bij('ja'), 'groen'), namenLijst('Kan niet', bij('nee').map((n) => { const s = vasteSpelers().find((x) => x.naam === n); return reden(s?.id) && isBeheerder() ? `${n} (${reden(s.id)})` : n; }), 'rood'),
        namenLijst('Nog geen antwoord', nog, 'grijs')));
  }

  // ---------- Trainingen ----------
  async function laadTrainingen(vanaf, aantal) {
    const [trainingen, afw] = await Promise.all([
      vraag(sb.from('trainingen').select('*').gte('eind', new Date(vanaf).toISOString()).order('begin').limit(aantal)),
      vraag(sb.from('trainingsafmeldingen').select('training_id,speler_id')),
    ]);
    return trainingen.map((t) => ({ ...t, afwezig: afw.filter((a) => a.training_id === t.id).map((a) => a.speler_id) }));
  }
  function trainingRegel(t, opties = {}) {
    const mijn = st.profiel?.speler_id;
    const ikWeg = t.afwezig.includes(mijn);
    const af = t.status === 'afgelast';
    const wisselen = async () => {
      try {
        if (ikWeg) await vraag(sb.from('trainingsafmeldingen').delete().eq('training_id', t.id).eq('speler_id', mijn));
        else await vraag(sb.from('trainingsafmeldingen').insert({ training_id: t.id, speler_id: mijn }));
        melding(ikWeg ? 'Je bent er weer bij' : 'Afgemeld voor de training'); toon();
      } catch (e) { melding(e.message); }
    };
    const aanwezig = vasteSpelers().filter((s) => !t.afwezig.includes(s.id));
    const n = dagenTot(t.begin);
    return h('div', { class: 'training' + (af ? ' afgelast' : '') + (ikWeg ? ' weg' : '') },
      h('div', { class: 'rij kaal' },
        h('span', { class: 'groei' }, h('b', { text: `${dagDatum(t.begin)} · ${tijd(t.begin)}–${tijd(t.eind)}` }),
          h('span', { class: 'sub', text: [n >= 0 && n <= 2 ? overDagen(n) : null, t.locatie, t.opmerking].filter(Boolean).join(' · ') || 'Training' })),
        af ? h('span', { class: 'etiket rood', text: 'Afgelast' }) : mijn ? h('button', { class: 'chip ' + (ikWeg ? 'nee' : 'ja'), 'aria-pressed': 'true', text: ikWeg ? '❌ Afgemeld' : '✅ Ik kom', title: 'Tik om te wisselen', onclick: wisselen }) : null,
        opties.beheer ? icoonKnop(ICOON.potlood, 'Training aanpassen', `#/beheer/training/${t.id}`) : null),
      !af && ikWeg && mijn ? redenVeld(async (tekst) => {
        if (tekst) await vraag(sb.from('trainingsredenen').upsert({ training_id: t.id, speler_id: mijn, reden: tekst }));
        else await vraag(sb.from('trainingsredenen').delete().eq('training_id', t.id).eq('speler_id', mijn));
      }, opties.redenen?.find((r) => r.training_id === t.id && r.speler_id === mijn)?.reden) : null,
      !af ? h('details', { class: 'wie' }, h('summary', { text: `${aanwezig.length} komen · ${t.afwezig.length} afgemeld` }),
        namenLijst('Afgemeld', t.afwezig.map((sid) => { const r = opties.redenen?.find((x) => x.training_id === t.id && x.speler_id === sid)?.reden; return spelerNaam(sid) + (r && isStaf() ? ` (${r})` : ''); }), 'rood'),
        namenLijst('Komen', aanwezig.map((s) => s.naam), 'groen')) : null);
  }
  async function blokVolgendeTraining() {
    const [t] = await laadTrainingen(Date.now(), 1).catch(() => []);
    if (!t) return isStaf() ? kaart({}, kaartKop('Trainingen'), h('p', { class: 'leeg', text: 'Nog geen trainingen ingepland.' }), h('a', { href: '#/beheer/trainingen', class: 'klein', text: 'Trainingsschema instellen →' })) : null;
    const redenen = await vraag(sb.from('trainingsredenen').select('*').eq('training_id', t.id)).catch(() => []);
    return kaart({}, kaartKop('Volgende training', null, h('a', { href: '#/trainingen', class: 'klein', text: 'Alle →' })), trainingRegel(t, { redenen }));
  }
  async function paginaTrainingen() {
    if (!isTeamlid()) return paginaInloggen();
    const lijst = await laadTrainingen(Date.now() - 3 * 3600e3, 12);
    const redenen = await vraag(sb.from('trainingsredenen').select('*')).catch(() => []);
    return [
      h('p', { class: 'klein', text: 'Je staat standaard op "ik kom". Kun je niet? Tik op de knop om je af te melden; in je agenda komt de training dan met ❌ te staan.' }),
      kaart({}, kaartKop('Komende trainingen', isStaf() ? null : `${lijst.length}`, isStaf() ? icoonKnop(ICOON.potlood, 'Trainingsschema', '#/beheer/trainingen') : null),
        lijst.length ? lijst.map((t) => trainingRegel(t, { redenen, beheer: isStaf() })) : h('p', { class: 'leeg', text: 'Nog geen trainingen ingepland.' })),
    ];
  }
  const WEEKDAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
  // Meerdere trainingen in één keer: andere dag, tijd of locatie (één seintje aan het team)
  function blokTrainingenAanpassen(schema, standaardTot) {
    const vandaag = lokaal(new Date().toISOString());
    const eersteDag = schema[0]?.weekdag ?? '';
    const welke = h('select', { id: 'tm-welke' }, [h('option', { value: '', text: 'Alle trainingen' }),
      ...WEEKDAGEN.map((n, i) => h('option', { value: i + 1, text: `Op ${n}`, selected: i + 1 === eersteDag }))]);
    const naar = h('select', { id: 'tm-naar' }, [h('option', { value: '', text: 'Zelfde dag' }), ...WEEKDAGEN.map((n, i) => h('option', { value: i + 1, text: `Naar ${n}` }))]);
    const vanaf = h('input', { type: 'date', id: 'tm-vanaf', value: vandaag });
    const tot = h('input', { type: 'date', id: 'tm-tot', value: standaardTot });
    const van = h('input', { type: 'time', id: 'tm-van' });
    const totTijd = h('input', { type: 'time', id: 'tm-tottijd' });
    const plek = h('input', { type: 'text', id: 'tm-plek', maxlength: 120, placeholder: 'Leeg = blijft hetzelfde' });
    const schemaMee = h('select', { id: 'tm-schema' }, [h('option', { value: 'ja', text: 'Ja, ook voor later' }), h('option', { value: 'nee', text: 'Nee, alleen deze periode' })]);
    return kaart({}, kaartKop('Meerdere trainingen aanpassen'),
      h('p', { class: 'klein', text: 'Verzet in één keer de dag, de tijd of de locatie van alle trainingen in een periode. Laat een veld leeg om het te houden zoals het is. Afmeldingen blijven staan en wie meldingen aan heeft, krijgt één seintje.' }),
      h('div', { class: 'raster2' },
        h('label', { class: 'veld', for: 'tm-welke' }, 'Welke trainingen', welke), h('label', { class: 'veld', for: 'tm-naar' }, 'Dag', naar),
        h('label', { class: 'veld', for: 'tm-vanaf' }, 'Vanaf', vanaf), h('label', { class: 'veld', for: 'tm-tot' }, 'Tot en met', tot),
        h('label', { class: 'veld', for: 'tm-van' }, 'Nieuwe begintijd', van), h('label', { class: 'veld', for: 'tm-tottijd' }, 'Nieuwe eindtijd', totTijd)),
      h('label', { class: 'veld', for: 'tm-plek' }, 'Nieuwe locatie', plek),
      h('label', { class: 'veld', for: 'tm-schema' }, 'Vast schema ook aanpassen', schemaMee),
      h('button', { class: 'knop', text: 'Trainingen aanpassen', onclick: async () => {
        const dagUit = welke.value ? WEEKDAGEN[welke.value - 1] : null;
        const nl = (d) => d.split('-').reverse().join('-');
        if (naar.value && !welke.value) { melding('Kies eerst welke trainingsdag je wilt verzetten'); return; }
        if (!naar.value && !van.value && !totTijd.value && !plek.value.trim()) { melding('Vul in wat er moet veranderen'); return; }
        const wat = [naar.value ? `naar ${WEEKDAGEN[naar.value - 1]}` : null, van.value || totTijd.value ? `tijd ${van.value || 'zelfde'}–${totTijd.value || 'zelfde'}` : null,
          plek.value.trim() ? `locatie ${plek.value.trim()}` : null].filter(Boolean).join(', ');
        if (!confirm(`${dagUit ? 'Alle trainingen op ' + dagUit : 'Alle trainingen'} van ${nl(vanaf.value)} t/m ${nl(tot.value)}: ${wat}. Doorgaan?`)) return;
        try {
          const n = await vraag(sb.rpc('pas_trainingen_aan', { p_vanaf: vanaf.value, p_tot: tot.value, p_weekdag: welke.value ? Number(welke.value) : null,
            p_nieuwe_weekdag: naar.value ? Number(naar.value) : null, p_begintijd: van.value || null, p_eindtijd: totTijd.value || null,
            p_locatie: plek.value.trim() || null, p_schema: schemaMee.value === 'ja' }));
          melding(n ? `${n} training(en) aangepast` : 'Geen trainingen gevonden in die periode'); toon();
        } catch (e) { melding(e.message); }
      } }));
  }
  async function paginaTrainingBewerk(id) {
    if (!isStaf()) return paginaInloggen();
    const t = await vraag(sb.from('trainingen').select('*').eq('id', id).single());
    const datum = h('input', { type: 'date', id: 'tb-datum', value: lokaal(t.begin) });
    const van = h('input', { type: 'time', id: 'tb-van', value: tijd(t.begin) });
    const tot = h('input', { type: 'time', id: 'tb-tot', value: tijd(t.eind) });
    const plek = h('input', { type: 'text', id: 'tb-plek', maxlength: 120, value: t.locatie || '' });
    const opm = h('input', { type: 'text', id: 'tb-opm', maxlength: 200, value: t.opmerking || '', placeholder: 'bijv. Kunstgras, of: Neem je hardloopschoenen mee' });
    const opslaan = async (extra = {}) => {
      try {
        await vraag(sb.from('trainingen').update({ begin: new Date(`${datum.value}T${van.value}:00`).toISOString(), eind: new Date(`${datum.value}T${tot.value}:00`).toISOString(),
          locatie: plek.value.trim() || null, opmerking: opm.value.trim() || null, ...extra }).eq('id', id));
        melding('Opgeslagen; teamleden met meldingen aan krijgen bij afgelasten of een andere tijd een seintje'); location.hash = '#/beheer/trainingen';
      } catch (e) { melding(e.message); }
    };
    return [kaart({}, kaartKop('Training aanpassen', t.status === 'afgelast' ? 'afgelast' : null),
      h('div', { class: 'raster2' }, h('label', { class: 'veld', for: 'tb-datum' }, 'Datum', datum), h('label', { class: 'veld', for: 'tb-plek' }, 'Locatie', plek),
        h('label', { class: 'veld', for: 'tb-van' }, 'Van', van), h('label', { class: 'veld', for: 'tb-tot' }, 'Tot', tot)),
      h('label', { class: 'veld', for: 'tb-opm' }, 'Opmerking voor iedereen', opm),
      h('div', { class: 'knoppen' },
        h('button', { class: 'knop', text: 'Opslaan', onclick: () => opslaan() }),
        t.status === 'afgelast' ? h('button', { class: 'knop rand', text: 'Gaat toch door', onclick: () => opslaan({ status: 'gepland' }) })
          : h('button', { class: 'knop gevaar', text: 'Training afgelasten', onclick: () => { if (confirm('Deze training afgelasten? Iedereen ziet het meteen, en wie meldingen aan heeft krijgt een seintje.')) opslaan({ status: 'afgelast' }); } }),
        h('button', { class: 'knop stil', text: 'Verwijderen', onclick: async () => { if (!confirm('Training helemaal verwijderen (bijvoorbeeld per ongeluk aangemaakt)? Afgelasten is meestal beter.')) return; await vraag(sb.from('trainingen').delete().eq('id', id)); location.hash = '#/beheer/trainingen'; } })))];
  }

  // ---------- Man van de wedstrijd ----------
  async function blokStemmen(w) {
    const open = Date.now() < new Date(w.aftrap).getTime() + 7 * 864e5;
    const [uitslag, eigen, opst] = await Promise.all([
      vraag(sb.rpc('motm_uitslag')).catch(() => []),
      vraag(sb.from('motm_stemmen').select('speler_id').eq('wedstrijd_id', w.id)).catch(() => []),
      vraag(sb.from('opstellingen').select('speler_id').eq('wedstrijd_id', w.id)),
    ]);
    const hier = uitslag.filter((u) => u.wedstrijd_id === w.id).sort((a, b) => b.stemmen - a.stemmen);
    const mijn = st.profiel?.speler_id;
    if (!open && !hier.length) return null;
    const winnaar = hier.length ? hier.filter((u) => u.stemmen === hier[0].stemmen).map((u) => spelerNaam(u.speler_id)).join(' & ') : null;
    const kandidaten = (opst.length ? opst.map((o) => st.spelers.find((s) => s.id === o.speler_id)).filter(Boolean) : vasteSpelers()).filter((s) => s.id !== mijn);
    const gekozen = eigen[0]?.speler_id;
    return kaart({ class: 'motm' }, kaartKop('🏆 Man van de wedstrijd', open ? `stemmen kan t/m ${kortDatum(new Date(w.aftrap).getTime() + 7 * 864e5)}` : 'stemming gesloten'),
      winnaar ? h('p', {}, h('b', { text: winnaar }), h('span', { class: 'klein', text: ` · ${hier[0].stemmen} van ${hier[0].totaal} stemmen${open ? ' (tussenstand)' : ''}` })) : h('p', { class: 'klein', text: 'Nog geen stemmen. Wie was er vandaag de beste?' }),
      open && mijn ? h('div', {}, h('p', { class: 'klein', text: gekozen ? `Jouw stem: ${spelerNaam(gekozen)} (tik een ander om te wijzigen)` : `Stem op de beste speler tegen ${tegenstander(w)} (geheim):` }),
        h('div', { class: 'knoppen' }, kandidaten.map((s) => h('button', { class: 'chip', 'aria-pressed': String(s.id === gekozen), text: s.naam,
          onclick: async () => { try { await vraag(sb.rpc('stem_motm', { p_wedstrijd: w.id, p_speler: s.id })); melding(`Gestemd op ${s.naam}`); toon(); } catch (e) { melding(e.message); } } })))) : null);
  }

  // ---------- Uitslag delen als plaatje ----------
  function deelKnop(w) {
    return h('button', { class: 'knop stil klein-knop deel', type: 'button', onclick: () => deelUitslag(w) }, svg(ICOON.deel), 'Delen');
  }
  const laadPlaatje = (url) => new Promise((ok) => { if (!url) { ok(null); return; } const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => ok(img); img.onerror = () => ok(null); img.src = url; });
  async function deelUitslag(w, zonderLogos = false) {
    try {
      const B = 1080, H = 1080, c = document.createElement('canvas'); c.width = B; c.height = H;
      const g = c.getContext('2d');
      const u = uitkomst(w);
      const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#26314F'); grad.addColorStop(1, '#1F4FBF');
      g.fillStyle = grad; g.fillRect(0, 0, B, H);
      for (let x = 0; x < B; x += 56) { g.fillStyle = (x / 56) % 2 ? '#ffffff' : '#1F4FBF'; g.fillRect(x, 0, 28, 18); }
      g.textAlign = 'center'; g.fillStyle = '#C9D3EA';
      g.font = '600 34px Inter, system-ui, sans-serif';
      g.fillText(`${w.soort === 'competitie' ? 'COMPETITIE' : w.soort.toUpperCase()} · ${dagDatum(w.aftrap).toUpperCase()}`, B / 2, 120);
      const [l1, l2] = zonderLogos ? [null, null] : await Promise.all([laadPlaatje(logoVan(w.thuisteam)), laadPlaatje(logoVan(w.uitteam))]);
      const logo = (img, naam, x) => {
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, 380, 140, 0, Math.PI * 2); g.fill();
        if (img) { const s = 200 / Math.max(img.width, img.height); g.drawImage(img, x - (img.width * s) / 2, 380 - (img.height * s) / 2, img.width * s, img.height * s); }
        else { g.fillStyle = '#26314F'; g.font = '700 90px "Barlow Condensed", sans-serif'; g.fillText(afk(naam), x, 410); }
        g.fillStyle = '#ffffff'; g.font = '600 40px Inter, system-ui, sans-serif'; g.fillText(naam, x, 580);
      };
      logo(l1, w.thuisteam, 270); logo(l2, w.uitteam, 810);
      g.fillStyle = '#ffffff'; g.font = '700 230px "Barlow Condensed", "Arial Narrow", sans-serif';
      g.fillText(`${w.goals_thuis} – ${w.goals_uit}`, B / 2, 820);
      const kleur = { W: '#1E7F4F', G: '#8A93A6', V: '#B42318' }[u];
      g.fillStyle = kleur; const tekst = UITKOMST[u].toUpperCase(); g.font = '700 48px "Barlow Condensed", sans-serif';
      const bw = g.measureText(tekst).width + 80; g.beginPath(); g.roundRect((B - bw) / 2, 870, bw, 76, 38); g.fill();
      g.fillStyle = '#ffffff'; g.fillText(tekst, B / 2, 925);
      g.fillStyle = '#C9D3EA'; g.font = '500 30px Inter, system-ui, sans-serif'; g.fillText('VV Ruinen 1 · ruinen1.github.io', B / 2, 1030);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      const naam = `uitslag-${lokaal(w.aftrap)}.png`;
      const bestand = new File([blob], naam, { type: 'image/png' });
      if (navigator.canShare?.({ files: [bestand] })) { await navigator.share({ files: [bestand], text: `${w.thuisteam} – ${w.uitteam} ${w.goals_thuis}-${w.goals_uit}` }); return; }
      const a = h('a', { href: URL.createObjectURL(blob), download: naam }); document.body.append(a); a.click(); a.remove();
      melding('Plaatje gedownload');
    } catch (e) {
      if (e?.name === 'SecurityError' && !zonderLogos) return deelUitslag(w, true);   // logo mocht niet in het plaatje
      if (e?.name !== 'AbortError') melding('Delen lukte niet: ' + e.message);
    }
  }

  async function blokkenExtra(volgende, wedstrijden) {
    const o = st.onderdelen; const uit = [];
    if (!(o.rijschema || o.kantine || o.koeljoppe)) return uit;
    const rollen = await vraag(sb.from('wedstrijdrollen').select('*'));
    const perWedstrijd = (id, rol) => rollen.filter((r) => r.wedstrijd_id === id && r.rol === rol).map((r) => spelerNaam(r.speler_id));
    const nu = Date.now();
    const volgendeTaak = wedstrijden.find((w) => w.status === 'gepland' && new Date(w.aftrap).getTime() > nu - 3 * 3600e3);
    if (o.koeljoppe && volgendeTaak) {
      const taak = taakVan(volgendeTaak);
      const wie = perWedstrijd(volgendeTaak.id, taak);
      const opm = (await vraag(sb.from('taakrooster').select('opmerking').eq('wedstrijd_id', volgendeTaak.id)))[0]?.opmerking;
      const ikBen = st.profiel?.speler_id && rollen.some((r) => r.wedstrijd_id === volgendeTaak.id && r.rol === taak && r.speler_id === st.profiel.speler_id);
      uit.push(kaart(ikBen ? { class: 'accent' } : {}, kaartKop(TAAK[taak], `${kortDatum(volgendeTaak.aftrap)} · ${tegenstander(volgendeTaak)}`, potlood(`#/beheer/w/${volgendeTaak.id}`, 'Personen wijzigen')),
        h('div', { class: 'taakregel' }, h('span', { class: 'taakicoon', 'aria-hidden': 'true', text: TAAK_ICOON[taak] }), h('b', { text: wie.join(' & ') || opm || 'Nog niet ingedeeld' })),
        ikBen ? h('p', { class: 'klein', text: taak === 'hapjes' ? 'Jij bent aan de beurt: samen zorgen voor hapjes voor in de trein naar deze uitwedstrijd.' : 'Jij bent aan de beurt: samen een kratje bier meenemen naar deze thuiswedstrijd.' }) : null,
        h('a', { href: '#/kratje', class: 'klein', text: 'Rooster en telling →' })));
    }
    if (o.rijschema) {
      const uitw = wedstrijden.filter((w) => !w.ruinen_thuis && w.status === 'gepland' && new Date(w.aftrap).getTime() > nu).slice(0, 3);
      if (uitw.length) uit.push(kaart({}, kaartKop('Rijden', 'uitwedstrijden'), uitw.map((w) => h('div', { class: 'rij' },
        h('span', {}, h('b', { text: `${kortDatum(w.aftrap)} bij ${w.thuisteam}` }), h('span', { class: 'sub', text: w.tijd_bekend ? `vertrek ${tijd(verzameltijd(w))}` : 'tijd volgt' })),
        h('span', { class: 'klein', text: perWedstrijd(w.id, 'rijder').join(', ') || 'nog niet ingedeeld' }), potlood(`#/beheer/w/${w.id}`, 'Rijders wijzigen')))));
    }
    if (o.kantine) {
      const thuis = wedstrijden.filter((w) => w.ruinen_thuis && w.status === 'gepland' && new Date(w.aftrap).getTime() > nu).slice(0, 3);
      const melding = st.instellingen.kantine_melding;
      uit.push(kaart({}, kaartKop('Kantine', 'thuiswedstrijden'), melding ? h('p', { text: melding }) : null,
        thuis.map((w) => h('div', { class: 'rij' }, h('span', { class: 'groei', text: kortDatum(w.aftrap) }), h('span', { class: 'klein', text: perWedstrijd(w.id, 'kantine').join(', ') || 'nog niet ingedeeld' }), potlood(`#/beheer/w/${w.id}`, 'Kantinedienst wijzigen')))));
    }
    return uit;
  }

  async function blokOpvallend() {
    const [tellingen, stats, opv] = await Promise.all([
      vraag(sb.rpc('rol_tellingen')), vraag(sb.rpc('speler_statistieken')), vraag(sb.from('opvallend').select('*').order('volgorde')),
    ]);
    const rijen = [];
    const vlag = tellingen.filter((t) => t.rol === 'vlagger').sort((a, b) => b.aantal - a.aantal)[0];
    if (vlag) rijen.push(['vlagger', `${vlag.aantal}×`, spelerNaam(vlag.speler_id), 'vlagger, langs de lijn']);
    const nul = stats.filter((s) => s.nul > 0).sort((a, b) => b.nul - a.nul)[0];
    if (nul) rijen.push(['nul', `${nul.nul}×`, nul.naam, 'hield de nul']);
    for (const o of opv) rijen.push([o.id, o.soort === 'staf' ? 'Staf' : 'Ook', o.onderwerp, o.tekst]);
    return kaart({}, kaartKop('Opvallend', 'dit seizoen'),
      rijen.length ? rijen.map(([k, links, titel, sub]) => h('div', { class: 'rij', 'data-k': k },
        h('span', { class: (/×$/.test(links) ? 'cijfer' : 'label') + ' vast', text: links }),
        h('span', { class: 'groei' }, h('b', { text: titel }), h('span', { class: 'sub', text: sub })))) :
        h('p', { class: 'leeg', text: 'Nog niets opvallends ingevoerd.' }));
  }

  // ---------- Pagina: Programma ----------
  let programmaFilter = null;
  async function paginaProgramma() {
    const d = await laadOpenbaar(); toonStoring(d.status);
    const nu = Date.now();
    const past = (w) => !programmaFilter || w.soort === programmaFilter;
    const komend = d.wedstrijden.filter((w) => past(w) && w.status !== 'gespeeld' && new Date(w.aftrap).getTime() > nu - 3 * 3600e3);
    const gespeeld = d.wedstrijden.filter((w) => past(w) && w.status === 'gespeeld').reverse();
    const regel = (w) => {
      const af = w.status === 'afgelast';
      const inhoud = [
        miniLogo(tegenstander(w)) || h('span', { class: 'minilogo leeg-logo', 'aria-hidden': 'true' }),
        h('span', { class: 'groei' + (af ? ' afgelast' : '') }, h('b', { text: `${w.thuisteam} – ${w.uitteam}` }),
          h('span', { class: 'sub', text: `${dagDatum(w.aftrap)}${w.tijd_bekend && w.status !== 'gespeeld' ? ' · ' + tijd(w.aftrap) : ''}${w.soort !== 'competitie' ? ' · ' + w.soort : ''}` })),
        isGespeeld(w) ? h('span', { class: 'cijfer uitslag ' + uitkomst(w), text: `${w.goals_thuis}–${w.goals_uit}` })
          : af ? h('span', { class: 'etiket rood', text: 'Afgelast' }) : h('span', { class: 'klein', text: w.ruinen_thuis ? 'thuis' : 'uit' })];
      return isGespeeld(w) ? h('a', { class: 'rij', href: `#/w/${w.id}` }, inhoud) : h('div', { class: 'rij' }, inhoud);
    };
    const aanwezig = new Set(d.wedstrijden.map((w) => w.soort));
    return [
      seizoenKeuze(d),
      h('div', { class: 'knoppen' }, SOORTEN.filter(([, s]) => !s || aanwezig.has(s)).map(([naam, s]) =>
        h('button', { class: 'chip', 'aria-pressed': String(programmaFilter === s), text: naam, onclick: () => { programmaFilter = s; toon(); } }))),
      kaart({}, kaartKop('Komende wedstrijden'), komend.length ? komend.map(regel) : h('p', { class: 'leeg', text: 'Geen wedstrijden gepland.' })),
      kaart({}, kaartKop('Uitslagen'), gespeeld.length ? gespeeld.map(regel) : h('p', { class: 'leeg', text: 'Nog geen uitslagen.' })),
    ];
  }

  // ---------- Pagina: één wedstrijd ----------
  async function paginaWedstrijd(id) {
    const d = await laadOpenbaar();
    const w = d.wedstrijden.find((x) => x.id === id);
    if (!w) return [kaart({}, h('p', { class: 'leeg', text: 'Wedstrijd niet gevonden.' }))];
    const blokken = [kaart({},
      h('div', { class: 'rij kaal' }, h('span', { class: 'klein groei', text: `${dagDatum(w.aftrap)} · ${w.soort} · ${w.ruinen_thuis ? 'thuis' : 'uit'}` }), potlood(`#/beheer/w/${w.id}`, 'Wedstrijd bewerken')),
      h('div', { class: 'uitslagregel' }, metLogo(w.thuisteam),
        h('span', { class: 'score', text: isGespeeld(w) ? `${w.goals_thuis} – ${w.goals_uit}` : (w.tijd_bekend ? tijd(w.aftrap) : '–') }), metLogo(w.uitteam, { class: 'rechts' })),
      isGespeeld(w) ? h('div', { class: 'rij kaal' }, h('span', { class: 'etiket uitkomst ' + uitkomst(w), text: UITKOMST[uitkomst(w)] }), h('span', { class: 'groei' }), deelKnop(w)) : null)];
    // Onderling: alle duels met deze tegenstander (alle seizoenen)
    const alle = JSON.parse(localStorage.getItem('r1-openbaar') || 'null')?.wedstrijden || d.wedstrijden;
    const duels = alle.filter((x) => x.id !== w.id && tegenstander(x) === tegenstander(w) && isGespeeld(x));
    if (duels.length) {
      const t = { W: 0, G: 0, V: 0 }; duels.forEach((x) => { t[uitkomst(x)]++; });
      blokken.push(kaart({}, kaartKop(`Onderling tegen ${tegenstander(w)}`, `${t.W}W · ${t.G}G · ${t.V}V`),
        duels.reverse().map((x) => h('a', { class: 'rij', href: `#/w/${x.id}` }, h('span', { class: 'groei' }, h('b', { text: `${x.thuisteam} – ${x.uitteam}` }), h('span', { class: 'sub', text: `${dagDatum(x.aftrap)} · ${x.seizoen?.replace('-', '/') || ''}` })),
          h('span', { class: 'cijfer uitslag ' + uitkomst(x), text: `${x.goals_thuis}–${x.goals_uit}` })))));
    }
    if (!isTeamlid()) {
      blokken.push(kaart({ class: 'donker' }, h('p', { text: 'Opstelling, doelpuntenmakers en kaarten zie je na inloggen.' }), h('a', { class: 'knop wit', href: '#/inloggen', text: 'Inloggen' })));
      return blokken;
    }
    const [opst, goals, kaarten, rollen] = await Promise.all([
      vraag(sb.from('opstellingen').select('*').eq('wedstrijd_id', id)),
      vraag(sb.from('doelpunten').select('*').eq('wedstrijd_id', id).order('volgorde')),
      vraag(sb.from('kaarten').select('*').eq('wedstrijd_id', id)),
      vraag(sb.from('wedstrijdrollen').select('*').eq('wedstrijd_id', id)),
    ]);
    if (!opst.length && !goals.length) {
      blokken.push(kaart({}, h('p', { class: 'leeg', text: isGespeeld(w) ? 'Voor deze wedstrijd is (nog) niet ingevuld wie er speelde en scoorde.' : 'Deze wedstrijd moet nog gespeeld worden.' })));
    }
    if (goals.length) {
      blokken.push(kaart({}, kaartKop(`Doelpunten ${ONS}`), goals.map((g, i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i + 1 }),
        h('span', { class: 'groei' }, h('b', { text: g.eigen_goal_tegenstander ? 'Eigen goal tegenstander' : spelerNaam(g.scorer_id) }),
          g.assist_id ? h('span', { class: 'sub', text: `assist ${spelerNaam(g.assist_id)}` }) : null)))));
    }
    if (opst.length) {
      const namen = opst.map((o) => ({ naam: spelerNaam(o.speler_id), keeper: o.keeper })).sort((a, b) => Number(b.keeper) - Number(a.keeper) || a.naam.localeCompare(b.naam));
      blokken.push(kaart({}, kaartKop('Opstelling', `${opst.length} spelers`), h('div', { class: 'knoppen' },
        namen.map((n) => h('span', { class: 'etiket groot-etiket', text: n.naam + (n.keeper ? ' (K)' : '') })))));
    }
    if (kaarten.length) {
      blokken.push(kaart({}, kaartKop('Kaarten'), kaarten.map((k) => h('div', { class: 'rij' }, h('b', { text: spelerNaam(k.speler_id) }),
        h('span', { class: 'etiket' + (k.kleur === 'geel' ? '' : ' rood'), text: k.kleur })))));
    }
    const vlag = rollen.filter((r) => r.rol === 'vlagger').map((r) => spelerNaam(r.speler_id));
    if (vlag.length) blokken.push(kaart({}, kaartKop('Vlagger'), h('p', { text: vlag.join(', ') })));
    if (isGespeeld(w)) blokken.push(await blokStemmen(w));
    return blokken;
  }

  // ---------- Pagina: Stand ----------
  async function paginaStand() {
    const d = await laadOpenbaar(); toonStoring(d.status);
    const poules = [...new Set(d.stand.map((s) => s.poule))];
    if (!poules.length) return [kaart({}, h('p', { class: 'leeg', text: 'Nog geen stand beschikbaar.' }))];
    return [seizoenKeuze(d), ...poules.map((p) => kaart({}, kaartKop(p), standTabel(d.stand.filter((s) => s.poule === p)),
      /^Beker/.test(p) ? null : vormBolletjes(d.wedstrijden))),
    h('p', { class: 'klein uitleg', text: 'Gesp = gespeeld · Saldo = doelpunten voor min tegen · Ptn = punten (3 voor winst, 1 voor gelijk)' })];
  }

  // ---------- Pagina: Statistieken ----------
  let statsFilter = null;   // null = alles, anders 'competitie' / 'beker' / 'oefen'
  const maandNaam = (ts) => fmt(ts, { month: 'long' });
  const tegelRij = (paren) => h('div', { class: 'tegels' }, paren.map(([l, v]) => h('div', { class: 'tegel' }, h('b', { text: v }), h('span', { text: l }))));
  function reeksen(ws) {
    let nuOng = 0, langOng = 0, ong = 0, langNul = 0, nul = 0, nuWinst = 0;
    for (const w of ws) {
      ong = uitkomst(w) === 'V' ? 0 : ong + 1; langOng = Math.max(langOng, ong);
      nul = tegen(w) === 0 ? nul + 1 : 0; langNul = Math.max(langNul, nul);
    }
    for (let i = ws.length - 1; i >= 0 && uitkomst(ws[i]) !== 'V'; i--) nuOng++;
    for (let i = ws.length - 1; i >= 0 && uitkomst(ws[i]) === 'W'; i--) nuWinst++;
    return { nuOng, langOng, langNul, nuWinst };
  }
  function teamRegel(label, ws) {
    const t = { W: 0, G: 0, V: 0 }; ws.forEach((w) => { t[uitkomst(w)]++; });
    const ds = ws.reduce((s, w) => s + voor(w) - tegen(w), 0);
    return h('tr', {}, h('td', { text: label }), h('td', { text: ws.length }), h('td', { text: t.W }), h('td', { text: t.G }), h('td', { text: t.V }),
      h('td', { text: (ds > 0 ? '+' : '') + ds }), h('td', { text: t.W * 3 + t.G }));
  }

  // Lijngrafiek (SVG, zonder bibliotheek): punten na elke competitiewedstrijd
  function grafiekVerloop(ws) {
    const comp = ws.filter((w) => w.soort === 'competitie');
    if (comp.length < 2) return null;
    let tot = 0; const pts = comp.map((w) => { tot += { W: 3, G: 1, V: 0 }[uitkomst(w)]; return { w, p: tot }; });
    const B = 320, H = 150, L = 26, R = 8, T = 12, O = 22;
    const max = Math.max(3, ...pts.map((x) => x.p)), maxR = comp.length * 3;
    const x = (i) => L + (i * (B - L - R)) / (pts.length - 1), y = (v) => T + (H - T - O) * (1 - v / max);
    const NS = 'http://www.w3.org/2000/svg';
    const el = (tag, a) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
    const s = el('svg', { viewBox: `0 0 ${B} ${H}`, class: 'grafiek', role: 'img', 'aria-label': `Punten na elke wedstrijd, nu ${tot}` });
    for (const v of [0, Math.round(max / 2), max]) {
      s.append(el('line', { x1: L, x2: B - R, y1: y(v), y2: y(v), class: 'raster' }));
      const t = el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'as' }); t.textContent = v; s.append(t);
    }
    // Gemiddeld 1,5 punt per wedstrijd als hulplijn
    s.append(el('line', { x1: x(0), y1: y(1.5), x2: x(pts.length - 1), y2: y(Math.min(max, 1.5 * pts.length)), class: 'hulplijn' }));
    s.append(el('polyline', { points: pts.map((q, i) => `${x(i)},${y(q.p)}`).join(' '), class: 'lijn' }));
    pts.forEach((q, i) => { const c = el('circle', { cx: x(i), cy: y(q.p), r: 4, class: 'punt ' + uitkomst(q.w) }); const ti = el('title', {}); ti.textContent = `${tegenstander(q.w)} ${q.w.goals_thuis}-${q.w.goals_uit}: ${q.p} pnt`; c.append(ti); s.append(c); });
    const lab = el('text', { x: B - R, y: H - 4, 'text-anchor': 'end', class: 'as' }); lab.textContent = `wedstrijd ${pts.length}`; s.append(lab);
    const lab0 = el('text', { x: L, y: H - 4, class: 'as' }); lab0.textContent = 'wedstrijd 1'; s.append(lab0);
    return kaart({}, kaartKop('Puntenverloop', `${tot} van ${maxR} punten`), s,
      h('p', { class: 'klein', text: 'Elk bolletje is een competitiewedstrijd (groen winst, grijs gelijk, rood verlies). De stippellijn is 1,5 punt per wedstrijd.' }));
  }

  async function paginaStatistieken() {
    if (!isTeamlid()) return paginaInloggen();
    const soorten = statsFilter ? [statsFilter] : ['competitie', 'beker', 'oefen', 'overig'];
    const [stats, kaarten, opst, goals, d] = await Promise.all([
      vraag(sb.rpc('speler_statistieken', { p_soorten: soorten })),
      vraag(sb.from('kaarten').select('*')),
      vraag(sb.from('opstellingen').select('wedstrijd_id,speler_id,keeper')),
      vraag(sb.from('doelpunten').select('wedstrijd_id,scorer_id,assist_id,eigen_goal_tegenstander')),
      laadOpenbaar(),
    ]);
    const vanaf = st.instellingen.stats_vanaf;
    const vanafTekst = vanaf ? new Date(vanaf).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' }) : null;
    const minW = Number(st.instellingen.min_wedstrijden_ranglijst ?? 3);
    const alleenGoals = st.instellingen.meest_effectief === 'goals';

    const gespeeld = d.wedstrijden.filter(isGespeeld);
    const perSoort = (s) => gespeeld.filter((w) => w.soort === s).length;
    const teamWs = gespeeld.filter((w) => soorten.includes(w.soort));                       // hele seizoen: uitslagen
    const spelerWs = teamWs.filter((w) => !vanaf || w.aftrap.slice(0, 10) >= vanaf);          // vanaf startdatum: spelersgegevens
    const ids = new Set(spelerWs.map((w) => w.id));
    const metGegevens = new Set(opst.filter((o) => ids.has(o.wedstrijd_id)).map((o) => o.wedstrijd_id));
    const wOpId = Object.fromEntries(d.wedstrijden.map((w) => [w.id, w]));
    const mijnGoals = goals.filter((g) => ids.has(g.wedstrijd_id));
    const filterNaam = statsFilter ? ` (${statsFilter})` : '';

    const blokken = [
      seizoenKeuze(d),
      h('div', { class: 'knoppen' }, SOORTEN.map(([naam, s]) => {
        const leeg = s && perSoort(s) === 0;
        return h('button', { class: 'chip', 'aria-pressed': String(statsFilter === s), disabled: leeg || null, title: leeg ? `Nog geen ${naam.toLowerCase()}wedstrijden gespeeld` : null,
          text: s ? `${naam} · ${perSoort(s)}` : `${naam} · ${gespeeld.length}`, onclick: () => { statsFilter = s; toon(); } });
      })),
    ];

    // --- Team (uit de uitslagen, het hele seizoen) ---
    const ons = d.stand.find((s) => s.team === ONS && !/^Beker/.test(s.poule));
    if (ons && (!statsFilter || statsFilter === 'competitie')) {
      blokken.push(tegelRij([['gespeeld', ons.gs], ['voor', ons.dv], ['tegen', ons.dt], ['punten', ons.pt]]),
        h('p', { class: 'klein', text: `Competitie volgens de stand: ${ons.positie}e plaats` }));
    }
    if (teamWs.length) {
      const r = reeksen(teamWs);
      const winst = [...teamWs].sort((a, b) => (voor(b) - tegen(b)) - (voor(a) - tegen(a)));
      const grootsteWinst = winst.find((w) => uitkomst(w) === 'W');
      const grootsteVerlies = [...winst].reverse().find((w) => uitkomst(w) === 'V');
      const recordRegel = (label, w) => w ? h('a', { class: 'rij', href: `#/w/${w.id}` }, h('span', { class: 'groei' }, h('b', { text: label }),
        h('span', { class: 'sub', text: `${w.thuisteam} – ${w.uitteam} · ${kortDatum(w.aftrap)}` })), h('span', { class: 'cijfer', text: `${w.goals_thuis}–${w.goals_uit}` })) : null;
      blokken.push(
        kaart({}, kaartKop('Thuis en uit', `${teamWs.length} gespeeld${filterNaam}`),
          h('table', { class: 'tabel' }, h('thead', {}, h('tr', {}, ['', 'GS', 'W', 'G', 'V', 'DS', 'PT'].map((t) => h('th', { text: t })))),
            h('tbody', {}, teamRegel('Thuis', teamWs.filter((w) => w.ruinen_thuis)), teamRegel('Uit', teamWs.filter((w) => !w.ruinen_thuis)), teamRegel('Totaal', teamWs))),
          h('p', { class: 'klein', text: 'GS gespeeld · W winst · G gelijk · V verlies · DS doelsaldo · PT punten (3 voor winst)' })),
        kaart({}, kaartKop('Reeksen'),
          [['Nu ongeslagen', r.nuOng], ['Nu op rij gewonnen', r.nuWinst], ['Langste reeks ongeslagen', r.langOng], ['Langste reeks zonder tegengoal', r.langNul]]
            .map(([l, v]) => h('div', { class: 'rij' }, h('span', { text: l }), h('span', { class: 'cijfer', text: `${v}×` })))),
        grafiekVerloop(teamWs),
        kaart({}, kaartKop('Records'), recordRegel('Grootste overwinning', grootsteWinst), recordRegel('Grootste nederlaag', grootsteVerlies),
          recordRegel('Meeste doelpunten in één wedstrijd', [...teamWs].sort((a, b) => (b.goals_thuis + b.goals_uit) - (a.goals_thuis + a.goals_uit))[0]),
          !grootsteWinst && !grootsteVerlies ? h('p', { class: 'leeg', text: 'Nog geen overwinning of nederlaag.' }) : null));
      // Man van de wedstrijd: seizoensklassement (aantal keer gekozen)
      const motm = await vraag(sb.rpc('motm_uitslag')).catch(() => []);
      const perW = {};
      motm.filter((m) => teamWs.some((w) => w.id === m.wedstrijd_id)).forEach((m) => { (perW[m.wedstrijd_id] ??= []).push(m); });
      const keer = {};
      Object.values(perW).forEach((lijst) => { const top = Math.max(...lijst.map((m) => m.stemmen)); lijst.filter((m) => m.stemmen === top).forEach((m) => { keer[m.speler_id] = (keer[m.speler_id] || 0) + 1; }); });
      const rang = Object.entries(keer).sort((a, b) => b[1] - a[1]).slice(0, 5);
      blokken.push(kaart({}, kaartKop('🏆 Man van de wedstrijd', 'aantal keer gekozen'),
        rang.length ? rang.map(([id, n], i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i + 1 }), h('b', { class: 'groei', text: spelerNaam(id) }), h('span', { class: 'cijfer', text: `${n}×` })))
          : h('p', { class: 'leeg', text: 'Na elke wedstrijd kan iedereen een week lang stemmen, op de startpagina of de wedstrijdpagina.' })));
    } else {
      blokken.push(kaart({}, h('p', { class: 'leeg', text: `Nog geen ${statsFilter ? statsFilter + 'wedstrijden' : 'wedstrijden'} gespeeld.` })));
    }

    // --- Spelers (uit de ingevoerde wedstrijden) ---
    blokken.push(h('h2', { class: 'tussenkop', text: 'Spelers' }));
    if (!metGegevens.size) {
      blokken.push(kaart({ class: 'accent' }, h('p', { text: `Nog geen wedstrijden${filterNaam} met ingevulde opstelling en doelpunten.` }),
        h('p', { class: 'klein', text: `Spelerscijfers tellen${vanafTekst ? ' vanaf ' + vanafTekst : ''}. Zodra een beheerder na de wedstrijd de opstelling en de doelpunten invult, verschijnen hier topscorers, assists en de andere lijstjes.` })));
    } else {
      const vast = stats.filter((s) => !s.gast);
      const som = (k) => vast.reduce((t, s) => t + Number(s[k]), 0);
      const top = (k) => [...vast].sort((a, b) => b[k] - a[k])[0];
      const ts = top('goals'), ak = top('assists');
      const pw = (s) => s.wedstrijden ? (Number(s.goals) + (alleenGoals ? 0 : Number(s.assists))) / Number(s.wedstrijden) : 0;
      const effectief = vast.filter((s) => s.wedstrijden >= minW).sort((a, b) => pw(b) - pw(a)).slice(0, 5);

      // Speler van de maand: laatste maand met doelpunten of assists
      const perMaand = {};
      for (const g of mijnGoals) {
        const m = wOpId[g.wedstrijd_id].aftrap.slice(0, 7);
        perMaand[m] ??= {};
        if (g.scorer_id) { perMaand[m][g.scorer_id] ??= { g: 0, a: 0 }; perMaand[m][g.scorer_id].g++; }
        if (g.assist_id) { perMaand[m][g.assist_id] ??= { g: 0, a: 0 }; perMaand[m][g.assist_id].a++; }
      }
      const maand = Object.keys(perMaand).sort().pop();
      const svdm = maand ? Object.entries(perMaand[maand]).sort((a, b) => (b[1].g + b[1].a) - (a[1].g + a[1].a) || b[1].g - a[1].g)[0] : null;

      // Gouden duo: aangever -> doelpuntenmaker
      const duos = {};
      for (const g of mijnGoals) if (g.scorer_id && g.assist_id) { const k = `${g.assist_id}|${g.scorer_id}`; duos[k] = (duos[k] || 0) + 1; }
      const topDuos = Object.entries(duos).sort((a, b) => b[1] - a[1]).slice(0, 3);

      // IJzeren man: meeste wedstrijden gespeeld
      const gespeeldPer = {};
      opst.filter((o) => metGegevens.has(o.wedstrijd_id)).forEach((o) => { gespeeldPer[o.speler_id] = (gespeeldPer[o.speler_id] || 0) + 1; });
      const ijzer = Object.entries(gespeeldPer).filter(([id]) => !st.spelers.find((s) => s.id === id)?.gast).sort((a, b) => b[1] - a[1]).slice(0, 5);

      // Hattricks
      const perScorerPerWedstrijd = {};
      mijnGoals.filter((g) => g.scorer_id).forEach((g) => { const k = `${g.wedstrijd_id}|${g.scorer_id}`; perScorerPerWedstrijd[k] = (perScorerPerWedstrijd[k] || 0) + 1; });
      const hattricks = Object.entries(perScorerPerWedstrijd).filter(([, n]) => n >= 3).map(([k, n]) => { const [wid, sid] = k.split('|'); return { w: wOpId[wid], naam: spelerNaam(sid), n }; });

      blokken.push(
        tegelRij([['goals', som('goals')], ['assists', som('assists')], ['goals p/w', komma(som('goals') / metGegevens.size)], ['scoorden', vast.filter((s) => s.goals > 0).length]]),
        h('p', { class: 'klein', text: `Uit ${metGegevens.size} ingevoerde wedstrijd(en)${vanafTekst ? ', vanaf ' + vanafTekst : ''}${filterNaam}` }),
        h('div', { class: 'duo' },
          kaart({ class: 'donker' }, h('h3', { class: 'label', text: 'Topscorer' }), h('b', { text: ts?.goals ? ts.naam : '–' }), h('span', { class: 'groot', text: ts?.goals ?? 0 }), h('span', { class: 'klein', text: 'goals' })),
          kaart({ class: 'accent' }, h('h3', { class: 'label', text: 'Assistkoning' }), h('b', { text: ak?.assists ? ak.naam : '–' }), h('span', { class: 'groot', text: ak?.assists ?? 0 }), h('span', { class: 'klein', text: 'assists' }))),
        svdm ? kaart({}, kaartKop('Speler van de maand', maandNaam(`${maand}-15`)), h('div', { class: 'rij' }, h('b', { text: spelerNaam(svdm[0]) }),
          h('span', { class: 'klein', text: `${svdm[1].g} goals · ${svdm[1].a} assists` }))) : null,
        kaart({}, kaartKop('Meest effectief', `${alleenGoals ? 'G' : 'G+A'} per wedstrijd · min. ${minW} wedstr.`),
          effectief.length ? effectief.map((s, i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i + 1 }),
            h('span', { class: 'groei' }, h('b', { text: s.naam }), h('span', { class: 'sub', text: `${s.wedstrijden} wedstr. · ${s.goals} goals · ${s.assists} assists` })),
            h('span', { class: 'cijfer', text: komma(pw(s)) }))) : h('p', { class: 'leeg', text: `Nog niemand met ${minW} of meer wedstrijden.` })),
        kaart({}, kaartKop('Gouden duo', 'aangever → doelpuntenmaker'),
          topDuos.length ? topDuos.map(([k, n]) => { const [a, s] = k.split('|'); return h('div', { class: 'rij' }, h('span', {}, h('b', { text: `${spelerNaam(a)} → ${spelerNaam(s)}` })), h('span', { class: 'cijfer', text: `${n}×` })); })
            : h('p', { class: 'leeg', text: 'Nog geen doelpunt met assist.' })),
        kaart({}, kaartKop('IJzeren man', 'meeste wedstrijden gespeeld'),
          ijzer.map(([id, n], i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i + 1 }), h('span', { class: 'groei' }, h('b', { text: spelerNaam(id) })),
            h('span', { class: 'klein', text: `${n} van ${metGegevens.size} · ${Math.round((n / metGegevens.size) * 100)}%` })))),
        hattricks.length ? kaart({}, kaartKop('Hattricks'), hattricks.map((x) => h('a', { class: 'rij', href: `#/w/${x.w.id}` }, h('span', {}, h('b', { text: x.naam }),
          h('span', { class: 'sub', text: `${tegenstander(x.w)} · ${kortDatum(x.w.aftrap)}` })), h('span', { class: 'cijfer', text: `${x.n}×` })))) : null,
        kaart({}, kaartKop('Volledige stand', 'W wedstrijden · G goals · A assists'),
          h('table', { class: 'tabel' }, h('thead', {}, h('tr', {}, h('th', { text: '#' }), h('th', { text: 'Speler' }), h('th', { text: 'W' }), h('th', { text: 'G' }), h('th', { text: 'A' }))),
            h('tbody', {}, [...stats].sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.naam.localeCompare(b.naam)).map((s, i) =>
              h('tr', {}, h('td', { text: i + 1 }), h('td', { text: s.naam + (s.gast ? ' (gast)' : '') }), h('td', { text: s.wedstrijden }), h('td', { text: s.goals || '–' }), h('td', { text: s.assists || '–' })))))),
        kaart({}, kaartKop('De nul', 'wedstrijden zonder tegengoal als keeper'),
          stats.filter((s) => s.nul > 0).length ? stats.filter((s) => s.nul > 0).sort((a, b) => b.nul - a.nul).map((s) => h('div', { class: 'rij' }, h('b', { text: s.naam }), h('span', { class: 'cijfer', text: s.nul }))) : h('p', { class: 'leeg', text: 'Nog geen nul gehouden.' })));
    }

    // --- Kaarten (zelfde filter) ---
    const mijnKaarten = kaarten.filter((k) => ids.has(k.wedstrijd_id));
    blokken.push(kaart({}, kaartKop('Kaarten', filterNaam.trim()), mijnKaarten.length ? mijnKaarten.map((k) => { const w = wOpId[k.wedstrijd_id]; return h('div', { class: 'rij' },
      h('span', {}, h('b', { text: spelerNaam(k.speler_id) }), h('span', { class: 'sub', text: `${kortDatum(w.aftrap)} · ${tegenstander(w)}` })),
      h('span', { class: 'etiket' + (k.kleur === 'geel' ? '' : ' rood'), text: k.kleur })); }) : h('p', { class: 'leeg', text: 'Geen kaarten.' })));
    return blokken;
  }

  // ---------- Pagina: Kratje bier en hapjes ----------
  async function paginaKratje() {
    if (!isTeamlid()) return paginaInloggen();
    const [d, rollen, statussen, rooster] = await Promise.all([
      laadOpenbaar(),
      vraag(sb.from('wedstrijdrollen').select('*').in('rol', ['koeljoppe', 'hapjes'])),
      vraag(sb.from('kratje').select('*')),
      vraag(sb.from('taakrooster').select('*').order('volgorde')),
    ]);
    const nu = Date.now();
    const perW = Number(st.instellingen.kratje_per_wedstrijd ?? 2);
    const ws = d.wedstrijden.filter((w) => w.status !== 'afgelast' && w.soort !== 'oefen');
    const wie = (w) => rollen.filter((r) => r.wedstrijd_id === w.id && r.rol === taakVan(w)).map((r) => r.speler_id);
    const opmerking = (w) => rooster.find((r) => r.wedstrijd_id === w.id)?.opmerking;
    const status = (id) => statussen.find((x) => x.wedstrijd_id === id)?.status || 'open';
    const voorbij = (w) => new Date(w.aftrap).getTime() < nu;

    // Telling per speler (kratje en hapjes samen)
    const telling = {};
    for (const w of ws) for (const sid of wie(w)) {
      telling[sid] ??= { ingedeeld: 0, gedaan: 0, vergeten: 0 };
      telling[sid].ingedeeld++;
      if (status(w.id) === 'gedaan') telling[sid].gedaan++;
      if (status(w.id) === 'niet_nagekomen') telling[sid].vergeten++;
    }

    const zet = async (w, nieuw) => {
      const namen = wie(w).map(spelerNaam);
      if (nieuw === 'niet_nagekomen' && !confirm(namen.length ? `Niet nagekomen? ${namen.join(' en ')} krijg${namen.length === 1 ? 't' : 'en'} dan elk een blaker.` : 'Niet nagekomen? Er is niemand ingedeeld, dus er worden geen blakers gegeven.')) return;
      try { await vraag(sb.rpc('kratje_afhandelen', { p_wedstrijd: w.id, p_status: nieuw })); melding('Opgeslagen'); toon(); } catch (e) { melding(e.message); }
    };
    const verdeel = async () => {
      const leeg = ws.filter((w) => !voorbij(w) && w.status === 'gepland' && !opmerking(w) && wie(w).length < perW);
      if (!leeg.length) { melding('Alle komende wedstrijden zijn al ingedeeld'); return; }
      if (!confirm(`${leeg.length} wedstrijd(en) zonder (volledige) indeling verdelen over de spelers?`)) return;
      const kandidaten = st.spelers.filter((x) => x.actief && !x.gast);
      if (kandidaten.length < perW) { melding('Te weinig actieve spelers'); return; }
      const geplandNog = rooster.filter((r) => !r.wedstrijd_id).flatMap((r) => r.speler_ids);
      const aantal = Object.fromEntries(kandidaten.map((x) => [x.id, (telling[x.id]?.ingedeeld || 0) + geplandNog.filter((id) => id === x.id).length]));
      const nieuw = [];
      for (const w of leeg) {
        const al = wie(w);
        const kies = kandidaten.filter((x) => !al.includes(x.id))
          .sort((a, b) => aantal[a.id] - aantal[b.id] || Math.random() - 0.5).slice(0, perW - al.length);
        for (const x of kies) { aantal[x.id]++; nieuw.push({ wedstrijd_id: w.id, speler_id: x.id, rol: taakVan(w) }); }
      }
      try { await vraag(sb.from('wedstrijdrollen').insert(nieuw)); melding(`${leeg.length} wedstrijd(en) ingedeeld`); toon(); } catch (e) { melding(e.message); }
    };

    const etiket = { open: ['', 'open'], gedaan: [' groen', 'gedaan'], niet_nagekomen: [' rood', 'niet nagekomen'] };
    const regel = (w) => {
      const namen = wie(w).map(spelerNaam);
      const s = status(w.id);
      return h('div', { class: 'kaart', style: null },
        h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: namen.join(' & ') || opmerking(w) || 'Nog niet ingedeeld' }),
          h('span', { class: 'sub', text: `${TAAK_ICOON[taakVan(w)]} ${TAAK[taakVan(w)]} · ${dagDatum(w.aftrap)} · ${w.ruinen_thuis ? 'thuis tegen ' + w.uitteam : 'uit bij ' + w.thuisteam}` })),
          voorbij(w) || s !== 'open' ? h('span', { class: 'etiket' + etiket[s][0], text: etiket[s][1] }) : null, isStaf() ? h('a', { class: 'icoonknop', href: `#/beheer/w/${w.id}`, 'aria-label': 'Personen wijzigen', title: 'Personen wijzigen' }, svg(ICOON.potlood)) : null),
        isStaf() && voorbij(w) ? h('div', { class: 'knoppen' },
          voorbij(w) ? [
            h('button', { class: 'chip', 'aria-pressed': String(s === 'gedaan'), text: 'Gedaan', onclick: () => zet(w, s === 'gedaan' ? 'open' : 'gedaan') }),
            h('button', { class: 'chip', 'aria-pressed': String(s === 'niet_nagekomen'), text: 'Niet nagekomen', onclick: () => zet(w, s === 'niet_nagekomen' ? 'open' : 'niet_nagekomen') })] : null,
          null) : null);
    };
    const komend = ws.filter((w) => !voorbij(w));
    const geweest = ws.filter((w) => voorbij(w) && (wie(w).length || opmerking(w) || status(w.id) !== 'open')).reverse();
    const nogNiet = rooster.filter((r) => !r.wedstrijd_id);
    const rangen = Object.entries(telling).sort((a, b) => b[1].vergeten - a[1].vergeten || b[1].ingedeeld - a[1].ingedeeld || spelerNaam(a[0]).localeCompare(spelerNaam(b[0])));
    return [
      h('p', { class: 'klein', text: `Thuis neemt een duo samen een kratje bier mee, uit zorgt een duo voor hapjes voor in de trein. Vergeten? Dan krijgen ze allebei een blaker.` }),
      isStaf() ? h('button', { class: 'knop', text: 'Lege plekken eerlijk verdelen', onclick: verdeel }) : null,
      kaart({}, kaartKop('Komende wedstrijden', `${komend.length}`), komend.length ? komend.map(regel) : h('p', { class: 'leeg', text: 'Geen wedstrijden meer gepland.' })),
      nogNiet.length ? kaart({}, kaartKop('Nog niet in het programma', 'wordt vanzelf gekoppeld'), nogNiet.map((r) => h('div', { class: 'rij' },
        h('span', { class: 'groei' }, h('b', { text: r.speler_ids.map(spelerNaam).join(' & ') || r.opmerking || '–' }),
          h('span', { class: 'sub', text: `${TAAK_ICOON[r.taak]} ${TAAK[r.taak]} · ${r.ruinen_thuis ? 'thuis tegen' : 'uit bij'} ${r.zoekterm}` }))))) : null,
      geweest.length ? kaart({}, kaartKop('Geweest'), geweest.map(regel)) : null,
      kaart({}, kaartKop('Telling', 'ingedeeld · gedaan · vergeten'),
        rangen.length ? h('table', { class: 'tabel' }, h('thead', {}, h('tr', {}, ['Speler', 'Ingedeeld', 'Gedaan', 'Vergeten'].map((t) => h('th', { text: t })))),
          h('tbody', {}, rangen.map(([id, t]) => h('tr', { class: id === st.profiel?.speler_id ? 'wij' : null }, h('td', { text: spelerNaam(id) }), h('td', { text: t.ingedeeld }), h('td', { text: t.gedaan || '–' }), h('td', { text: t.vergeten || '–' })))))
          : h('p', { class: 'leeg', text: 'Nog niemand ingedeeld.' })),
    ];
  }

  // ---------- Pagina: Meer ----------
  async function paginaMeer() {
    if (!isTeamlid()) return paginaInloggen();
    const o = st.onderdelen;
    const links = [['#/trainingen', 'Trainingen', 'Aan- en afmelden'], ['#/stand', 'Stand', 'Competitie en beker']];
    if (o.koeljoppe) links.push(['#/kratje', '🍺 Kratje bier & 🥨 hapjes', 'Rooster en telling']);
    if (o.statuten) links.push(['#/statuten', 'Statuten', 'De regels en hun prijs']);
    if (o.blakers) links.push(['#/blakers', 'Blakers', 'Openstaand en archief']);
    if (o.verjaardagen) links.push(['#/verjaardagen', 'Verjaardagen', 'Wie is er binnenkort jarig']);
    links.push(['#/berichten', 'Meldingen', 'Alles wat de app je stuurde']);
    if (o.blakers) links.splice(0, 0, ['blakers/', '🍺 Blakers-omgeving', 'Stand, inlossen met foto, regels · eigen app-icoon']);
    const rij = ([href, t, sub]) => h('a', { class: 'rij', href }, h('span', { class: 'groei' }, h('b', { text: t }), h('span', { class: 'sub', text: sub })), h('span', { text: '→' }));
    const open = [!alsApp() && 'app', !lees('r1-push') && 'meldingen', o.agenda !== false && !lees('r1-agenda') && 'agenda'].filter(Boolean);
    return [
      kaart({}, rij(['#/instellingen', '⚙️ Mijn instellingen', open.length ? `Nog niet ingesteld: ${open.join(', ')}` : 'App, meldingen, agenda, verjaardag, account'])),
      kaart({}, links.map(rij)),
      isStaf() ? kaart({}, rij(['#/beheer', 'Beheer', (st.taken || []).length ? `${st.taken.length} taken` : 'Alles bijgewerkt'])) : null,
    ];
  }
  // ---------- Pushmeldingen ----------
  const SOORTEN_MELDING = [['kratje', 'Kratje bier en hapjes (avond ervoor, als jij aan de beurt bent)'], ['aanmelden', 'Herinnering aanmelden (twee dagen voor een wedstrijd)'],
    ['training', 'Training afgelast of verplaatst'], ['wedstrijd', 'Wedstrijd afgelast of andere aftrap'], ['mededeling', 'Nieuwe mededeling op het prikbord'],
    ['beheer', 'Takenlijst beheer (dagelijks om 19 uur, alleen als er iets te doen is)'], ['blakers', 'Blakers: indiening beoordeeld (en voor de commissieleider: nieuwe indiening)']];
  const naarBytes = (b64) => { const p = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(p), (c) => c.charCodeAt(0)); };
  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  async function blokMeldingen() {
    const kan = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const kop = kaartKop('Meldingen op je telefoon', null, svg(ICOON.bel));
    if (!kan) {
      return kaart({}, kop, h('p', { class: 'klein', text: isIos() && !alsApp()
        ? 'Op de iPhone werken meldingen alleen in de app: zet de site eerst op je beginscherm (zie hierboven), open hem daarvandaan en zet hier meldingen aan.'
        : 'Deze browser ondersteunt geen meldingen. Probeer Chrome of Safari, of zet de site op je beginscherm.' }));
    }
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(null), 3000))]);
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    const rij = sub ? (await vraag(sb.from('push_abonnementen').select('*').eq('endpoint', sub.endpoint)))[0] : null;
    if (!sub || !rij) {
      if (Notification.permission === 'denied') return kaart({}, kop, h('p', { class: 'klein', text: 'Je hebt meldingen voor deze site geblokkeerd. Zet ze aan in de instellingen van je telefoon of browser, en kom dan hier terug.' }));
      return kaart({}, kop, h('p', { class: 'klein', text: BLAKERMODUS ? 'Krijg een seintje bij een nieuwe blaker, een indiening en de beoordeling ervan. Per telefoon aan te zetten.' : 'Krijg een seintje als jij het kratje of de hapjes moet meenemen, als je je nog niet hebt aangemeld, of als een training of wedstrijd wordt afgelast. Per telefoon aan te zetten.' }),
        h('button', { class: 'knop', text: 'Meldingen aanzetten', onclick: async (e) => {
          e.target.disabled = true;
          try {
            if (!st.instellingen.vapid_publiek) throw new Error('Meldingen zijn nog niet ingesteld');
            if (await Notification.requestPermission() !== 'granted') throw new Error('Geen toestemming gekregen voor meldingen');
            const r = reg || await navigator.serviceWorker.ready;
            const nieuw = sub || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: naarBytes(st.instellingen.vapid_publiek) });
            const j = nieuw.toJSON();
            await vraag(sb.from('push_abonnementen').upsert({ endpoint: j.endpoint, profiel_id: st.profiel.id, p256dh: j.keys.p256dh, auth: j.keys.auth }));
            bewaar('r1-push', '1'); melding('Meldingen staan aan'); toon();
          } catch (err) { melding(err.message); e.target.disabled = false; }
        } }));
    }
    const zet = async (soort) => {
      const nieuw = rij.soorten.includes(soort) ? rij.soorten.filter((x) => x !== soort) : [...rij.soorten, soort];
      try { await vraag(sb.from('push_abonnementen').update({ soorten: nieuw }).eq('endpoint', rij.endpoint)); toon(); } catch (e) { melding(e.message); }
    };
    bewaar('r1-push', '1');
    return kaart({}, kop, h('p', { class: 'status-goed', text: '✅ Meldingen staan aan op dit apparaat' }),
      SOORTEN_MELDING.filter(([k]) => (k !== 'beheer' || isStaf()) && (!BLAKERMODUS || ['blakers', 'mededeling'].includes(k))).map(([k, label]) => h('div', { class: 'rij' }, h('span', { class: 'groei klein-tekst', text: label }),
        h('button', { class: 'schakel', role: 'switch', 'aria-checked': String(rij.soorten.includes(k)), 'aria-label': label, onclick: () => zet(k) }, h('span')))),
      h('div', { class: 'knoppen' },
        h('button', { class: 'knop stil klein-knop', text: 'Stuur testmelding', onclick: async () => {
          const { data, error } = await sb.functions.invoke('meldingen', { body: { actie: 'test' } });
          melding(error ? 'Test mislukt: ' + error.message : data?.verstuurd ? 'Testmelding verstuurd' : 'Geen telefoon gevonden om naar te sturen');
        } }),
        h('button', { class: 'knop stil klein-knop', text: 'Uitzetten', onclick: async () => {
          try { await vraag(sb.from('push_abonnementen').delete().eq('endpoint', rij.endpoint)); await sub.unsubscribe(); try { localStorage.removeItem('r1-push'); } catch { /* */ } melding('Meldingen uitgezet'); toon(); } catch (e) { melding(e.message); }
        } })));
  }
  async function blokAgenda() {
    let s = (await vraag(sb.from('agenda_sleutels').select('sleutel').eq('profiel_id', st.profiel.id).maybeSingle()));
    const url = s ? `${C.supabaseUrl}/functions/v1/agenda?k=${s.sleutel}` : null;
    return kaart({}, kaartKop('Agenda-abonnement'),
      h('p', { class: 'klein', text: 'Wedstrijden en trainingen in je telefoonagenda, met verzameltijd en adres. Wijzigingen en afgelastingen komen er vanzelf in. Afgemeld? Dan staat er een ❌ voor; nog niet gereageerd op een wedstrijd: een ❓. Deel deze link niet: hij is persoonlijk.' }),
      url && lees('r1-agenda') ? h('p', { class: 'status-goed', text: '✅ Toegevoegd (op dit apparaat)' }) : null,
      url ? [h('a', { class: 'knop', href: url.replace(/^https:/, 'webcal:'), text: 'Toevoegen aan agenda', onclick: () => bewaar('r1-agenda', '1') }),
        h('button', { class: 'knop stil', text: 'Link kopiëren', onclick: async () => { await navigator.clipboard.writeText(url); bewaar('r1-agenda', '1'); melding('Link gekopieerd'); } }),
        h('details', { class: 'meer-menu' }, h('summary', { 'aria-label': 'Meer opties', title: 'Meer opties' }, svg(ICOON.meer)),
          h('p', { class: 'klein', text: 'Denk je dat iemand anders je link heeft? Maak een nieuwe; de oude werkt dan niet meer.' }),
          h('button', { class: 'knop gevaar', text: 'Nieuwe link maken (oude stopt)', onclick: async () => {
            if (!confirm('Nieuwe agendalink maken? De oude link stopt; je moet de agenda opnieuw toevoegen.')) return;
            await vraag(sb.from('agenda_sleutels').delete().eq('profiel_id', st.profiel.id));
            await vraag(sb.from('agenda_sleutels').insert({ profiel_id: st.profiel.id })); toon();
          } }))]
        : h('button', { class: 'knop', text: 'Maak mijn agendalink', onclick: async () => { await vraag(sb.from('agenda_sleutels').insert({ profiel_id: st.profiel.id })); toon(); } }));
  }
  async function uitloggen() {
    if (isTeamlid() && !confirm('Uitloggen? Om weer in te loggen heb je een nieuwe e-mail met code nodig.')) return;
    await sb.auth.signOut();
    try { localStorage.removeItem('r1-openbaar'); } catch { /* */ }
    if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('r1-data')) await caches.delete(k);
    location.hash = '#/'; await start();
  }

  function paginaApp() {
    if (alsApp()) return [kaart({}, h('h2', { class: 'titel', text: 'Al geïnstalleerd' }), h('p', { text: 'Je gebruikt de site al als app. Er hoeft niets meer te gebeuren.' }))];
    return [kaart({}, h('h2', { class: 'titel', text: 'Op je beginscherm' }),
      h('p', { text: 'Installeer de site als app: dan opent hij schermvullend, zonder adresbalk.' }),
      installatieKnop()),
    kaart({}, kaartKop('iPhone'), h('ol', {}, h('li', { text: 'Open de site in Safari' }), h('li', { text: 'Tik op Deel' }), h('li', { text: 'Kies Zet op beginscherm' }))),
    kaart({}, kaartKop('Android'), h('ol', {}, h('li', { text: 'Open de site in Chrome' }), h('li', { text: 'Tik op Installeren, of op het menu ⋮' }), h('li', { text: 'Kies App installeren' })))];
  }
  // Draait de site als geïnstalleerde app (vanaf het beginscherm)?
  const alsApp = () => window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches || window.navigator.standalone === true;
  let installPrompt = null;
  window.addEventListener('appinstalled', () => { installPrompt = null; toon(); });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
  function installatieKnop() {
    if (!installPrompt) return null;
    return h('button', { class: 'knop', text: 'Installeer', onclick: async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; toon(); } });
  }

  // ---------- Pagina: Inloggen ----------
  let inlogEmail = '';
  const inlogManier = () => (lees('r1-inlog') === 'wachtwoord' ? 'wachtwoord' : 'code');
  function paginaInloggen() {
    if (isTeamlid()) { location.hash = '#/'; return []; }
    const blokken = [h('h2', { class: 'titel', text: 'Inloggen voor teamleden' }),
      h('div', { class: 'keuze', role: 'group', 'aria-label': 'Manier van inloggen' },
        h('button', { class: 'chip', type: 'button', 'aria-pressed': String(inlogManier() === 'code'), text: 'Code per mail', onclick: () => { bewaar('r1-inlog', 'code'); toon(); } }),
        h('button', { class: 'chip', type: 'button', 'aria-pressed': String(inlogManier() === 'wachtwoord'), text: 'Wachtwoord', onclick: () => { bewaar('r1-inlog', 'wachtwoord'); inlogEmail = ''; toon(); } })),
      h('p', { class: 'klein', text: inlogManier() === 'code' ? 'Je krijgt een e-mail met een code en een inloglink.' : 'Nog geen wachtwoord? Log één keer in met een code en stel het in bij Mijn instellingen.' })];
    if (st.sessie && !isTeamlid()) {
      blokken.push(kaart({}, h('p', { class: 'waarschuwing', text: 'Je bent ingelogd, maar je account is (nog) niet goedgekeurd. Vraag hieronder toegang aan of neem contact op met een beheerder.' }),
        h('button', { class: 'knop stil', text: 'Uitloggen', onclick: uitloggen })));
    } else if (inlogManier() === 'wachtwoord') {
      const email = h('input', { type: 'email', autocomplete: 'username', required: true, id: 'email', placeholder: 'naam@voorbeeld.nl' });
      const ww = h('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'wachtwoord', maxlength: 72 });
      blokken.push(kaart({}, h('form', { onsubmit: async (e) => {
        e.preventDefault();
        const knop = e.target.querySelector('button'); knop.disabled = true;
        const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: ww.value });
        knop.disabled = false;
        if (error) {
          melding(error.status === 429 || /rate limit|too many/i.test(error.message) ? 'Te vaak geprobeerd. Wacht even, of log in met een code.' : 'E-mailadres of wachtwoord klopt niet. Wachtwoord vergeten? Kies "Code per mail".');
          return;
        }
        location.hash = '#/'; await start();
      } }, h('label', { class: 'veld', for: 'email' }, 'E-mailadres', email), h('label', { class: 'veld', for: 'wachtwoord' }, 'Wachtwoord', ww),
        h('button', { class: 'knop', type: 'submit', text: 'Inloggen' }))));
    } else if (!inlogEmail) {
      const email = h('input', { type: 'email', autocomplete: 'email', required: true, id: 'email', placeholder: 'naam@voorbeeld.nl' });
      blokken.push(kaart({}, h('form', { class: 'kaart', style: null, onsubmit: async (e) => {
        e.preventDefault();
        const knop = e.target.querySelector('button'); knop.disabled = true;
        const { error } = await sb.auth.signInWithOtp({ email: email.value.trim(), options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
        knop.disabled = false;
        if (error && !/not found|signups not allowed/i.test(error.message)) {
          const teVaak = error.status === 429 || /rate limit|security purposes|seconds/i.test(error.message);
          melding(teVaak ? 'Je hebt net al een e-mail gekregen. Kijk in je inbox (en spam) of wacht een paar minuten.' : 'Versturen lukte niet. Probeer het later opnieuw.');
          if (teVaak) { inlogEmail = email.value.trim(); toon(); }
          return;
        }
        inlogEmail = email.value.trim(); toon();   // zelfde melding bij onbekend adres: verraadt niet wie er toegang heeft
      } }, h('label', { class: 'veld', for: 'email' }, 'E-mailadres', email), h('button', { class: 'knop', type: 'submit', text: 'Stuur inlogcode' }))));
    } else {
      const code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 12, id: 'code' });
      setTimeout(() => code.focus(), 50);
      blokken.push(kaart({ class: 'accent' }, h('h3', { class: 'label', text: 'Check je mail' }),
        h('p', { text: `Als ${inlogEmail} toegang heeft, staat er nu een e-mail klaar met een code en een inlogknop.` }),
        h('p', { class: 'klein', text: 'De knop in de mail werkt alleen in deze browser. Lees je je mail op een ander apparaat of in een andere app? Typ dan de code hieronder over. Gebruik altijd de nieuwste mail.' }),
        h('form', { onsubmit: async (e) => {
          e.preventDefault();
          let gelukt = false;
          for (const type of ['email', 'magiclink', 'invite']) {
            const { error } = await sb.auth.verifyOtp({ email: inlogEmail, token: code.value.replace(/\D/g, ''), type });
            if (!error) { gelukt = true; break; }
          }
          if (!gelukt) { melding('Die code klopt niet of is verlopen. Gebruik de code uit de nieuwste mail.'); return; }
          inlogEmail = ''; location.hash = '#/'; await start();
        } }, h('label', { class: 'veld', for: 'code' }, 'Code uit de e-mail', code), h('button', { class: 'knop', type: 'submit', text: 'Inloggen', style: null })),
        h('button', { class: 'knop stil', text: 'Ander e-mailadres', onclick: () => { inlogEmail = ''; toon(); } })));
    }
    const naam = h('input', { type: 'text', autocomplete: 'name', id: 'aanvraag-naam', required: true, maxlength: 80 });
    const mail = h('input', { type: 'email', autocomplete: 'email', id: 'aanvraag-mail', required: true });
    blokken.push(kaart({}, h('h3', { class: 'label', text: 'Nog geen toegang?' }),
      h('p', { class: 'klein', text: 'Vraag toegang aan. Een beheerder van Ruinen 1 keurt het goed; daarna kun je inloggen.' }),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        try { await vraag(sb.rpc('vraag_toegang', { p_email: mail.value, p_naam: naam.value })); melding('Aanvraag verstuurd'); e.target.reset(); }
        catch (err) { melding(err.message); }
      } }, h('label', { class: 'veld', for: 'aanvraag-naam' }, 'Je naam', naam), h('label', { class: 'veld', for: 'aanvraag-mail' }, 'E-mailadres', mail),
        h('button', { class: 'knop rand', type: 'submit', text: 'Toegang aanvragen' }))));
    return blokken;
  }

  // ---------- Pagina's: Statuten en Blakers ----------
  async function paginaStatuten() {
    if (!isTeamlid()) return paginaInloggen();
    const alle = await vraag(sb.from('statuten').select('*').order('gearchiveerd').order('volgorde'));
    const regels = alle.filter((r) => !r.gearchiveerd);
    if (isCommissie()) return [blokStatutenBewerken(alle), st.instellingen.blakers_commissie_tekst ? h('p', { class: 'klein uitleg', text: st.instellingen.blakers_commissie_tekst }) : null];
    return [kaart({}, kaartKop('Statuten', st.instellingen.blaker_waarde || ''),
      regels.length ? regels.map((r, i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i + 1 }), h('span', { class: 'groei', text: r.tekst }), h('span', { class: 'cijfer', text: r.prijs }))) : h('p', { class: 'leeg', text: 'Nog geen regels.' }),
      st.instellingen.blakers_commissie_tekst ? h('p', { class: 'klein', text: st.instellingen.blakers_commissie_tekst }) : null,
      null)];
  }
  // Regels (statuten) bewerken: alleen de commissieleider, in de blakers-omgeving
  function blokStatutenBewerken(regels) {
    const nieuweTekst = h('input', { type: 'text', id: 'r-tekst', maxlength: 300 });
    const nieuwePrijs = h('input', { type: 'number', id: 'r-prijs', min: 0, step: '0.5', value: 1 });
    return kaart({}, kaartKop('Regels beheren', 'commissieleider'),
        regels.map((r) => {
        if (open.regel !== r.id) {
          return h('div', { class: 'rij' + (r.gearchiveerd ? ' gedimd' : '') }, h('span', { class: 'groei' }, h('b', { text: r.tekst }),
            r.gearchiveerd ? h('span', { class: 'sub', text: 'gearchiveerd' }) : null), h('span', { class: 'cijfer', text: r.prijs }),
            icoonKnop(ICOON.potlood, 'Regel bewerken', () => { open.regel = r.id; toon(); }));
        }
        const t = h('input', { type: 'text', value: r.tekst, maxlength: 300, 'aria-label': 'Regel' });
        const pr = h('input', { type: 'number', value: r.prijs, min: 0, step: '0.5', 'aria-label': 'Prijs' });
        const vg = h('input', { type: 'number', value: r.volgorde, 'aria-label': 'Volgorde' });
        return h('div', { class: 'kaart bewerk' }, h('label', { class: 'veld' }, 'Regel', t),
          h('div', { class: 'raster2' }, h('label', { class: 'veld' }, 'Prijs', pr), h('label', { class: 'veld' }, 'Volgorde', vg)),
          h('div', { class: 'knoppen' },
            h('button', { class: 'knop', text: 'Opslaan', onclick: async () => { try { await vraag(sb.from('statuten').update({ tekst: t.value, prijs: Number(pr.value), volgorde: Number(vg.value), geldig_vanaf: lokaal(Date.now()) }).eq('id', r.id)); open.regel = null; melding('Regel opgeslagen'); toon(); } catch (e) { melding(e.message); } } }),
            h('button', { class: 'knop stil', text: 'Annuleren', onclick: () => { open.regel = null; toon(); } }),
            h('button', { class: 'knop gevaar', text: r.gearchiveerd ? 'Terugzetten' : 'Archiveren', onclick: async () => {
              try { await vraag(sb.from('statuten').update({ gearchiveerd: !r.gearchiveerd }).eq('id', r.id)); open.regel = null;
                melding(r.gearchiveerd ? 'Regel teruggezet' : 'Regel gearchiveerd', () => vraag(sb.from('statuten').update({ gearchiveerd: r.gearchiveerd }).eq('id', r.id))); toon(); } catch (e) { melding(e.message); }
            } })));
      }),
      h('details', { class: 'uitklap' }, h('summary', { text: '+ Regel toevoegen' }),
        h('label', { class: 'veld', for: 'r-tekst' }, 'Nieuwe regel', nieuweTekst), h('label', { class: 'veld', for: 'r-prijs' }, 'Prijs', nieuwePrijs),
        h('button', { class: 'knop rand', text: 'Toevoegen', onclick: async () => {
          if (!nieuweTekst.value.trim()) return;
          try { await vraag(sb.from('statuten').insert({ tekst: nieuweTekst.value.trim(), prijs: Number(nieuwePrijs.value), volgorde: regels.length + 1 })); toon(); } catch (e) { melding(e.message); }
        } })),
      h('p', { class: 'klein', text: 'Een gewijzigde of gearchiveerde regel verandert niets aan blakers die al gegeven zijn.' }));
  }
  const BLAKER_KLEUR = { open: '', ingelost: ' groen', vervallen: ' grijs' };
  const BLAKER_VOLGENDE = { open: 'ingelost', ingelost: 'vervallen', vervallen: 'open' };
  async function paginaBlakers() {
    if (!isTeamlid()) return paginaInloggen();
    const [blakers, regels] = await Promise.all([vraag(sb.from('blakers').select('*').order('datum', { ascending: false })), vraag(sb.from('statuten').select('*').eq('gearchiveerd', false).order('volgorde'))]);
    const open = blakers.filter((b) => b.status === 'open');
    const perSpeler = {}; open.forEach((b) => { perSpeler[b.speler_id] = (perSpeler[b.speler_id] || 0) + Number(b.prijs); });
    const mijnOpen = open.filter((b) => b.speler_id === st.profiel?.speler_id).length;
    const blokken = [BLAKERMODUS ? blokPushOproep() : null];
    if (BLAKERMODUS && mijnOpen) blokken.push(h('a', { class: 'knop', href: '#/indienen', text: `📸 ${mijnOpen} blaker${mijnOpen > 1 ? 's' : ''} inlossen met een foto` }));
    blokken.push(kaart({}, kaartKop('Openstaande blakers', `totaal ${Object.values(perSpeler).reduce((a, b) => a + b, 0)}`),
      Object.keys(perSpeler).length ? Object.entries(perSpeler).sort((a, b) => b[1] - a[1]).map(([id, n]) => h('div', { class: 'rij' }, h('b', { text: spelerNaam(id) }), h('span', { class: 'cijfer', text: n }))) : h('p', { class: 'leeg', text: 'Niets open.' })));
    // Klassement: wie kreeg er dit seizoen de meeste (vervallen telt niet mee)
    const telt = {}; blakers.filter((b) => b.status !== 'vervallen').forEach((b) => { telt[b.speler_id] = (telt[b.speler_id] || 0) + 1; });
    const rang = Object.entries(telt).sort((a, b) => b[1] - a[1] || spelerNaam(a[0]).localeCompare(spelerNaam(b[0])));
    if (rang.length) blokken.push(kaart({}, kaartKop('Blakerklassement', 'aantal gekregen, ook ingelost'),
      rang.slice(0, 10).map(([id, n], i) => h('div', { class: 'rij' + (id === st.profiel?.speler_id ? ' ik' : '') }, h('span', { class: 'nr', text: i === 0 ? '🍺' : i + 1 }), h('b', { class: 'groei', text: spelerNaam(id) }), h('span', { class: 'cijfer', text: `${n}×` })))));
    blokken.push(kaart({}, kaartKop('Alle blakers'), blakers.length ? blakers.map((b) => h('div', { class: 'rij' },
      h('span', {}, h('b', { text: spelerNaam(b.speler_id) }), h('span', { class: 'sub', text: `${new Date(b.datum).toLocaleDateString('nl-NL')} · ${b.reden}${b.toelichting ? ' · ' + b.toelichting : ''}${b.gegeven_door ? ' · gegeven door ' + b.gegeven_door : ''}` })),
      isCommissie() && b.speler_id !== st.profiel?.speler_id ? h('button', { class: 'etiket tik' + BLAKER_KLEUR[b.status], 'aria-label': `Status ${b.status}, tik om te wijzigen`, title: 'Tik om de status te wijzigen', text: b.status,
        onclick: async () => { try { const nieuw = BLAKER_VOLGENDE[b.status]; await vraag(sb.from('blakers').update({ status: nieuw }).eq('id', b.id)); melding(`Blaker ${nieuw}`); toon(); } catch (e) { melding(e.message); } } })
        : h('span', { class: 'etiket' + BLAKER_KLEUR[b.status], text: b.status }))) : h('p', { class: 'leeg', text: 'Nog geen blakers.' })),
      isCommissie() && blakers.length ? h('p', { class: 'klein', text: 'Tik op het label om te wisselen: open → ingelost → vervallen → open.' }) : null);
    if (isCommissie() && regels.length) {
      const speler = h('select', { id: 'bl-speler' }, st.spelers.filter((s) => s.actief).map((s) => h('option', { value: s.id, text: s.naam })));
      const regel = h('select', { id: 'bl-regel' }, regels.map((r) => h('option', { value: r.id, text: `${r.tekst} (${r.prijs})` })));
      const toel = h('input', { type: 'text', id: 'bl-toel', maxlength: 200 });
      blokken.push(kaart({}, kaartKop('Blaker geven'), h('label', { class: 'veld', for: 'bl-speler' }, 'Speler', speler), h('label', { class: 'veld', for: 'bl-regel' }, 'Regel uit de statuten', regel),
        h('label', { class: 'veld', for: 'bl-toel' }, 'Toelichting (optioneel)', toel),
        h('button', { class: 'knop', text: 'Blaker geven', onclick: async () => {
          const r = regels.find((x) => x.id === regel.value);
          const vrij = await vraag(sb.from('vrijstellingen').select('*').eq('regel_id', r.id).eq('speler_id', speler.value));
          if (vrij.length && !confirm(`${spelerNaam(speler.value)} heeft vrijstelling voor deze regel. Toch geven?`)) return;
          await vraag(sb.from('blakers').insert({ speler_id: speler.value, regel_id: r.id, reden: r.tekst, prijs: r.prijs, toelichting: toel.value || null }));
          melding('Blaker gegeven. Het team krijgt een melding.'); toon();
        } })));
    }
    return blokken;
  }

  // ---------- Beheer ----------
  // ---------- Beheer: clublogo's ----------
  // Een gekozen afbeelding wordt in de browser bijgesneden (lege randen weg), vierkant gemaakt en
  // als PNG van 128 px opgeslagen. Zo komt er nooit een groot of onveilig bestand in de opslag.
  async function maakLogo(bestand) {
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(bestand.type)) throw new Error('Kies een PNG-, JPG- of WebP-afbeelding');
    if (bestand.size > 10e6) throw new Error('Deze afbeelding is te groot (max. 10 MB)');
    const bron = await createImageBitmap(bestand);
    const schaal = Math.min(1, 512 / Math.max(bron.width, bron.height));
    const w = Math.max(1, Math.round(bron.width * schaal)), hg = Math.max(1, Math.round(bron.height * schaal));
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = hg;
    const tc = tmp.getContext('2d'); tc.drawImage(bron, 0, 0, w, hg);
    const px = tc.getImageData(0, 0, w, hg).data;
    let x0 = w, y0 = hg, x1 = -1, y1 = -1;
    for (let y = 0; y < hg; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw new Error('De afbeelding is helemaal doorzichtig');
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, Z = 128, f = Z / Math.max(bw, bh);
    const uit = document.createElement('canvas'); uit.width = Z; uit.height = Z;
    const uc = uit.getContext('2d'); uc.imageSmoothingQuality = 'high';
    uc.drawImage(tmp, x0, y0, bw, bh, (Z - bw * f) / 2, (Z - bh * f) / 2, bw * f, bh * f);
    return new Promise((ok, nee) => uit.toBlob((b) => (b ? ok(b) : nee(new Error('Omzetten mislukt'))), 'image/png'));
  }
  const logoSlug = (naam) => naam.toLowerCase().replace(/ [0-9]+$/, '').normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'club';
  async function paginaLogos() {
    if (!isBeheerder()) return paginaInloggen();
    const d = await laadOpenbaar();
    const namen = [...new Set([ONS, ...d.stand.map((s) => s.team), ...d.wedstrijden.map((w) => tegenstander(w)), ...(d.clubs || []).map((c) => c.naam)])]
      .filter(Boolean).sort((a, b) => (a === ONS ? -1 : b === ONS ? 1 : a.localeCompare(b)));
    const metEigen = new Set((d.clubs || []).filter((c) => c.logo_pad).map((c) => c.naam));
    const kies = (naam) => {
      const invoer = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr', 'aria-label': `Logo kiezen voor ${naam}` });
      invoer.addEventListener('change', async () => {
        const bestand = invoer.files?.[0]; if (!bestand) return;
        try {
          melding('Logo wordt opgeslagen…');
          const blob = await maakLogo(bestand);
          const pad = `${logoSlug(naam)}-${Date.now().toString(36)}.png`;
          const { error } = await sb.storage.from('logos').upload(pad, blob, { contentType: 'image/png', cacheControl: '604800', upsert: false });
          if (error) throw new Error(error.message);
          await vraag(sb.from('tegenstanders').upsert({ naam, logo_pad: pad }, { onConflict: 'naam' }));
          melding(`Logo van ${naam} opgeslagen`); toon();
        } catch (e) { melding(e.message); }
      });
      return h('label', { class: 'knop stil klein-knop' }, invoer, metEigen.has(naam) ? 'Wijzigen' : 'Kiezen');
    };
    const weg = (naam) => (metEigen.has(naam) ? icoonKnop(ICOON.prullen, `Logo van ${naam} weghalen`, async () => {
      if (!confirm(`Logo van ${naam} weghalen?`)) return;
      try { await vraag(sb.from('tegenstanders').update({ logo_pad: null }).eq('naam', naam)); delete LOGOS[naam]; melding('Logo weggehaald'); toon(); } catch (e) { melding(e.message); }
    }) : null);
    return [
      h('p', { class: 'klein', text: 'Kies per club een afbeelding (PNG, JPG of WebP). De site snijdt lege randen weg en maakt er een klein vierkant logo van. Zonder logo tonen we de beginletters.' }),
      kaart({}, kaartKop("Clublogo's", `${metEigen.size} van ${namen.length}`), namen.map((naam) => h('div', { class: 'rij' },
        embleem(naam, naam === ONS), h('span', { class: 'groei' }, h('b', { text: naam }), h('span', { class: 'sub', text: metEigen.has(naam) ? 'eigen logo' : naam === ONS ? 'standaard clublogo' : 'nog geen logo' })),
        kies(naam), weg(naam)))),
    ];
  }

  // ---------- Beheer: uitslagen en stand plakken (bijv. van HollandseVelden) ----------
  // Alles gebeurt in de browser: de tekst wordt gelezen, je ziet eerst wat er verandert, en pas na 'Toepassen' wordt er iets opgeslagen.
  const zonderLinks = (t) => t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  const naamSleutel = (n) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+1$/, '')
    .split(/[\s.]+/).filter((w) => w && !['vv', 'sv', 'sc', 'fc', 'rkvv', 'v', 'c'].includes(w)).join('').replace(/[^a-z0-9]/g, '');
  function leesUitslagen(tekst, startJaar) {
    const t = zonderLinks(tekst).split(/[\n\t]+/).map((x) => x.trim()).filter(Boolean);
    const uit = [];
    for (let i = 0; i < t.length; i++) {
      const dm = t[i].match(/^(\d{1,2})-(\d{1,2})(?:-(\d{2,4}))?$/);
      if (!dm) continue;
      const thuis = t[i + 1];
      let g1, g2, uitteam;
      if (/^\d+$/.test(t[i + 2] || '') && t[i + 3] === '-' && /^\d+$/.test(t[i + 4] || '')) { g1 = t[i + 2]; g2 = t[i + 4]; uitteam = t[i + 5]; }
      else { const m = (t[i + 2] || '').match(/^(\d+)\s*[-–]\s*(\d+)$/); if (m) { g1 = m[1]; g2 = m[2]; uitteam = t[i + 3]; } }
      if (!thuis || g1 === undefined || !uitteam) continue;
      const maand = Number(dm[2]);
      const jaar = dm[3] ? Number(dm[3].length === 2 ? '20' + dm[3] : dm[3]) : (maand >= 7 ? startJaar : startJaar + 1);
      uit.push({ datum: `${jaar}-${String(maand).padStart(2, '0')}-${dm[1].padStart(2, '0')}`, thuis, uit: uitteam, gt: Number(g1), gu: Number(g2) });
    }
    return uit;
  }
  function leesStand(tekst) {
    const regels = zonderLinks(tekst).split('\n').map((x) => x.trim());
    const rijen = [];
    const getal = /^[+-]?\d+$/;
    for (let i = 0; i < regels.length; i++) {
      const een = regels[i].match(/^(\d+)\s+(.+?)\s+(\d+)\s+(\d+)-(\d+)-(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([+-]?\d+)/);
      const los = regels[i].match(/^(\d+)\s+(\d+)-(\d+)-(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([+-]?\d+)/);
      let r = null;
      if (een) r = { team: een[2], gs: +een[3], gw: +een[4], gl: +een[5], vl: +een[6], pt: +een[7], dv: +een[8], dt: +een[9] };
      else if (los) {
        let j = i - 1;
        while (j >= 0 && (!regels[j] || getal.test(regels[j]))) j--;
        if (j >= 0) r = { team: regels[j], gs: +los[1], gw: +los[2], gl: +los[3], vl: +los[4], pt: +los[5], dv: +los[6], dt: +los[7] };
      }
      if (r && r.gs === r.gw + r.gl + r.vl && r.pt === 3 * r.gw + r.gl) rijen.push(r);
    }
    const poule = (tekst.match(/Ranglijst\s+([^\n]+)/) || tekst.match(/Stand\s+([^\n·]+?)\s*·/) || [])[1]?.trim();
    return { poule, rijen: rijen.map((r, i) => ({ ...r, positie: i + 1 })) };
  }
  async function paginaPlakken() {
    if (!isBeheerder()) return paginaInloggen();
    const d = await laadOpenbaar();
    const seizoen = (d.seizoenen || []).find((s) => s.actief);
    const startJaar = Number(String(seizoen?.start || new Date().getFullYear()).slice(0, 4));
    const bekend = new Map();
    for (const n of [ONS, ...d.stand.map((s) => s.team), ...d.wedstrijden.flatMap((w) => [w.thuisteam, w.uitteam]), ...(d.clubs || []).map((c) => c.naam)]) if (n) bekend.set(naamSleutel(n), n);
    const naar = (n) => bekend.get(naamSleutel(n)) || `${n.replace(/\s+1$/, '')} 1`;
    const compPoule = d.stand.find((s) => !/^Beker/.test(s.poule))?.poule;
    const vak = h('textarea', { id: 'plak', rows: 8, placeholder: 'Plak hier de tekst van de pagina met gespeelde wedstrijden of de stand' });
    const resultaat = h('div', {});
    const lees = () => {
      const ws = leesUitslagen(vak.value, startJaar).map((x) => ({ ...x, thuis: naar(x.thuis), uit: naar(x.uit) })).filter((x) => x.thuis === ONS || x.uit === ONS);
      const stand = leesStand(vak.value);
      const plan = { nieuw: [], wijzig: [], gelijk: 0, stand: [] };
      for (const x of ws) {
        const w = d.wedstrijden.find((y) => lokaal(y.aftrap) === x.datum && y.thuisteam === x.thuis && y.uitteam === x.uit)
          || d.wedstrijden.find((y) => lokaal(y.aftrap) === x.datum && tegenstander(y) === (x.thuis === ONS ? x.uit : x.thuis));
        if (!w) plan.nieuw.push(x);
        else if (w.goals_thuis === x.gt && w.goals_uit === x.gu && w.status === 'gespeeld') plan.gelijk++;
        else plan.wijzig.push({ ...x, w });
      }
      const poule = compPoule || stand.poule;
      for (const r of stand.rijen) {
        const team = naar(r.team);
        const oud = d.stand.find((s) => s.poule === poule && s.team === team);
        if (!oud || ['positie', 'gs', 'gw', 'gl', 'vl', 'dv', 'dt', 'pt'].some((k) => oud[k] !== r[k])) plan.stand.push({ ...r, team, poule, oud });
      }
      const niets = !plan.nieuw.length && !plan.wijzig.length && !plan.stand.length;
      resultaat.replaceChildren(kaart({ class: 'accent' }, kaartKop('Gevonden'),
        h('p', { class: 'klein', text: `${ws.length} wedstrijd(en) van ${ONS} · ${stand.rijen.length} regel(s) van de stand${plan.gelijk ? ` · ${plan.gelijk} uitslag(en) stonden er al goed in` : ''}` }),
        plan.nieuw.map((x) => h('div', { class: 'rij' }, h('span', { class: 'groei', text: `${x.datum.split('-').reverse().join('-')} · ${x.thuis} – ${x.uit}` }), h('span', { class: 'etiket groen', text: `nieuw ${x.gt}–${x.gu}` }))),
        plan.wijzig.map((x) => h('div', { class: 'rij' }, h('span', { class: 'groei', text: `${x.datum.split('-').reverse().join('-')} · ${x.thuis} – ${x.uit}` }), h('span', { class: 'etiket', text: `${x.w.goals_thuis ?? '?'}–${x.w.goals_uit ?? '?'} → ${x.gt}–${x.gu}` }))),
        plan.stand.length ? h('p', { class: 'klein', text: `Stand ${poule || ''}: ${plan.stand.length} team(s) bijwerken (${plan.stand.map((r) => r.team).join(', ')})` }) : null,
        niets ? h('p', { class: 'goed', text: ws.length || stand.rijen.length ? 'Alles staat al goed. Er hoeft niets te veranderen.' : 'Ik kon in deze tekst geen uitslagen of stand herkennen.' }) : null,
        !niets ? h('button', { class: 'knop', text: 'Toepassen', onclick: async (e) => {
          e.target.disabled = true;
          try {
            for (const x of plan.nieuw) {
              await vraag(sb.from('wedstrijden').insert({ seizoen: seizoen.id, soort: 'competitie', aftrap: new Date(`${x.datum}T12:00:00`).toISOString(), tijd_bekend: false,
                thuisteam: x.thuis, uitteam: x.uit, ruinen_thuis: x.thuis === ONS, tegenstander: x.thuis === ONS ? x.uit : x.thuis, goals_thuis: x.gt, goals_uit: x.gu, status: 'gespeeld', bron: 'handmatig' }));
            }
            for (const x of plan.wijzig) await vraag(sb.from('wedstrijden').update({ goals_thuis: x.gt, goals_uit: x.gu, status: 'gespeeld' }).eq('id', x.w.id));
            if (plan.stand.length) {
              if (!poule) throw new Error('Onbekende poule');
              await vraag(sb.from('stand').upsert(plan.stand.map((r) => ({ seizoen: seizoen.id, poule, positie: r.positie, team: r.team, gs: r.gs, gw: r.gw, gl: r.gl, vl: r.vl, dv: r.dv, dt: r.dt, pt: r.pt, bijgewerkt_op: new Date().toISOString() })), { onConflict: 'seizoen,poule,team' }));
            }
            melding('Bijgewerkt'); vak.value = ''; toon();
          } catch (err) { melding('Opslaan lukte niet: ' + err.message); e.target.disabled = false; }
        } }) : null));
    };
    return [
      h('p', { class: 'klein', text: 'Handig als de clubsite niet bereikbaar is. Ga naar de pagina met gespeelde wedstrijden of de stand (bijvoorbeeld op HollandseVelden), selecteer alles, kopieer en plak het hieronder. Je ziet eerst wat er verandert.' }),
      kaart({}, h('label', { class: 'veld', for: 'plak' }, 'Geplakte tekst', vak), h('button', { class: 'knop rand', text: 'Lees de tekst', onclick: lees })),
      resultaat,
    ];
  }

  // ---------- Beheer: logboek ----------
  const LOG_ACTIE = { INSERT: 'toegevoegd', UPDATE: 'gewijzigd', DELETE: 'verwijderd' };
  const LOG_TABEL = { wedstrijden: 'Wedstrijd', spelers: 'Speler', profielen: 'Account', instellingen: 'Instelling', statuten: 'Regel', blakers: 'Blaker', vrijstellingen: 'Vrijstelling', uitnodigingen: 'Uitnodiging', opvallend: 'Opvallend', trainingen: 'Training', trainingsschema: 'Trainingsschema' };
  function logOnderwerp(x) {
    const r = x.nieuw || x.oud || {};
    switch (x.tabel) {
      case 'wedstrijden': return `${r.thuisteam} – ${r.uitteam}${r.goals_thuis != null ? ` (${r.goals_thuis}-${r.goals_uit})` : ''}`;
      case 'spelers': return r.naam;
      case 'profielen': case 'uitnodigingen': return r.email;
      case 'instellingen': return r.sleutel;
      case 'statuten': return r.tekst;
      case 'blakers': return `${spelerNaam(r.speler_id)}: ${r.reden}${x.actie === 'UPDATE' ? ` → ${r.status}` : ''}`;
      case 'trainingen': return `${r.begin ? dagDatum(r.begin) : ''}${r.status === 'afgelast' ? ' (afgelast)' : ''}`;
      case 'trainingsschema': return `${WEEKDAGEN[(r.weekdag || 1) - 1]} ${String(r.begintijd || '').slice(0, 5)}`;
      case 'opvallend': return r.onderwerp;
      default: return '';
    }
  }
  async function paginaLogboek() {
    if (!isBeheerder()) return paginaInloggen();
    const [log, profielen] = await Promise.all([vraag(sb.from('wijzigingen').select('*').order('op', { ascending: false }).limit(150)), vraag(sb.from('profielen').select('id,email,speler_id'))]);
    const wie = (id) => { if (!id) return 'automatisch'; const p = profielen.find((x) => x.id === id); return p ? (p.speler_id ? spelerNaam(p.speler_id) : p.email) : 'onbekend'; };
    const velden = (x) => x.actie === 'UPDATE' && x.oud && x.nieuw ? Object.keys(x.nieuw).filter((k) => !['bijgewerkt_op', 'handmatige_velden'].includes(k) && JSON.stringify(x.oud[k]) !== JSON.stringify(x.nieuw[k])) : [];
    const handmatig = log.filter((x) => x.door);
    return [
      h('p', { class: 'klein', text: 'Wat beheerders de laatste tijd hebben gewijzigd. Automatische updates van de clubsite staan er niet tussen.' }),
      kaart({}, kaartKop('Logboek', `${handmatig.length} wijzigingen`), handmatig.length ? handmatig.map((x) => h('div', { class: 'rij' },
        h('span', { class: 'groei' }, h('b', { text: `${LOG_TABEL[x.tabel] || x.tabel} ${LOG_ACTIE[x.actie]}` }),
          h('span', { class: 'sub', text: [logOnderwerp(x), velden(x).length ? `(${velden(x).join(', ')})` : null].filter(Boolean).join(' ') })),
        h('span', { class: 'klein rechts-tekst', text: `${wie(x.door)}\n${kortDatum(x.op)} ${tijd(x.op)}` }))) : h('p', { class: 'leeg', text: 'Nog geen wijzigingen.' })),
    ];
  }

  function blokNieuweWedstrijd() {
    const datum = h('input', { type: 'date', id: 'nw-datum', required: true });
    const tijdVeld = h('input', { type: 'time', id: 'nw-tijd', value: '14:00' });
    const tegen = h('input', { type: 'text', id: 'nw-tegen', required: true, maxlength: 60 });
    const thuis = h('select', { id: 'nw-thuis' }, h('option', { value: '1', text: 'Thuis' }), h('option', { value: '0', text: 'Uit' }));
    const soort = h('select', { id: 'nw-soort' }, ['oefen', 'overig', 'beker', 'competitie'].map((s) => h('option', { value: s, text: s })));
    return kaart({}, kaartKop('Wedstrijd toevoegen', 'oefenwedstrijd of toernooi'),
      h('div', { class: 'raster2' }, h('label', { class: 'veld', for: 'nw-datum' }, 'Datum', datum), h('label', { class: 'veld', for: 'nw-tijd' }, 'Aftrap', tijdVeld),
        h('label', { class: 'veld', for: 'nw-tegen' }, 'Tegenstander', tegen), h('label', { class: 'veld', for: 'nw-thuis' }, 'Thuis of uit', thuis)),
      h('label', { class: 'veld', for: 'nw-soort' }, 'Soort', soort),
      h('button', { class: 'knop rand', text: 'Toevoegen', onclick: async () => {
        if (!datum.value || !tegen.value.trim()) { melding('Vul datum en tegenstander in'); return; }
        const wij = thuis.value === '1';
        const dubbel = await vraag(sb.from('wedstrijden').select('thuisteam,uitteam,aftrap').gte('aftrap', new Date(`${datum.value}T00:00:00`).toISOString()).lt('aftrap', new Date(`${datum.value}T23:59:59`).toISOString())).catch(() => []);
        if (dubbel.length && !confirm(`Op deze dag staat al ${dubbel[0].thuisteam} – ${dubbel[0].uitteam}. Toch nog een wedstrijd toevoegen?`)) return;
        const { data: seizoen } = await sb.from('seizoenen').select('id').eq('actief', true).single();
        const aftrap = new Date(`${datum.value}T${tijdVeld.value || '12:00'}:00`);
        await vraag(sb.from('wedstrijden').insert({ seizoen: seizoen.id, soort: soort.value, aftrap: aftrap.toISOString(), tijd_bekend: !!tijdVeld.value,
          thuisteam: wij ? ONS : tegen.value.trim(), uitteam: wij ? tegen.value.trim() : ONS, ruinen_thuis: wij, tegenstander: tegen.value.trim(), bron: 'handmatig' }));
        melding('Wedstrijd toegevoegd'); toon();
      } }));
  }

  async function paginaWedstrijdBeheer(id) {
    if (!isStaf()) return paginaInloggen();
    const [w, opst, goals, kaarten, rollen, afm, tellingen] = await Promise.all([
      vraag(sb.from('wedstrijden').select('*').eq('id', id).single()),
      vraag(sb.from('opstellingen').select('*').eq('wedstrijd_id', id)),
      vraag(sb.from('doelpunten').select('*').eq('wedstrijd_id', id).order('volgorde')),
      vraag(sb.from('kaarten').select('*').eq('wedstrijd_id', id)),
      vraag(sb.from('wedstrijdrollen').select('*').eq('wedstrijd_id', id)),
      vraag(sb.from('afmeldingen').select('*').eq('wedstrijd_id', id)),
      vraag(sb.rpc('rol_tellingen')),
    ]);
    const spelers = st.spelers.filter((s) => s.actief || opst.some((o) => o.speler_id === s.id));
    const ons = w.ruinen_thuis ? 'goals_thuis' : 'goals_uit';
    const handmatig = w.bron === 'handmatig';
    // Werkkopie
    const m = {
      opstelling: new Map(opst.map((o) => [o.speler_id, o.keeper])),
      doelpunten: goals.map((g) => ({ scorer_id: g.eigen_goal_tegenstander ? 'eigen' : g.scorer_id, assist_id: g.assist_id || '' })),
      kaarten: kaarten.map((k) => ({ speler_id: k.speler_id, kleur: k.kleur })),
      rollen: rollen.map((r) => ({ speler_id: r.speler_id, rol: r.rol })),
      goals_thuis: w.goals_thuis, goals_uit: w.goals_uit,
    };
    if (!opst.length && afm.length) afm.filter((a) => a.antwoord === 'ja').forEach((a) => m.opstelling.set(a.speler_id, false));
    const wrap = h('div', { style: null });

    function teken() {
      const doel = Number(m[ons] ?? 0);
      const ingevuld = m.doelpunten.filter((d) => d.scorer_id).length;
      const keuzes = (gekozen, metEigen, leegTekst) => h('select', {}, h('option', { value: '', text: leegTekst }), metEigen ? h('option', { value: 'eigen', text: 'Eigen goal tegenstander', selected: gekozen === 'eigen' }) : null,
        spelers.map((s) => h('option', { value: s.id, text: s.naam + (s.gast ? ' (gast)' : ''), selected: s.id === gekozen })));
      const blokRol = (rol, titel, filter) => {
        const gekozen = new Set(m.rollen.filter((r) => r.rol === rol).map((r) => r.speler_id));
        const kandidaten = spelers.filter(filter || (() => true));
        if (!kandidaten.length) return kaart({}, kaartKop(titel), h('p', { class: 'leeg', text: 'Nog niemand aangevinkt bij Spelerslijst → kan rijden.' }));
        return kaart({}, kaartKop(titel), h('div', { class: 'knoppen' }, kandidaten.map((s) => h('button', { class: 'chip', 'aria-pressed': String(gekozen.has(s.id)), text: s.naam,
          onclick: () => { if (gekozen.has(s.id)) m.rollen = m.rollen.filter((r) => !(r.rol === rol && r.speler_id === s.id)); else m.rollen.push({ rol, speler_id: s.id }); teken(); } }))),
        rol !== 'vlagger' ? h('button', { class: 'knop stil', text: 'Automatisch indelen', onclick: () => autoIndelen(rol, filter) }) : null);
      };
      wrap.replaceChildren(...[
        kaart({},
          h('p', { class: 'klein', text: `${dagDatum(w.aftrap)}${w.tijd_bekend ? ' · ' + tijd(w.aftrap) : ''} · ${w.ruinen_thuis ? 'thuis' : 'uit'} · ${w.soort}` }),
          h('div', { class: 'uitslagregel' }, h('span', { text: w.thuisteam }),
            handmatig || w.status !== 'gespeeld'
              ? h('span', { style: null }, getalVeld('goals_thuis'), ' – ', getalVeld('goals_uit'))
              : h('span', { class: 'score', text: `${w.goals_thuis} – ${w.goals_uit}` }),
            h('span', { text: w.uitteam })),
          !handmatig ? h('p', { class: 'klein', text: 'Wedstrijd en uitslag komen automatisch van vvruinen.nl.' }) : null),
        kaart({}, kaartKop('Wie speelde mee', 'K = keeper'), h('div', { class: 'knoppen' }, spelers.map((s) => {
          const aan = m.opstelling.has(s.id);
          return h('span', { class: 'knoppen', style: null },
            h('button', { class: 'chip', 'aria-pressed': String(aan), text: s.naam + (s.gast ? ' (gast)' : ''), onclick: () => { aan ? m.opstelling.delete(s.id) : m.opstelling.set(s.id, false); teken(); } }),
            aan ? h('button', { class: 'chip keeper', 'aria-pressed': String(m.opstelling.get(s.id)), 'aria-label': `${s.naam} was keeper`, text: 'K', onclick: () => { m.opstelling.set(s.id, !m.opstelling.get(s.id)); teken(); } }) : null);
        }))),
        kaart({}, kaartKop(`Doelpunten ${ONS}`, `${ingevuld} van ${doel} ingevuld`),
          ingevuld !== doel ? h('p', { class: 'waarschuwing', text: `De uitslag zegt ${doel} doelpunt(en) voor ${ONS}.` }) : h('p', { class: 'goed', text: 'Klopt met de uitslag.' }),
          m.doelpunten.map((d, i) => {
            const sc = keuzes(d.scorer_id, true, 'Kies speler'); sc.addEventListener('change', () => { d.scorer_id = sc.value; teken(); });
            const as = keuzes(d.assist_id, false, 'Geen assist'); as.addEventListener('change', () => { d.assist_id = as.value; });
            return h('div', { class: 'goalrij' }, h('span', { class: 'nrtekst', text: i + 1 }), h('label', { class: 'veld' }, 'Doelpunt', sc), h('label', { class: 'veld' }, 'Assist', as),
              h('button', { class: 'knop gevaar', 'aria-label': `Doelpunt ${i + 1} verwijderen`, text: '×', onclick: () => { m.doelpunten.splice(i, 1); teken(); } }));
          }),
          h('button', { class: 'knop stil', text: '+ Doelpunt', onclick: () => { m.doelpunten.push({ scorer_id: '', assist_id: '' }); teken(); } })),
        kaart({}, kaartKop('Kaarten'), m.kaarten.map((k, i) => {
          const sp = keuzes(k.speler_id, false, 'Kies speler'); sp.addEventListener('change', () => { k.speler_id = sp.value; });
          const kl = h('select', { 'aria-label': 'Kleur' }, ['geel', 'geel-rood', 'rood'].map((c) => h('option', { value: c, text: c, selected: c === k.kleur }))); kl.addEventListener('change', () => { k.kleur = kl.value; });
          return h('div', { class: 'goalrij' }, h('span'), sp, kl, h('button', { class: 'knop gevaar', 'aria-label': 'Kaart verwijderen', text: '×', onclick: () => { m.kaarten.splice(i, 1); teken(); } }));
        }), h('button', { class: 'knop stil', text: '+ Kaart', onclick: () => { m.kaarten.push({ speler_id: '', kleur: 'geel' }); teken(); } })),
        blokRol('vlagger', 'Vlagger(s)'),
        st.onderdelen.koeljoppe ? blokRol(taakVan(w), `${TAAK[taakVan(w)]} (${Number(st.instellingen.kratje_per_wedstrijd ?? 2)} personen)`) : null,
        st.onderdelen.rijschema && !w.ruinen_thuis ? blokRol('rijder', 'Rijders', (s) => s.kan_rijden) : null,
        st.onderdelen.kantine && w.ruinen_thuis ? blokRol('kantine', 'Kantinedienst') : null,
        kaart({}, kaartKop('Verzameltijd', 'leeg = standaard'), h('input', { type: 'time', 'aria-label': 'Verzameltijd', value: w.verzameltijd ? tijd(w.verzameltijd) : '', onchange: (e) => { m.verzameltijd = e.target.value; } }),
          h('p', { class: 'klein', text: w.tijd_bekend ? `Standaard: ${tijd(verzameltijd({ ...w, verzameltijd: null }))}` : 'Aftrap nog niet bekend' })),
        h('button', { class: 'knop vastknop', text: 'Opslaan', onclick: opslaan }),
        handmatig && isBeheerder() ? h('button', { class: 'knop gevaar', text: 'Wedstrijd verwijderen', onclick: async () => {
          if (!confirm('Deze wedstrijd en alles wat erbij is ingevoerd verwijderen? Dit kan niet ongedaan worden.')) return;
          await vraag(sb.from('wedstrijden').delete().eq('id', id)); location.hash = '#/beheer/wedstrijden';
        } }) : null,
      ].filter(Boolean));
    }
    function getalVeld(k) {
      return h('input', { type: 'number', min: 0, max: 30, value: m[k] ?? '', 'aria-label': k === 'goals_thuis' ? 'Doelpunten thuis' : 'Doelpunten uit', style: null, class: 'score-invoer',
        onchange: (e) => { m[k] = e.target.value === '' ? null : Number(e.target.value); teken(); } });
    }
    function autoIndelen(rol, filter) {
      const n = rol === 'rijder' ? Number(st.instellingen.autos_per_uitwedstrijd ?? 4) : rol === 'koeljoppe' || rol === 'hapjes' ? Number(st.instellingen.kratje_per_wedstrijd ?? 2) : 1;
      const afgemeld = new Set(afm.filter((a) => a.antwoord === 'nee').map((a) => a.speler_id));
      const telling = (sid) => Number(tellingen.find((t) => t.speler_id === sid && t.rol === rol)?.aantal ?? 0);
      const kandidaten = st.spelers.filter((s) => s.actief && !s.gast && !afgemeld.has(s.id)).filter(filter || (() => true))
        .sort((a, b) => telling(a.id) - telling(b.id) || a.naam.localeCompare(b.naam)).slice(0, n);
      m.rollen = m.rollen.filter((r) => r.rol !== rol).concat(kandidaten.map((s) => ({ rol, speler_id: s.id })));
      teken();
    }
    async function opslaan() {
      const doel = Number(m[ons] ?? 0);
      const p = {
        opstelling: [...m.opstelling].map(([speler_id, keeper]) => ({ speler_id, keeper })),
        doelpunten: m.doelpunten.filter((d) => d.scorer_id).map((d) => ({ scorer_id: d.scorer_id === 'eigen' ? '' : d.scorer_id, assist_id: d.assist_id, eigen_goal: d.scorer_id === 'eigen' })),
        kaarten: m.kaarten.filter((k) => k.speler_id),
        rollen: m.rollen,
      };
      if (m.verzameltijd !== undefined) {
        p.verzameltijd = m.verzameltijd ? new Date(`${new Date(w.aftrap).toLocaleDateString('sv-SE', { timeZone: TZ })}T${m.verzameltijd}:00`).toISOString() : '';
      } else p.verzameltijd = w.verzameltijd || '';
      if (handmatig || w.status !== 'gespeeld') {
        if (m.goals_thuis != null && m.goals_uit != null) Object.assign(p, { goals_thuis: m.goals_thuis, goals_uit: m.goals_uit, status: 'gespeeld' });
      }
      if (p.doelpunten.length !== doel && !confirm(`Er staan ${p.doelpunten.length} doelpunten ingevuld, de uitslag zegt ${doel}. Toch opslaan?`)) return;
      if (p.doelpunten.some((d) => d.assist_id && d.assist_id === d.scorer_id)) { melding('Scorer en assist kunnen niet dezelfde speler zijn'); return; }
      try { await vraag(sb.rpc('bewaar_wedstrijd', { p_id: id, p })); melding('Opgeslagen'); location.hash = '#/beheer/wedstrijden'; }
      catch (e) { melding(`Opslaan lukte niet: ${e.message}`); }
    }
    teken();
    return [wrap];
  }

  async function paginaSpelers() {
    if (!isBeheerder()) return paginaInloggen();
    const spelers = await vraag(sb.from('spelers').select('*').order('actief', { ascending: false }).order('naam'));
    const naam = h('input', { type: 'text', id: 'sp-naam', maxlength: 60 });
    const schakel = (s, veld, label) => h('button', { class: 'schakel', role: 'switch', 'aria-checked': String(!!s[veld]), 'aria-label': `${s.naam}: ${label}`,
      onclick: async () => { await vraag(sb.from('spelers').update({ [veld]: !s[veld] }).eq('id', s.id)); await laadGebruiker(); toon(); } }, h('span'));
    return [
      kaart({}, kaartKop('Speler toevoegen'), h('label', { class: 'veld', for: 'sp-naam' }, 'Naam', naam),
        h('button', { class: 'knop rand', text: 'Toevoegen', onclick: async () => {
          if (naam.value.trim().length < 2) return;
          const gelijk = spelers.find((x) => lijktOp(x.naam, naam.value));
          if (gelijk && !confirm(`Er is al een speler '${gelijk.naam}'${gelijk.actief ? '' : ' (niet actief)'}. Toch een nieuwe toevoegen?`)) return;
          await vraag(sb.from('spelers').insert({ naam: naam.value.trim() })); await laadGebruiker(); toon();
        } })),
      kaart({}, kaartKop('Spelers', 'actief · gast · kan rijden'), h('p', { class: 'klein', text: 'Nieuwe spelers van de wedstrijdpagina\'s op vvruinen.nl komen er vanzelf bij.' }),
        spelers.map((s) => {
          const rij = h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: s.naam }), h('span', { class: 'sub', text: [s.functie, s.aangemaakt_door === 'ophaaltaak' ? 'automatisch' : null, s.verjaardag_dag ? '🎂 ' + verjaardagTekst(s) : null].filter(Boolean).join(' · ') })),
            h('span', { class: 'knoppen' }, schakel(s, 'actief', 'actief'), schakel(s, 'gast', 'gast'), schakel(s, 'kan_rijden', 'kan rijden')),
            icoonKnop(ICOON.potlood, `${s.naam} bewerken`, () => { open.speler = open.speler === s.id ? null : s.id; toon(); }));
          if (open.speler !== s.id) return rij;
          const naamVeld = h('input', { type: 'text', value: s.naam, maxlength: 60, 'aria-label': 'Naam' });
          const [kiezer, waarde] = verjaardagKiezer(s, 'vj-' + s.id);
          return h('div', { class: 'kaart bewerk', style: null }, rij,
            h('label', { class: 'veld' }, 'Naam', naamVeld),
            h('span', { class: 'veld' }, 'Verjaardag (alleen dag en maand)'), kiezer,
            h('div', { class: 'knoppen' },
              h('button', { class: 'knop', text: 'Opslaan', onclick: async () => {
                try {
                  const v = waarde();
                  if (naamVeld.value.trim().length < 2) throw new Error('Vul een naam in');
                  await vraag(sb.from('spelers').update({ naam: naamVeld.value.trim(), verjaardag_dag: v.dag, verjaardag_maand: v.maand }).eq('id', s.id));
                  open.speler = null; await laadGebruiker(); melding('Opgeslagen'); toon();
                } catch (e) { melding(e.message); }
              } }),
              h('button', { class: 'knop stil', text: 'Annuleren', onclick: () => { open.speler = null; toon(); } })));
        })),
    ];
  }

  async function paginaToegang() {
    if (!isBeheerder()) return paginaInloggen();
    const [aanvragen, profielen] = await Promise.all([
      vraag(sb.from('toegangsaanvragen').select('*').eq('status', 'open').order('aangevraagd_op')),
      vraag(sb.from('profielen').select('*').order('email')),
    ]);
    const beheer = async (body) => {
      const { data, error } = await sb.functions.invoke('beheer', { body });
      if (error) { let t = error.message; try { t = (await error.context.json()).fout || t; } catch { /* */ } melding(t); return false; }
      melding(data.ok); return true;
    };
    const ikEigenaar = !!st.profiel?.eigenaar;
    const email = h('input', { type: 'email', id: 'ui-mail' });
    const rol = h('select', { id: 'ui-rol' }, h('option', { value: 'teamlid', text: 'Teamlid' }), h('option', { value: 'trainer', text: 'Trainer / aanvoerder' }), h('option', { value: 'beheerder', text: 'Beheerder' }));
    return [
      kaart({}, kaartKop('Toegangsaanvragen'), aanvragen.length ? aanvragen.map((a) => h('div', { class: 'rij' },
        h('span', {}, h('b', { text: a.naam }), h('span', { class: 'sub', text: `${a.email} · ${kortDatum(a.aangevraagd_op)}` })),
        h('span', { class: 'knoppen' }, h('button', { class: 'knop stil', text: 'Goedkeuren', onclick: async () => { if (await beheer({ actie: 'goedkeuren', id: a.id })) toon(); } }),
          h('button', { class: 'knop gevaar', text: 'Afwijzen', onclick: async () => { if (confirm(`Aanvraag van ${a.naam} afwijzen?`) && await beheer({ actie: 'afwijzen', id: a.id })) toon(); } })))) : h('p', { class: 'leeg', text: 'Geen open aanvragen.' })),
      kaart({}, kaartKop('Iemand uitnodigen'), h('label', { class: 'veld', for: 'ui-mail' }, 'E-mailadres', email), h('label', { class: 'veld', for: 'ui-rol' }, 'Rol', rol), h('p', { class: 'klein', text: 'Trainer / aanvoerder mag trainingen, uitslagen, opstellingen, mededelingen en het kratje bijwerken, maar geen toegang of instellingen.' }),
        h('button', { class: 'knop rand', text: 'Uitnodigen', onclick: async () => { if (await beheer({ actie: 'uitnodigen', email: email.value, rol: rol.value })) toon(); } })),
      kaart({}, kaartKop('Accounts'), !ikEigenaar ? h('p', { class: 'klein', text: 'Accounts met het label Eigenaar kunnen alleen door een eigenaar worden aangepast.' }) : null, profielen.map((p) => {
        const beschermd = p.eigenaar && !ikEigenaar;
        const koppel = h('select', { 'aria-label': `Speler voor ${p.email}` }, h('option', { value: '', text: 'Geen speler' }), st.spelers.map((s) => h('option', { value: s.id, text: s.naam, selected: s.id === p.speler_id })));
        koppel.addEventListener('change', async () => { await vraag(sb.from('profielen').update({ speler_id: koppel.value || null }).eq('id', p.id)); melding('Gekoppeld'); toon(); });
        const rolKeuze = h('select', { 'aria-label': `Rol van ${p.email}`, disabled: beschermd || null }, ['teamlid', 'trainer', 'beheerder'].map((r) => h('option', { value: r, text: ROLNAAM[r], selected: r === p.rol })));
        rolKeuze.addEventListener('change', async () => { try { await vraag(sb.from('profielen').update({ rol: rolKeuze.value }).eq('id', p.id)); melding('Rol gewijzigd'); } catch (e) { melding(e.message); } toon(); });
        const actief = p.status === 'actief';
        const kop = h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: p.email }),
            h('span', { class: 'sub', text: [ROLNAAM[p.rol] || p.rol, p.blakercommissie ? 'commissieleider' : null, p.speler_id ? spelerNaam(p.speler_id) : null].filter(Boolean).join(' · ') })),
          p.eigenaar ? h('span', { class: 'etiket goud', text: 'Eigenaar' }) : null,
          !actief ? h('span', { class: 'etiket rood', text: 'geen toegang' }) : null,
          icoonKnop(ICOON.potlood, `Account ${p.email} bewerken`, () => { open.account = open.account === p.id ? null : p.id; toon(); }));
        if (open.account !== p.id) return kop;
        return h('div', { class: 'kaart bewerk', style: null }, kop,
          h('div', { class: 'raster2' }, h('label', { class: 'veld' }, 'Speler', koppel), h('label', { class: 'veld' }, 'Rol', rolKeuze)),
          h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: 'Commissieleider (blakers)' }), h('span', { class: 'sub', text: 'beheert de regels, geeft blakers en keurt indieningen goed' })),
            h('button', { class: 'schakel', role: 'switch', 'aria-checked': String(!!p.blakercommissie), 'aria-label': `Blakercommissie voor ${p.email}`, onclick: async () => {
              try { await vraag(sb.from('profielen').update({ blakercommissie: !p.blakercommissie }).eq('id', p.id)); melding(p.blakercommissie ? 'Geen commissieleider meer' : 'Is nu commissieleider'); toon(); } catch (e) { melding(e.message); }
            } }, h('span'))),
          h('div', { class: 'knoppen' },
            actief && p.id !== st.profiel.id && !beschermd ? h('button', { class: 'knop gevaar', text: 'Toegang intrekken', onclick: async () => {
              if (await beheer({ actie: 'intrekken', id: p.id })) { melding(`Toegang van ${p.email} ingetrokken`, async () => { if (!await beheer({ actie: 'uitnodigen', email: p.email, rol: p.rol })) throw new Error('Terugzetten lukte niet'); }); toon(); } } }) : null,
            !actief ? h('button', { class: 'knop rand', text: 'Toegang herstellen', onclick: async () => {
              if (await beheer({ actie: 'uitnodigen', email: p.email, rol: p.rol })) toon(); } }) : null,
            ikEigenaar && actief && p.rol === 'beheerder' && p.id !== st.profiel.id ? h('button', { class: 'knop stil', text: p.eigenaar ? 'Geen eigenaar meer' : 'Maak eigenaar', onclick: async () => {
              if (!confirm(p.eigenaar ? `${p.email} is dan geen eigenaar meer.` : `${p.email} eigenaar maken? Een eigenaar kan niet door gewone beheerders worden aangepast.`)) return;
              try { await vraag(sb.from('profielen').update({ eigenaar: !p.eigenaar }).eq('id', p.id)); melding('Opgeslagen'); toon(); } catch (e) { melding(e.message); } } }) : null,
            h('button', { class: 'knop stil', text: 'Sluiten', onclick: () => { open.account = null; toon(); } })));
      })),
    ];
  }

  async function paginaOpvallend() {
    if (!isBeheerder()) return paginaInloggen();
    const items = await vraag(sb.from('opvallend').select('*').order('volgorde'));
    const soort = h('select', { id: 'op-soort' }, h('option', { value: 'staf', text: 'Staf' }), h('option', { value: 'opmerking', text: 'Losse opmerking' }));
    const onderwerp = h('input', { type: 'text', id: 'op-onderwerp', maxlength: 80 });
    const tekst = h('input', { type: 'text', id: 'op-tekst', maxlength: 200 });
    return [
      h('p', { class: 'klein', text: 'Vlaggers en de nul worden automatisch geteld uit de ingevoerde wedstrijden.' }),
      kaart({}, kaartKop('Opvallend'), items.length ? items.map((o) => h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: o.onderwerp }), h('span', { class: 'sub', text: `${o.soort} · ${o.tekst}` })),
        icoonKnop(ICOON.prullen, 'Verwijderen', async () => { try { await vraag(sb.from('opvallend').delete().eq('id', o.id)); const { id: _x, ...rest } = o; melding(`'${o.onderwerp}' verwijderd`, () => vraag(sb.from('opvallend').insert(rest))); toon(); } catch (e) { melding(e.message); } }))) : h('p', { class: 'leeg', text: 'Nog niets.' })),
      kaart({}, kaartKop('Toevoegen'), h('label', { class: 'veld', for: 'op-soort' }, 'Soort', soort), h('label', { class: 'veld', for: 'op-onderwerp' }, 'Naam of onderwerp', onderwerp),
        h('label', { class: 'veld', for: 'op-tekst' }, 'Wat er opviel', tekst),
        h('button', { class: 'knop rand', text: 'Toevoegen', onclick: async () => {
          if (!onderwerp.value.trim() || !tekst.value.trim()) return;
          const { data: seizoen } = await sb.from('seizoenen').select('id').eq('actief', true).single();
          await vraag(sb.from('opvallend').insert({ seizoen: seizoen.id, soort: soort.value, onderwerp: onderwerp.value.trim(), tekst: tekst.value.trim(), volgorde: items.length + 1 })); toon();
        } })),
    ];
  }

  async function backup() {
    const tabellen = ['seizoenen', 'wedstrijden', 'stand', 'spelers', 'opstellingen', 'doelpunten', 'kaarten', 'wedstrijdrollen', 'kratje', 'taakrooster', 'opvallend', 'afmeldingen', 'statuten', 'vrijstellingen', 'blakers', 'instellingen', 'profielen', 'uitnodigingen', 'toegangsaanvragen'];
    const uit = { gemaakt_op: new Date().toISOString() };
    for (const t of tabellen) uit[t] = await vraag(sb.from(t).select('*'));
    const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(uit, null, 1)], { type: 'application/json' })), download: `ruinen1-backup-${uit.gemaakt_op.slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
  }

  // ---------- Startkaart voor nieuwe teamleden ----------
  const lees = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const bewaar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };
  function blokStartkaart() {
    if (lees('r1-start-weg')) return null;
    const stappen = [
      ['Zet de app op je beginscherm', alsApp(), '#/app'],
      ['Zet meldingen aan', 'Notification' in window && Notification.permission === 'granted' && !!lees('r1-push'), '#/instellingen'],
      ['Zet wedstrijden en trainingen in je agenda', !!lees('r1-agenda'), '#/instellingen'],
    ];
    if (stappen.every((x) => x[1])) return null;
    return kaart({ class: 'startkaart' }, kaartKop('Welkom! In 3 stappen klaar', `${stappen.filter((x) => x[1]).length}/3`),
      stappen.map(([t, klaar, href], i) => h('a', { class: 'rij' + (klaar ? ' gedimd' : ''), href },
        h('span', { class: 'stapnr' + (klaar ? ' klaar' : ''), text: klaar ? '✓' : String(i + 1) }), h('span', { class: 'groei', text: t }), klaar ? null : h('span', { text: '→' }))),
      h('button', { class: 'knop stil klein-knop', text: 'Verbergen', onclick: () => { bewaar('r1-start-weg', '1'); toon(); } }));
  }

  // ---------- Mededelingen (prikbord) ----------
  async function blokMededelingen() {
    const vandaag = lokaal(Date.now());
    const lijst = await vraag(sb.from('mededelingen').select('*').gte('tot', vandaag).order('geplaatst_op', { ascending: false })).catch(() => []);
    if (!lijst.length) return null;
    return kaart({ class: 'prikbord' }, kaartKop('📌 Mededelingen', null, isStaf() ? icoonKnop(ICOON.potlood, 'Mededelingen beheren', '#/beheer/mededelingen') : null),
      lijst.map((m) => h('div', { class: 'mededeling' }, h('p', { text: m.tekst }), h('span', { class: 'sub', text: kortDatum(m.geplaatst_op) }))));
  }
  async function paginaMededelingen() {
    if (!isStaf()) return paginaInloggen();
    const lijst = await vraag(sb.from('mededelingen').select('*').order('geplaatst_op', { ascending: false }).limit(20));
    const tekst = h('textarea', { id: 'md-tekst', maxlength: 300, rows: 3, placeholder: 'bijv. Zaterdag na de wedstrijd barbecue in de kantine' });
    const dagen = h('select', { id: 'md-dagen' }, [[1, '1 dag'], [3, '3 dagen'], [7, '1 week'], [14, '2 weken'], [30, '1 maand']].map(([v, t]) => h('option', { value: v, text: t, selected: v === 7 })));
    const push = h('input', { type: 'checkbox', id: 'md-push', checked: true });
    const vandaag = lokaal(Date.now());
    return [
      kaart({}, kaartKop('Nieuwe mededeling'), h('label', { class: 'veld', for: 'md-tekst' }, 'Tekst (max. 300 tekens)', tekst),
        h('label', { class: 'veld', for: 'md-dagen' }, 'Zichtbaar', dagen),
        h('label', { class: 'vinkje', for: 'md-push' }, push, ' Stuur ook een melding naar ieders telefoon'),
        h('button', { class: 'knop', text: 'Plaatsen', onclick: async (e) => {
          if (tekst.value.trim().length < 3) { melding('Schrijf eerst een mededeling'); return; }
          e.target.disabled = true;
          try {
            const tot = lokaal(Date.now() + Number(dagen.value) * 864e5);
            await vraag(sb.from('mededelingen').insert({ tekst: tekst.value.trim(), tot, push: push.checked }));
            melding(push.checked ? 'Geplaatst en melding verstuurd' : 'Geplaatst'); toon();
          } catch (err) { melding(err.message); e.target.disabled = false; }
        } })),
      kaart({}, kaartKop('Geplaatst'), lijst.length ? lijst.map((m) => h('div', { class: 'rij' + (m.tot < vandaag ? ' gedimd' : '') },
        h('span', { class: 'groei' }, h('span', { text: m.tekst }), h('span', { class: 'sub', text: `${kortDatum(m.geplaatst_op)} · ${m.tot < vandaag ? 'verlopen' : 'zichtbaar t/m ' + kortDatum(m.tot)}` })),
        icoonKnop(ICOON.prullen, 'Weghalen', async () => {
          try {
            await vraag(sb.from('mededelingen').delete().eq('id', m.id));
            const { id, ...rest } = m;
            melding('Mededeling weggehaald', () => vraag(sb.from('mededelingen').insert({ ...rest, push: false })));
            toon();
          } catch (e) { melding(e.message); }
        }))) : h('p', { class: 'leeg', text: 'Nog geen mededelingen.' })),
    ];
  }

  // ---------- Mijn seizoen ----------
  async function blokMijnSeizoen() {
    if (!st.profiel?.speler_id) return null;
    const m = await vraag(sb.rpc('mijn_seizoen')).catch(() => null);
    if (!m) return null;
    const tegel = (getal, label) => h('div', { class: 'tegel' }, h('span', { class: 'cijfer', text: getal }), h('span', { class: 'sub', text: label }));
    const aanwezig = m.trainingen ? Math.round(100 * (m.trainingen - m.trainingen_afwezig) / m.trainingen) : null;
    return kaart({}, kaartKop('Mijn seizoen', spelerNaam(st.profiel.speler_id)),
      h('div', { class: 'tegels' }, tegel(m.wedstrijden, 'wedstrijden'), tegel(m.goals, 'goals'), tegel(m.assists, 'assists'),
        tegel(aanwezig == null ? '–' : aanwezig + '%', 'bij training'), tegel(m.motm, 'man of the match'), tegel(m.blakers, 'blakers')));
  }

  // ---------- Meldingencentrum (belletje) ----------
  async function paginaBerichten() {
    if (!isTeamlid()) return paginaInloggen();
    await laadBerichten();
    const vorige = gelezenTot();
    if (st.berichten.length) bewaar('r1-gelezen', st.berichten[0].op);
    tekenKop(BLAKERMODUS ? 'Ruinen 1 · blakers' : 'Ruinen 1', 'Meldingen');
    // In de app: meldingen aanzetten staat hier direct bovenaan (niet alleen in de instellingen)
    const pushAan = 'Notification' in window && Notification.permission === 'granted' && !!lees('r1-push');
    const pushBlok = alsApp() || !pushAan ? (pushAan
      ? h('a', { class: 'rij kaart', href: '#/instellingen' }, h('span', { class: 'groei status-goed', text: '✅ Pushmeldingen staan aan op deze telefoon' }), h('span', { class: 'klein', text: 'Instellen →' }))
      : await blokMeldingen()) : null;
    return [pushBlok, kaart({}, kaartKop('Meldingen', 'laatste 60 dagen'),
      st.berichten.length ? st.berichten.map((b) => {
        const intern = b.url && b.url.startsWith(location.origin + location.pathname) ? b.url.slice((location.origin + location.pathname).length) : null;
        return h(intern ? 'a' : 'div', { class: 'rij bericht' + (b.op > vorige ? ' nieuw' : ''), href: intern || null },
          h('span', { class: 'groei' }, h('b', { text: b.titel }), b.tekst ? h('span', { class: 'sub', text: b.tekst }) : null, h('span', { class: 'sub', text: `${kortDatum(b.op)} ${tijd(b.op)}` })),
          intern ? h('span', { text: '→' }) : null);
      }) : h('p', { class: 'leeg', text: 'Nog geen meldingen. Hier komt alles wat de app naar je telefoon stuurt, ook als je meldingen uit hebt staan.' }))];
  }
  // Korte oproep bovenaan in de app zolang pushmeldingen nog uit staan
  function blokPushOproep() {
    if (!isTeamlid() || !alsApp() || lees('r1-push') || !('Notification' in window) || Notification.permission === 'denied') return null;
    return h('a', { class: 'kaart rij oproep', href: '#/berichten' }, h('span', { class: 'groei' }, h('b', { text: '🔔 Zet pushmeldingen aan' }),
      h('span', { class: 'sub', text: 'Krijg een seintje bij nieuwe blakers, indieningen en beoordelingen' })), h('span', { text: '→' }));
  }

  // ---------- Mijn instellingen ----------
  // Meldingen die stil zijn weggevallen (bijv. na het wissen van de browser) worden vanzelf hersteld.
  async function herstelMeldingen() {
    try {
      if (!isTeamlid() || !('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted' || !lees('r1-push')) return;
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(null), 4000))]);
      if (!reg || !st.instellingen.vapid_publiek) return;
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: naarBytes(st.instellingen.vapid_publiek) });
      const j = sub.toJSON();
      const { data } = await sb.from('push_abonnementen').select('endpoint').eq('endpoint', j.endpoint);
      if (!data?.length) await sb.from('push_abonnementen').upsert({ endpoint: j.endpoint, profiel_id: st.profiel.id, p256dh: j.keys.p256dh, auth: j.keys.auth });
    } catch { /* stil: volgende keer opnieuw */ }
  }
  async function paginaInstellingen() {
    if (!isTeamlid()) return paginaInloggen();
    const o = st.onderdelen;
    const status = (goed, tekst) => h('p', { class: goed ? 'status-goed' : 'status-let', text: (goed ? '✅ ' : '⚠️ ') + tekst });
    const ik = st.spelers.find((s) => s.id === st.profiel.speler_id);
    const blokken = [
      h('p', { class: 'klein uitleg', text: 'Meldingen en de app gelden per telefoon of computer. Agenda, verjaardag en account gelden overal.' }),
      kaart({}, kaartKop('App op dit apparaat'), status(alsApp(), alsApp() ? 'Geïnstalleerd' : 'Nog niet op je beginscherm'), alsApp() ? null : h('a', { class: 'knop rand', href: '#/app', text: 'Hoe installeer ik de app?' })),
      await blokMeldingen(),
      blokWachtwoord(),
    ];
    if (o.agenda !== false && !BLAKERMODUS) blokken.push(await blokAgenda());
    if (o.verjaardagen && ik && !BLAKERMODUS) {
      const [kiezer, waarde] = verjaardagKiezer(ik, 'mijn-vj');
      blokken.push(kaart({}, kaartKop('Mijn verjaardag'), status(!!ik.verjaardag_dag, ik.verjaardag_dag ? verjaardagTekst(ik) : 'Nog niet ingevuld'),
        h('span', { class: 'veld' }, 'Alleen dag en maand'), kiezer,
        h('button', { class: 'knop rand', text: 'Opslaan', onclick: async () => {
          try { const v = waarde(); await vraag(sb.rpc('zet_mijn_verjaardag', { p_dag: v.dag, p_maand: v.maand })); await laadGebruiker(); melding('Verjaardag opgeslagen'); toon(); }
          catch (e) { melding(e.message); }
        } })));
    }
    blokken.push(kaart({}, kaartKop('Account'), status(!!st.profiel.speler_id, st.profiel.speler_id ? `Gekoppeld aan ${spelerNaam(st.profiel.speler_id)}` : 'Nog niet aan een speler gekoppeld: vraag de beheerder'),
      h('p', { class: 'klein', text: `Ingelogd als ${st.profiel.email} · rol: ${ROLNAAM[st.profiel.rol] || st.profiel.rol}` }),
      h('button', { class: 'knop stil', text: 'Uitloggen', onclick: uitloggen })));
    return blokken;
  }
  const ROLNAAM = { teamlid: 'Teamlid', trainer: 'Trainer / aanvoerder', beheerder: 'Beheerder' };

  // ---------- Beheer: overzicht met takenlijst ----------
  async function paginaBeheer() {
    if (!isStaf()) return paginaInloggen();
    await laadTaken(); tekenKop('Beheer', 'Beheer');
    const aanvragen = isBeheerder() ? await vraag(sb.from('toegangsaanvragen').select('id').eq('status', 'open')).catch(() => []) : [];
    const tegel = ([href, t, sub]) => h('a', { class: 'rij', href }, h('span', { class: 'groei' }, h('b', { text: t }), sub ? h('span', { class: 'sub', text: sub }) : null), h('span', { text: '→' }));
    const groepen = [['Elke week', [['#/beheer/wedstrijden', 'Wedstrijden en uitslagen', 'invoeren, opstelling, doelpunten'], ['#/beheer/trainingen', 'Trainingen', 'rooster, rustperiodes, afgelasten'],
      ...(st.onderdelen.koeljoppe ? [['#/kratje', 'Kratje bier & hapjes']] : []), ['#/beheer/mededelingen', 'Mededelingen', 'prikbord met melding']]]];
    if (isBeheerder()) {
      groepen[0][1].push(['#/beheer/plakken', 'Uitslagen en stand plakken', 'als het ophalen niet lukt']);
      groepen.push(['Team', [['#/beheer/toegang', 'Teamleden en toegang', aanvragen.length ? `${aanvragen.length} open aanvraag` : 'rollen, uitnodigen'], ['#/beheer/spelers', 'Spelerslijst'], ['#/beheer/opvallend', 'Opvallend']]],
        ['Instellingen', [['#/beheer/regels', 'Regels en onderdelen'], ['#/beheer/logos', "Clublogo's"], ['#/beheer/seizoen', 'Nieuw seizoen', 'stap voor stap'], ['#/beheer/status', 'Systeemstatus', 'ophalen, meldingen, back-ups'], ['#/beheer/logboek', 'Logboek', 'wie wijzigde wat']]]);
    }
    return [
      kaart({ class: st.taken.length ? 'accent' : '' }, kaartKop('Te doen', st.taken.length ? `${st.taken.length}` : null),
        st.taken.length ? st.taken.map((t) => h('a', { class: 'rij taak prio' + t.prio, href: t.link || '#/beheer' },
          h('span', { class: 'groei' }, h('b', { text: t.titel }), t.sub ? h('span', { class: 'sub', text: t.sub }) : null), h('span', { text: '→' })))
          : h('p', { class: 'status-goed', text: '✅ Alles bijgewerkt. Niets te doen.' })),
      groepen.map(([kop, items]) => kaart({}, kaartKop(kop), items.map(tegel))),
    ];
  }
  async function paginaWedstrijdenBeheer() {
    if (!isStaf()) return paginaInloggen();
    const [wedstrijden, opst] = await Promise.all([vraag(sb.from('wedstrijden').select('*').order('aftrap', { ascending: false })), vraag(sb.from('opstellingen').select('wedstrijd_id'))]);
    const met = new Set(opst.map((o) => o.wedstrijd_id));
    const nu = Date.now();
    const regel = (w) => h('a', { class: 'rij', href: `#/beheer/w/${w.id}` },
      h('span', { class: 'groei' }, h('b', { text: `${w.thuisteam} – ${w.uitteam}` }), h('span', { class: 'sub', text: `${dagDatum(w.aftrap)}${w.status === 'gespeeld' ? ` · ${w.goals_thuis}–${w.goals_uit}` : ''}` })),
      !met.has(w.id) && w.status === 'gespeeld' ? h('span', { class: 'etiket rood', text: 'invoeren' }) : h('span', { text: '→' }));
    const gespeeld = wedstrijden.filter((w) => w.status === 'gespeeld');
    return [
      kaart({}, kaartKop('Komend'), wedstrijden.filter((w) => w.status !== 'gespeeld' && new Date(w.aftrap).getTime() > nu - 6 * 3600e3).reverse().map(regel)),
      kaart({}, kaartKop('Gespeeld', `${gespeeld.length}`), gespeeld.slice(0, 8).map(regel),
        gespeeld.length > 8 ? h('details', { class: 'uitklap' }, h('summary', { text: `Oudere wedstrijden (${gespeeld.length - 8})` }), gespeeld.slice(8).map(regel)) : null),
      isBeheerder() ? h('details', { class: 'uitklap kaart' }, h('summary', { text: '+ Wedstrijd toevoegen (oefen, beker, toernooi)' }), blokNieuweWedstrijd()) : null,
    ];
  }

  // ---------- Beheer: systeemstatus, back-ups en Excel ----------
  async function paginaStatus() {
    if (!isBeheerder()) return paginaInloggen();
    const s = await vraag(sb.rpc('systeemstatus'));
    const regel = (goed, titel, sub) => h('div', { class: 'rij' }, h('span', { class: 'stip ' + (goed ? 'groen' : 'rood'), 'aria-label': goed ? 'in orde' : 'let op' }), h('span', { class: 'groei' }, h('b', { text: titel }), sub ? h('span', { class: 'sub', text: sub }) : null));
    const wanneer = (ts) => (ts ? `${kortDatum(ts)} ${tijd(ts)}` : 'nooit');
    const opg = s.ophalen || {};
    const oud = opg.laatst_gelukt ? Date.now() - new Date(opg.laatst_gelukt).getTime() : Infinity;
    const NAAM = { 'ruinen1-ophalen': 'Uitslagen en stand ophalen (elk uur)', 'ruinen1-meldingen': 'Meldingen versturen (elk uur)', 'ruinen1-trainingen': 'Trainingen 8 weken vooruit plannen (elke nacht)', 'ruinen1-backup': 'Back-up maken (elke maandag)' };
    const backups = s.back_ups || [];
    return [
      kaart({}, kaartKop('Automatische taken'),
        regel(!opg.storing && oud < 36 * 3600e3, 'Clubsite', opg.storing ? `${opg.storing} Laatst gelukt: ${wanneer(opg.laatst_gelukt)}` : `Laatst gelukt: ${wanneer(opg.laatst_gelukt)}`),
        (s.taken || []).map((t) => regel(!t.fouten_24u && t.laatst?.status !== 'failed', NAAM[t.naam] || t.naam,
          `Laatst: ${wanneer(t.laatst?.start)}${t.fouten_24u ? ` · ${t.fouten_24u} keer mislukt in 24 uur` : ''}`)),
        regel(!s.aanroep_fouten_24u, 'Verbindingen naar buiten', s.aanroep_fouten_24u ? `${s.aanroep_fouten_24u} mislukt in 24 uur (meestal de clubsite)` : 'geen fouten in 24 uur'),
        regel(!!s.trainingen_tot && new Date(s.trainingen_tot).getTime() > Date.now() + 14 * 864e5, 'Trainingen ingepland tot', s.trainingen_tot ? dagDatum(s.trainingen_tot) : 'geen'),
        h('p', { class: 'klein', text: 'Gaat er iets mis, dan krijgt de eigenaar vanzelf een melding op de telefoon.' })),
      kaart({}, kaartKop('Gebruik'), regel(true, `${s.push_telefoons} telefoon(s) met meldingen`, null), regel(true, `${s.agenda_links} agenda-abonnement(en)`, null),
        regel(true, 'Laatste melding verstuurd', wanneer(s.laatste_bericht))),
      kaart({}, kaartKop('Back-ups', 'elke maandag automatisch'),
        backups.length ? backups.map((b) => h('div', { class: 'rij' }, h('span', { class: 'groei', text: wanneer(b.op) }),
          h('button', { class: 'knop stil klein-knop', text: 'Downloaden', onclick: async () => {
            try {
              const { data, error } = await sb.storage.from('backups').download(b.naam);
              if (error) throw new Error(nlFout(error.message));
              downloaden(data, b.naam);
            } catch (e) { melding(e.message); }
          } }))) : h('p', { class: 'leeg', text: 'Nog geen back-ups.' }),
        h('p', { class: 'klein', text: 'Er staan namen in: bewaar een download op een veilige plek.' }),
        h('div', { class: 'knoppen' },
          h('button', { class: 'knop rand', text: 'Excel-bestand downloaden', onclick: (e) => exportExcel(e.target) }),
          h('button', { class: 'knop stil', text: 'Alles als back-up (json)', onclick: backup }))),
    ];
  }
  function downloaden(blob, naam) {
    const a = h('a', { href: URL.createObjectURL(blob), download: naam });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  // Excel (.xlsx) zonder extra bibliotheek: een zip (zonder compressie) met een paar XML-bestanden
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function maakZip(bestanden) {
    const enc = new TextEncoder(); const delen = []; const centraal = []; let plek = 0;
    for (const [naam, tekst] of bestanden) {
      const n = enc.encode(naam), d = enc.encode(tekst), c = crc32(d);
      const kop = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, 0x21, 2], [14, c, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2], [28, 0, 2]]
        .forEach(([o, v, l]) => (l === 4 ? kop.setUint32(o, v, true) : kop.setUint16(o, v, true)));
      const cd = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, 0x21, 2], [16, c, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, plek, 4]]
        .forEach(([o, v, l]) => (l === 4 ? cd.setUint32(o, v, true) : cd.setUint16(o, v, true)));
      delen.push(kop, n, d); centraal.push(cd, n); plek += 30 + n.length + d.length;
    }
    const grootte = centraal.reduce((t, x) => t + x.byteLength, 0);
    const eind = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [8, bestanden.length, 2], [10, bestanden.length, 2], [12, grootte, 4], [16, plek, 4]].forEach(([o, v, l]) => (l === 4 ? eind.setUint32(o, v, true) : eind.setUint16(o, v, true)));
    return new Blob([...delen, ...centraal, eind], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const xml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  function maakXlsx(bladen) {
    const kol = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    const blad = (rijen) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${
      rijen.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
        const ref = kol(ci) + (ri + 1);
        if (v == null || v === '') return '';
        if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
        return `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${xml(typeof v === 'object' ? JSON.stringify(v) : v)}</t></is></c>`;
      }).join('')}</row>`).join('')}</sheetData></worksheet>`;
    const namen = bladen.map(([n]) => xml(n.slice(0, 31)));
    return maakZip([
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${bladen.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${namen.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${bladen.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${bladen.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>'],
      ...bladen.map(([, rijen], i) => [`xl/worksheets/sheet${i + 1}.xml`, blad(rijen)]),
    ]);
  }
  async function exportExcel(knop) {
    knop.disabled = true;
    try {
      const [wedstrijden, stats, blakers, trainingen, afw] = await Promise.all([
        vraag(sb.from('wedstrijden').select('*').order('aftrap')), vraag(sb.rpc('speler_statistieken')).catch(() => []),
        vraag(sb.from('blakers').select('*').order('datum')), vraag(sb.from('trainingen').select('*').order('begin')), vraag(sb.from('trainingsafmeldingen').select('training_id'))]);
      const telAfw = afw.reduce((m, a) => ((m[a.training_id] = (m[a.training_id] || 0) + 1), m), {});
      const statRijen = (Array.isArray(stats) ? stats : []);
      const statKol = statRijen.length ? Object.keys(statRijen[0]).filter((k) => !k.endsWith('_id') && k !== 'id') : [];
      const bladen = [
        ['Wedstrijden', [['Datum', 'Aftrap', 'Thuis', 'Uit', 'Goals thuis', 'Goals uit', 'Soort', 'Status'],
          ...wedstrijden.map((w) => [lokaal(w.aftrap), tijd(w.aftrap), w.thuisteam, w.uitteam, w.goals_thuis, w.goals_uit, w.soort, w.status])]],
        ['Statistieken', [['Speler', ...statKol], ...statRijen.map((r) => [r.naam || spelerNaam(r.speler_id), ...statKol.map((k) => r[k])])]],
        ['Spelers', [['Naam', 'Actief', 'Verjaardag'], ...st.spelers.map((s) => [s.naam, s.actief ? 'ja' : 'nee', s.verjaardag_dag ? verjaardagTekst(s) : ''])]],
        ['Blakers', [['Datum', 'Speler', 'Reden', 'Prijs', 'Status'], ...blakers.map((b) => [b.datum, spelerNaam(b.speler_id), b.reden, Number(b.prijs), b.status])]],
        ['Trainingen', [['Datum', 'Tijd', 'Locatie', 'Status', 'Afgemeld'], ...trainingen.map((t) => [lokaal(t.begin), tijd(t.begin), t.locatie, t.status, telAfw[t.id] || 0])]],
      ];
      downloaden(maakXlsx(bladen), `ruinen1-${lokaal(Date.now())}.xlsx`);
    } catch (e) { melding(e.message); }
    knop.disabled = false;
  }

  // ---------- Beheer: nieuw seizoen (stappenplan) ----------
  async function paginaSeizoen() {
    if (!isBeheerder()) return paginaInloggen();
    const seizoenen = await vraag(sb.from('seizoenen').select('*').order('start'));
    const actief = seizoenen.find((s) => s.actief);
    const j = actief ? Number(actief.id.slice(0, 4)) + 1 : new Date().getFullYear();
    const id = h('input', { type: 'text', id: 'sz-id', value: `${j}-${j + 1}`, pattern: '\\d{4}-\\d{4}' });
    const start = h('input', { type: 'date', id: 'sz-start', value: `${j}-08-01` });
    const eind = h('input', { type: 'date', id: 'sz-eind', value: `${j + 1}-06-30` });
    const actieven = st.spelers.filter((s) => s.actief && !s.gast);
    const vinkjes = actieven.map((s) => h('input', { type: 'checkbox', value: s.id, id: 'sz-' + s.id }));
    return [
      kaart({}, kaartKop('Nieuw seizoen', actief ? `nu: ${actief.id}` : null),
        h('p', { class: 'klein', text: 'Doe dit in de zomer, als het nieuwe programma bekend is. Uitslagen, stand en statistieken van het oude seizoen blijven bewaard en zijn te bekijken via de seizoenkeuze.' }),
        h('h4', { class: 'stapkop', text: '1. Seizoen' }),
        h('label', { class: 'veld', for: 'sz-id' }, 'Naam (jaar-jaar)', id),
        h('div', { class: 'raster2' }, h('label', { class: 'veld', for: 'sz-start' }, 'Begint', start), h('label', { class: 'veld', for: 'sz-eind' }, 'Eindigt', eind)),
        h('h4', { class: 'stapkop', text: '2. Wie stopt er?' }),
        h('p', { class: 'klein', text: 'Aangevinkte spelers worden op non-actief gezet. Hun statistieken blijven bewaard.' }),
        actieven.map((s, i) => h('label', { class: 'vinkje', for: 'sz-' + s.id }, vinkjes[i], ' ' + s.naam)),
        h('h4', { class: 'stapkop', text: '3. Starten' }),
        h('p', { class: 'klein', text: 'Daarna: kijk het trainingsrooster na (Beheer → Trainingen) en het taakrooster voor het kratje.' }),
        h('button', { class: 'knop', text: 'Nieuw seizoen starten', onclick: async (e) => {
          if (!/^\d{4}-\d{4}$/.test(id.value)) { melding('Gebruik de vorm 2027-2028'); return; }
          const stoppen = vinkjes.filter((v) => v.checked).map((v) => v.value);
          if (!confirm(`Seizoen ${id.value} starten${stoppen.length ? ` en ${stoppen.length} speler(s) op non-actief zetten` : ''}? Het huidige seizoen wordt archief.`)) return;
          e.target.disabled = true;
          try { await vraag(sb.rpc('nieuw_seizoen', { p_id: id.value, p_start: start.value, p_eind: eind.value, p_stoppen: stoppen })); await laadGebruiker(); melding(`Seizoen ${id.value} is gestart`); location.hash = '#/beheer'; }
          catch (err) { melding(err.message); e.target.disabled = false; }
        } })),
    ];
  }

  // ---------- Beheer: trainingsrooster (schema is leidend) ----------
  const telTekst = (r) => {
    const delen = [];
    if (r.nieuw) delen.push(`${r.nieuw} nieuw`);
    if (r.gewijzigd) delen.push(`${r.gewijzigd} aangepast`);
    if (r.weg) delen.push(`${r.weg} vervallen`);
    return delen.length ? delen.join(', ') : 'geen trainingen veranderen';
  };
  // Eerst een voorbeeld tonen, dan pas echt doorvoeren
  async function roosterWijzigen(params, wat) {
    try {
      const v = await vraag(sb.rpc('wijzig_rooster', { ...params, p_voorbeeld: true }));
      const tekst = `${wat}\n\nGevolg voor de komende 8 weken: ${telTekst(v)}.${v.binnenkort ? '\nIedereen krijgt hierover één melding.' : ''}\nTrainingen die je met de hand hebt aangepast, blijven zoals ze zijn.`;
      if (!confirm(tekst)) return;
      const r = await vraag(sb.rpc('wijzig_rooster', { ...params, p_voorbeeld: false }));
      melding(`Rooster bijgewerkt: ${telTekst(r)}`); toon();
    } catch (e) { melding(e.message); }
  }
  async function paginaTrainingBeheer() {
    if (!isStaf()) return paginaInloggen();
    const [schema, rust, lijst] = await Promise.all([vraag(sb.from('trainingsschema').select('*').order('weekdag').order('begintijd')),
      vraag(sb.from('trainingsrust').select('*').order('van')).catch(() => []), laadTrainingen(Date.now() - 3 * 3600e3, 40)]);
    const vandaag = lokaal(Date.now());
    const dag = h('select', { id: 'ts-dag' }, WEEKDAGEN.map((n, i) => h('option', { value: i + 1, text: n, selected: i === 2 })));
    const van = h('input', { type: 'time', id: 'ts-van', value: '19:30' });
    const tot = h('input', { type: 'time', id: 'ts-tot', value: '21:00' });
    const plek = h('input', { type: 'text', id: 'ts-plek', maxlength: 120, placeholder: 'bijv. Sportpark Ruinen' });
    const rVan = h('input', { type: 'date', id: 'tr-van' }), rTot = h('input', { type: 'date', id: 'tr-tot' });
    const rOms = h('input', { type: 'text', id: 'tr-oms', maxlength: 60, placeholder: 'bijv. Kerstvakantie' });
    const losDatum = h('input', { type: 'date', id: 'tl-datum' });
    const losVan = h('input', { type: 'time', id: 'tl-van', value: '19:30' });
    const losTot = h('input', { type: 'time', id: 'tl-tot', value: '21:00' });
    const schemaRegel = (s) => {
      if (open.schema !== s.id) {
        return h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: `${WEEKDAGEN[s.weekdag - 1]} ${s.begintijd.slice(0, 5)}–${s.eindtijd.slice(0, 5)}` }), s.locatie ? h('span', { class: 'sub', text: s.locatie }) : null),
          icoonKnop(ICOON.potlood, 'Trainingsdag aanpassen', () => { open.schema = s.id; toon(); }));
      }
      const d = h('select', { 'aria-label': 'Dag' }, WEEKDAGEN.map((n, i) => h('option', { value: i + 1, text: n, selected: i + 1 === s.weekdag })));
      const v = h('input', { type: 'time', value: s.begintijd.slice(0, 5), 'aria-label': 'Van' }), t = h('input', { type: 'time', value: s.eindtijd.slice(0, 5), 'aria-label': 'Tot' });
      const l = h('input', { type: 'text', value: s.locatie || '', maxlength: 120, 'aria-label': 'Locatie' });
      return h('div', { class: 'kaart bewerk' }, h('div', { class: 'raster2' }, h('label', { class: 'veld' }, 'Dag', d), h('label', { class: 'veld' }, 'Locatie', l), h('label', { class: 'veld' }, 'Van', v), h('label', { class: 'veld' }, 'Tot', t)),
        h('div', { class: 'knoppen' },
          h('button', { class: 'knop', text: 'Bekijk gevolg en opslaan', onclick: async () => { await roosterWijzigen({ p_wat: 'schema', p_actie: 'wijzigen', p_id: s.id, p_weekdag: Number(d.value), p_begintijd: v.value, p_eindtijd: t.value, p_locatie: l.value.trim() || null }, `${WEEKDAGEN[s.weekdag - 1]} wordt ${WEEKDAGEN[d.value - 1]} ${v.value}–${t.value}.`); open.schema = null; } }),
          h('button', { class: 'knop stil', text: 'Annuleren', onclick: () => { open.schema = null; toon(); } }),
          h('button', { class: 'knop gevaar', text: 'Trainingsdag schrappen', onclick: async () => { await roosterWijzigen({ p_wat: 'schema', p_actie: 'verwijderen', p_id: s.id }, `${WEEKDAGEN[s.weekdag - 1]} uit het rooster halen.`); open.schema = null; } })));
    };
    return [
      kaart({}, kaartKop('Vast rooster'), h('p', { class: 'klein', text: 'Het rooster is leidend: de app plant zelf steeds 8 weken vooruit. Pas je hier iets aan, dan zie je eerst wat er verandert.' }),
        schema.length ? schema.map(schemaRegel) : h('p', { class: 'leeg', text: 'Nog geen vaste trainingsdagen.' }),
        h('details', { class: 'uitklap' }, h('summary', { text: '+ Trainingsdag toevoegen' }),
          h('div', { class: 'raster2' }, h('label', { class: 'veld', for: 'ts-dag' }, 'Dag', dag), h('label', { class: 'veld', for: 'ts-plek' }, 'Locatie', plek),
            h('label', { class: 'veld', for: 'ts-van' }, 'Van', van), h('label', { class: 'veld', for: 'ts-tot' }, 'Tot', tot)),
          h('button', { class: 'knop rand', text: 'Bekijk gevolg en toevoegen', onclick: () => roosterWijzigen({ p_wat: 'schema', p_actie: 'toevoegen', p_weekdag: Number(dag.value), p_begintijd: van.value, p_eindtijd: tot.value, p_locatie: plek.value.trim() || null }, `Elke ${WEEKDAGEN[dag.value - 1].toLowerCase()} ${van.value}–${tot.value} trainen.`) }))),
      kaart({}, kaartKop('Rustperiodes', 'geen training'),
        rust.filter((r) => r.tot >= vandaag).map((r) => h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: r.omschrijving || 'Rustperiode' }), h('span', { class: 'sub', text: `${kortDatum(r.van)} t/m ${kortDatum(r.tot)}` })),
          icoonKnop(ICOON.prullen, 'Rustperiode weghalen', () => roosterWijzigen({ p_wat: 'rust', p_actie: 'verwijderen', p_id: r.id }, `Rustperiode '${r.omschrijving || ''}' weghalen: er wordt dan weer getraind.`)))),
        h('details', { class: 'uitklap' }, h('summary', { text: '+ Rustperiode toevoegen (vakantie, winterstop)' }),
          h('div', { class: 'raster2' }, h('label', { class: 'veld', for: 'tr-van' }, 'Van', rVan), h('label', { class: 'veld', for: 'tr-tot' }, 'Tot en met', rTot)),
          h('label', { class: 'veld', for: 'tr-oms' }, 'Omschrijving', rOms),
          h('button', { class: 'knop rand', text: 'Bekijk gevolg en toevoegen', onclick: () => {
            if (!rVan.value || !rTot.value || rTot.value < rVan.value) { melding('Kies een geldige van- en tot-datum'); return; }
            roosterWijzigen({ p_wat: 'rust', p_actie: 'toevoegen', p_van: rVan.value, p_tot: rTot.value, p_omschrijving: rOms.value.trim() || null }, `Geen training van ${kortDatum(rVan.value)} t/m ${kortDatum(rTot.value)}.`);
          } }))),
      kaart({}, kaartKop('Komende trainingen', `${lijst.length}`), lijst.length ? lijst.map((t) => h('a', { class: 'rij', href: `#/beheer/training/${t.id}` },
        h('span', { class: 'groei' + (t.status === 'afgelast' ? ' afgelast' : '') }, h('b', { text: `${dagDatum(t.begin)} · ${tijd(t.begin)}` }), h('span', { class: 'sub', text: `${t.afwezig.length} afgemeld${t.opmerking ? ' · ' + t.opmerking : ''}${t.handmatig ? ' · met de hand aangepast' : ''}` })),
        t.status === 'afgelast' ? h('span', { class: 'etiket rood', text: 'Afgelast' }) : h('span', { text: '→' }))) : h('p', { class: 'leeg', text: 'Nog niets ingepland.' })),
      h('details', { class: 'uitklap kaart' }, h('summary', { text: 'Meer opties: losse training, meerdere tegelijk aanpassen' }),
        h('h4', { class: 'stapkop', text: 'Losse training toevoegen' }),
        h('div', { class: 'raster2' }, h('label', { class: 'veld', for: 'tl-datum' }, 'Datum', losDatum), h('span'),
          h('label', { class: 'veld', for: 'tl-van' }, 'Van', losVan), h('label', { class: 'veld', for: 'tl-tot' }, 'Tot', losTot)),
        h('button', { class: 'knop rand', text: 'Toevoegen', onclick: async () => {
          if (!losDatum.value) { melding('Kies een datum'); return; }
          try {
            const { data: s } = await sb.from('seizoenen').select('id').eq('actief', true).single();
            await vraag(sb.from('trainingen').insert({ seizoen: s.id, begin: new Date(`${losDatum.value}T${losVan.value}:00`).toISOString(), eind: new Date(`${losDatum.value}T${losTot.value}:00`).toISOString() }));
            melding('Training toegevoegd'); toon();
          } catch (e) { melding(e.message); }
        } }),
        blokTrainingenAanpassen(schema, `${new Date().getFullYear() + (new Date().getMonth() >= 6 ? 1 : 0)}-06-30`)),
    ];
  }

  // ---------- Beheer: regels en onderdelen (pas na 'Opslaan') ----------
  async function paginaRegels() {
    if (!isBeheerder()) return paginaInloggen();
    const concept = { ...st.instellingen, onderdelen: { ...st.onderdelen } };
    const balk = h('div', { class: 'opslaanbalk', hidden: true },
      h('span', { class: 'groei', text: 'Niet opgeslagen wijzigingen' }),
      h('button', { class: 'knop stil klein-knop', text: 'Annuleren', onclick: () => toon() }),
      h('button', { class: 'knop klein-knop', text: 'Opslaan', onclick: async () => {
        try {
          const oud = { ...st.instellingen, onderdelen: st.onderdelen };
          const rijen = Object.keys(concept).filter((k) => JSON.stringify(concept[k]) !== JSON.stringify(oud[k])).map((k) => ({ sleutel: k, waarde: concept[k] }));
          const terug = Object.keys(concept).filter((k) => JSON.stringify(concept[k]) !== JSON.stringify(oud[k])).map((k) => ({ sleutel: k, waarde: oud[k] ?? null }));
          if (rijen.length) await vraag(sb.from('instellingen').upsert(rijen));
          await laadGebruiker();
          melding('Instellingen opgeslagen', async () => { await vraag(sb.from('instellingen').upsert(terug)); await laadGebruiker(); });
          toon();
        } catch (e) { melding(e.message); }
      } }));
    const gewijzigd = () => { balk.hidden = false; };
    const schakel = (k, label) => {
      const knop = h('button', { class: 'schakel', role: 'switch', 'aria-checked': String(!!concept.onderdelen[k]), 'aria-label': label, onclick: () => {
        concept.onderdelen[k] = !concept.onderdelen[k]; knop.setAttribute('aria-checked', String(concept.onderdelen[k])); gewijzigd();
      } }, h('span'));
      return h('div', { class: 'rij' }, h('span', { class: 'groei', text: label }), knop);
    };
    const veld = (sleutel, label, soort = 'number') => {
      const el = h('input', { type: soort, id: 'i-' + sleutel, value: concept[sleutel] ?? '', ...(soort === 'number' ? { min: 0, max: 300 } : { maxlength: 120 }) });
      el.addEventListener('input', () => { concept[sleutel] = soort === 'number' ? (el.value === '' ? null : Number(el.value)) : soort === 'date' ? (el.value || null) : el.value; gewijzigd(); });
      return h('label', { class: 'veld', for: 'i-' + sleutel }, label, el);
    };
    const effectief = h('select', { id: 'i-eff' }, h('option', { value: 'goals_assists', text: 'Goals + assists per wedstrijd', selected: concept.meest_effectief !== 'goals' }), h('option', { value: 'goals', text: 'Alleen goals per wedstrijd', selected: concept.meest_effectief === 'goals' }));
    effectief.addEventListener('change', () => { concept.meest_effectief = effectief.value; gewijzigd(); });
    return [
      kaart({}, kaartKop('Onderdelen', 'aan of uit voor het hele team'),
        [['afmelden', 'Aan- en afmelden'], ['koeljoppe', 'Kratje bier & hapjes'], ['blakers', 'Blakers'], ['statuten', 'Statuten'], ['verjaardagen', 'Verjaardagen'], ['agenda', 'Agenda-abonnement'], ['rijschema', 'Rijschema'], ['kantine', 'Kantinedienst']].map(([k, l]) => schakel(k, l))),
      kaart({}, kaartKop('Wedstrijddag'), h('div', { class: 'raster2' }, veld('verzamelen_thuis_min', 'Verzamelen thuis (min vooraf)'), veld('verzamelen_uit_min', 'Verzamelen uit (min vooraf)'),
        veld('autos_per_uitwedstrijd', "Auto's per uitwedstrijd"), veld('kratje_per_wedstrijd', 'Personen voor kratje / hapjes')),
        veld('kantine_melding', 'Melding bij kantine', 'text')),
      kaart({}, kaartKop('Blakers'), veld('blaker_waarde', 'Waarde van een blaker', 'text'),
        h('p', { class: 'klein', text: 'De regels (statuten) en het beoordelen van blakers regelt de commissieleider in de blakers-omgeving.' })),
      h('details', { class: 'uitklap kaart' }, h('summary', { text: 'Geavanceerd: statistieken' }),
        veld('min_wedstrijden_ranglijst', 'Minimaal aantal wedstrijden voor de ranglijst'),
        h('label', { class: 'veld', for: 'i-eff' }, 'Meest effectief telt', effectief),
        veld('stats_vanaf', 'Statistieken tellen vanaf', 'date')),
      balk,
    ];
  }

  // Snel antwoord vanuit een melding: #/w/<id>?antwoord=ja
  async function verwerkAntwoord(id, antwoord) {
    const mijn = st.profiel?.speler_id;
    if (!isTeamlid() || !mijn || !['ja', 'nee'].includes(antwoord)) return;
    try {
      await vraag(sb.from('afmeldingen').upsert({ wedstrijd_id: id, speler_id: mijn, antwoord, bijgewerkt_op: new Date().toISOString() }));
      melding(antwoord === 'ja' ? 'Top, je staat erbij!' : 'Afgemeld. Laat eventueel nog een reden achter.');
    } catch (e) { melding(e.message); }
  }

  // ---------- Blakers: inlossen met een foto ----------
  // De foto wordt op de telefoon verkleind (max. 1280 px, JPEG) en opnieuw opgeslagen: zo is hij ca. 150–250 kB
  // en gaan locatie- en andere gegevens (EXIF) eruit.
  async function maakBewijsfoto(bestand) {
    if (!/^image\//.test(bestand.type || 'image/')) throw new Error('Kies een foto');
    if (bestand.size > 30e6) throw new Error('Deze foto is te groot');
    let bron;
    try { bron = await createImageBitmap(bestand, { imageOrientation: 'from-image' }); }
    catch { throw new Error('Deze foto kan niet worden gelezen. Probeer een andere (JPG of PNG).'); }
    for (const [max, q] of [[1280, 0.72], [1080, 0.62], [900, 0.55], [720, 0.5]]) {
      const f = Math.min(1, max / Math.max(bron.width, bron.height));
      const c = document.createElement('canvas'); c.width = Math.round(bron.width * f); c.height = Math.round(bron.height * f);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bron, 0, 0, c.width, c.height);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
      if (blob && blob.size <= 350e3) return blob;
    }
    throw new Error('De foto kon niet klein genoeg worden gemaakt');
  }
  const KORT = (iso) => new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
  async function paginaIndienen() {
    if (!isTeamlid()) return paginaInloggen();
    const mijn = st.profiel.speler_id;
    if (!mijn) return kaart({}, kaartKop('Indienen'), h('p', { class: 'klein', text: 'Je account is nog niet aan je spelersnaam gekoppeld. Vraag een beheerder om dat te doen.' }));
    const [blakers, indieningen] = await Promise.all([
      vraag(sb.from('blakers').select('*').eq('speler_id', mijn).order('datum')),
      vraag(sb.from('blaker_indieningen').select('*').eq('speler_id', mijn).order('ingediend_op', { ascending: false }).limit(30)),
    ]);
    const wacht = new Set(indieningen.filter((i) => i.status === 'ingediend').map((i) => i.blaker_id));
    const open = blakers.filter((b) => b.status === 'open' && !wacht.has(b.id));
    const ingediend = indieningen.filter((i) => i.status === 'ingediend');
    const blokken = [];
    if (open.length) {
      const vinkjes = open.map((b) => h('input', { type: 'checkbox', value: b.id, id: 'ib-' + b.id, checked: open.length === 1 }));
      const foto = h('input', { type: 'file', accept: 'image/*', id: 'ib-foto', class: 'sr' });
      const voorbeeld = h('div', { class: 'fotovak' }, h('span', { class: 'klein', text: 'Nog geen foto gekozen' }));
      const opm = h('input', { type: 'text', id: 'ib-opm', maxlength: 200, placeholder: 'bijv. dienblad bier na de wedstrijd' });
      let klaar = null;
      foto.addEventListener('change', async () => {
        if (!foto.files[0]) return;
        voorbeeld.replaceChildren(h('span', { class: 'klein', text: 'Foto verkleinen…' }));
        try {
          klaar = await maakBewijsfoto(foto.files[0]);
          const img = h('img', { src: URL.createObjectURL(klaar), alt: 'Gekozen foto' });
          voorbeeld.replaceChildren(img, h('span', { class: 'klein', text: `${Math.round(klaar.size / 1024)} kB` }));
        } catch (e) { klaar = null; voorbeeld.replaceChildren(h('span', { class: 'klein let-op', text: e.message })); }
      });
      blokken.push(kaart({}, kaartKop('Blaker inlossen', `${open.length} open`),
        h('p', { class: 'klein', text: 'Vink aan welke blaker(s) je inlost, maak een foto als bewijs (bijvoorbeeld het dienblad met bier) en dien in. De commissieleider keurt het goed.' }),
        open.map((b, k) => h('label', { class: 'vinkje', for: 'ib-' + b.id }, vinkjes[k], h('span', { class: 'groei' }, h('b', { text: b.reden }), h('span', { class: 'sub', text: `${KORT(b.datum)} · ${b.prijs} blaker${Number(b.prijs) === 1 ? '' : 's'}` })))),
        h('label', { class: 'knop rand fotoknop', for: 'ib-foto' }, svg(ICOON.camera), ' Foto maken of kiezen'), foto, voorbeeld,
        h('label', { class: 'veld', for: 'ib-opm' }, 'Opmerking (optioneel)', opm),
        h('button', { class: 'knop', text: 'Indienen', onclick: async (e) => {
          const ids = vinkjes.filter((v) => v.checked).map((v) => v.value);
          if (!ids.length) { melding('Vink aan welke blaker je inlost'); return; }
          if (!klaar) { melding('Maak of kies eerst een foto'); return; }
          e.target.disabled = true;
          const pad = `${st.profiel.id}/${crypto.randomUUID()}.jpg`;
          try {
            const { error } = await sb.storage.from('bewijzen').upload(pad, klaar, { contentType: 'image/jpeg', upsert: false });
            if (error) throw new Error(nlFout(error.message));
            try {
              await vraag(sb.from('blaker_indieningen').insert(ids.map((id) => ({ blaker_id: id, speler_id: mijn, foto_pad: pad, opmerking: opm.value.trim() || null }))));
            } catch (err) { await sb.storage.from('bewijzen').remove([pad]); throw err; }
            melding('Ingediend! De commissieleider krijgt een seintje.'); toon();
          } catch (err) { melding(err.message); e.target.disabled = false; }
        } })));
    } else if (!ingediend.length) {
      blokken.push(kaart({}, kaartKop('Blaker inlossen'), h('p', { class: 'status-goed', text: '✅ Je hebt geen openstaande blakers. Netjes!' })));
    }
    if (ingediend.length) {
      blokken.push(kaart({}, kaartKop('Wacht op beoordeling', `${ingediend.length}`), ingediend.map((i) => h('div', { class: 'rij' },
        h('span', { class: 'groei' }, h('b', { text: blakers.find((b) => b.id === i.blaker_id)?.reden || 'Blaker' }), h('span', { class: 'sub', text: `ingediend ${KORT(i.ingediend_op)}` })),
        h('button', { class: 'knop stil klein-knop', text: 'Intrekken', onclick: async () => {
          try {
            await vraag(sb.from('blaker_indieningen').delete().eq('id', i.id));
            if (!ingediend.some((x) => x.id !== i.id && x.foto_pad === i.foto_pad) && i.foto_pad) await sb.storage.from('bewijzen').remove([i.foto_pad]);
            melding('Ingetrokken'); toon();
          } catch (e) { melding(e.message); }
        } })))));
    }
    const klaarLijst = indieningen.filter((i) => i.status !== 'ingediend').slice(0, 10);
    if (klaarLijst.length) {
      blokken.push(kaart({}, kaartKop('Eerder ingediend'), klaarLijst.map((i) => h('div', { class: 'rij' },
        h('span', { class: 'groei' }, h('b', { text: blakers.find((b) => b.id === i.blaker_id)?.reden || 'Blaker' }),
          h('span', { class: 'sub', text: `${KORT(i.ingediend_op)}${i.reden ? ' · ' + i.reden : ''}` })),
        h('span', { class: 'etiket' + (i.status === 'goedgekeurd' ? ' groen' : ' rood'), text: i.status })))));
    }
    return blokken;
  }

  // Alle indieningen, met foto en wie besliste: zichtbaar voor het hele team. De commissieleider beoordeelt (nooit zijn eigen).
  async function paginaBeoordelen() {
    if (!isTeamlid()) return paginaInloggen();
    const [lijst, blakers] = await Promise.all([
      vraag(sb.from('blaker_indieningen').select('*').order('ingediend_op').limit(200)),
      vraag(sb.from('blakers').select('id,reden,prijs')),
    ]);
    const reden = (id) => blakers.find((b) => b.id === id)?.reden || 'Blaker';
    const open = lijst.filter((i) => i.status === 'ingediend');
    // Eén foto kan meerdere blakers inlossen: per foto groeperen
    const groepen = [];
    for (const i of open) { const g = groepen.find((x) => x.pad === i.foto_pad && x.speler === i.speler_id); if (g) g.items.push(i); else groepen.push({ pad: i.foto_pad, speler: i.speler_id, items: [i] }); }
    const urls = {};
    const klaar = lijst.filter((i) => i.status !== 'ingediend').sort((a, b) => (b.beoordeeld_op || '').localeCompare(a.beoordeeld_op || '')).slice(0, 20);
    const paden = [...new Set([...groepen.map((g) => g.pad), ...klaar.map((i) => i.foto_pad)].filter(Boolean))];
    if (paden.length) {
      const { data } = await sb.storage.from('bewijzen').createSignedUrls(paden, 900);
      (data || []).forEach((d) => { if (d.signedUrl) urls[d.path] = d.signedUrl; });
    }
    const beoordeel = async (g, goed, tekst) => {
      try {
        for (const i of g.items) await vraag(sb.rpc('beoordeel_indiening', { p_id: i.id, p_goed: goed, p_reden: tekst || null }));
        await laadTeBeoordelen(); melding(goed ? 'Goedgekeurd: blaker(s) ingelost 🍺' : 'Afgekeurd'); toon();
      } catch (e) { melding(e.message); }
    };
    const blokken = [];
    blokken.push(h('p', { class: 'klein uitleg', text: 'Voor de eerlijkheid ziet iedereen alle indieningen, de foto’s en wie er besliste. Niemand beoordeelt zijn eigen indiening. Bij elke indiening en beoordeling krijgt het hele team een melding.' }));
    if (!groepen.length) blokken.push(kaart({}, kaartKop('Open indieningen'), h('p', { class: 'status-goed', text: '✅ Niets open.' })));
    for (const g of groepen) {
      const redenVeld = h('input', { type: 'text', maxlength: 200, placeholder: 'Waarom afgekeurd? (verplicht)', 'aria-label': 'Reden van afkeuren' });
      const afkeur = h('div', { class: 'afkeuren', hidden: true }, redenVeld,
        h('button', { class: 'knop gevaar', text: 'Afkeuren', onclick: () => { if (!redenVeld.value.trim()) { melding('Geef een reden'); return; } beoordeel(g, false, redenVeld.value.trim()); } }));
      blokken.push(kaart({}, kaartKop(spelerNaam(g.speler), KORT(g.items[0].ingediend_op)),
        g.pad && urls[g.pad] ? h('a', { class: 'fotovak groot', href: urls[g.pad], target: '_blank', rel: 'noopener' }, h('img', { src: urls[g.pad], alt: `Bewijsfoto van ${spelerNaam(g.speler)}` })) : h('p', { class: 'klein', text: 'Foto niet beschikbaar' }),
        g.items.map((i) => h('p', { class: 'klein', text: '• ' + reden(i.blaker_id) })),
        g.items[0].opmerking ? h('p', { text: `“${g.items[0].opmerking}”` }) : null,
        !isCommissie() ? h('p', { class: 'klein', text: '⏳ Wacht op de commissieleider' })
          : g.speler === st.profiel?.speler_id ? h('p', { class: 'klein let-op', text: 'Dit is je eigen indiening: een andere commissieleider moet hem beoordelen.' })
          : [h('div', { class: 'knoppen' },
            h('button', { class: 'knop', text: g.items.length > 1 ? `Goedkeuren (${g.items.length})` : 'Goedkeuren', onclick: () => beoordeel(g, true) }),
            h('button', { class: 'knop stil', text: 'Afkeuren…', onclick: () => { afkeur.hidden = false; redenVeld.focus(); } })), afkeur]));
    }
    if (klaar.length) blokken.push(kaart({}, kaartKop('Beoordeeld', 'laatste 20'), klaar.map((i) => h('div', { class: 'rij' },
      i.foto_pad && urls[i.foto_pad] ? h('a', { href: urls[i.foto_pad], target: '_blank', rel: 'noopener', class: 'duimnagel' }, h('img', { src: urls[i.foto_pad], alt: 'Foto' })) : null,
      h('span', { class: 'groei' }, h('b', { text: spelerNaam(i.speler_id) }),
        h('span', { class: 'sub', text: `${reden(i.blaker_id)} · ${i.status === 'goedgekeurd' ? 'goedgekeurd' : 'afgekeurd'} door ${i.beoordeeld_door_naam || 'commissieleider'} op ${KORT(i.beoordeeld_op || i.ingediend_op)}${i.reden ? ' · “' + i.reden + '”' : ''}` })),
      h('span', { class: 'etiket' + (i.status === 'goedgekeurd' ? ' groen' : ' rood'), text: i.status === 'goedgekeurd' ? '✓' : '✗' })))));
    return blokken;
  }

  function paginaBlakerMeer() {
    if (!isTeamlid()) return paginaInloggen();
    const rij = ([href, t, sub]) => h('a', { class: 'rij', href }, h('span', { class: 'groei' }, h('b', { text: t }), sub ? h('span', { class: 'sub', text: sub }) : null), h('span', { text: '→' }));
    return [
      kaart({}, [['#/instellingen', '⚙️ Mijn instellingen', 'Meldingen, wachtwoord, account'], ['#/berichten', 'Meldingen', 'Alles wat de app je stuurde'],
        ...(alsApp() ? [] : [['#/app', 'Op je beginscherm', 'Blakers als eigen app']])].map(rij)),
      isBeheerder() ? kaart({}, rij(['#/beheer', 'Beheer', 'Teamleden, toegang en commissieleider, spelerslijst'])) : null,
    ];
  }
  function paginaBlakerBeheer() {
    if (!isBeheerder()) return paginaInloggen();
    const rij = ([href, t, sub]) => h('a', { class: 'rij', href }, h('span', { class: 'groei' }, h('b', { text: t }), h('span', { class: 'sub', text: sub })), h('span', { text: '→' }));
    return [kaart({}, kaartKop('Beheer'), [['#/beheer/toegang', 'Teamleden en toegang', 'uitnodigen, aanvragen, commissieleider aanwijzen'],
      ['#/beheer/spelers', 'Spelerslijst', 'namen van spelers (voor blakers)'], ['#/beheer/logboek', 'Logboek', 'wie wijzigde wat']].map(rij)),
      h('p', { class: 'klein uitleg', text: 'Blakers en regels beheert de commissieleider, niet de beheerder.' })];
  }

  // ---------- Wachtwoord (naast inloggen met een code) ----------
  function blokWachtwoord() {
    const heeft = !!st.sessie?.user?.user_metadata?.wachtwoord;
    const w1 = h('input', { type: 'password', id: 'ww1', autocomplete: 'new-password', minlength: 10, maxlength: 72 });
    const w2 = h('input', { type: 'password', id: 'ww2', autocomplete: 'new-password', minlength: 10, maxlength: 72 });
    return kaart({}, kaartKop('Wachtwoord'),
      h('p', { class: heeft ? 'status-goed' : 'status-let', text: heeft ? '✅ Ingesteld: je kunt ook met je wachtwoord inloggen' : 'Niet ingesteld: je logt in met een code per mail' }),
      h('details', { class: 'uitklap' }, h('summary', { text: heeft ? 'Wachtwoord wijzigen' : 'Wachtwoord instellen' }),
        h('form', { class: 'formulier', onsubmit: async (e) => {
          e.preventDefault();
          if (w1.value.length < 10) { melding('Gebruik minstens 10 tekens'); return; }
          if (w1.value !== w2.value) { melding('De twee wachtwoorden zijn niet gelijk'); return; }
          const { error } = await sb.auth.updateUser({ password: w1.value, data: { wachtwoord: true } });
          if (error) {
            const t = error.message || '';
            melding(/reauth|recent/i.test(t) ? 'Log voor de zekerheid eerst opnieuw in met een code, en stel het wachtwoord daarna meteen in.'
              : /same|different from the old/i.test(t) ? 'Kies een ander wachtwoord dan je huidige.'
              : /weak|pwned|leaked|characters/i.test(t) ? 'Dit wachtwoord is te zwak of komt voor in gelekte lijsten. Kies een ander.' : nlFout(t));
            return;
          }
          await laadGebruiker(); melding('Wachtwoord opgeslagen'); toon();
        } },
        h('label', { class: 'veld', for: 'ww1' }, 'Nieuw wachtwoord (minstens 10 tekens)', w1), h('label', { class: 'veld', for: 'ww2' }, 'Nog een keer', w2),
        h('p', { class: 'klein', text: 'Tip: een zin van een paar woorden is sterk en makkelijk te onthouden. Wachtwoord vergeten? Log in met een code en stel een nieuw wachtwoord in.' }),
        h('button', { class: 'knop', type: 'submit', text: 'Opslaan' }))));
  }

  // ---------- Router ----------
  const ROUTES = [
    [/^$/, paginaTeam, 'Ruinen 1'], [/^programma$/, paginaProgramma, 'Programma'], [/^stand$/, paginaStand, 'Stand'],
    [/^statistieken$/, paginaStatistieken, 'Statistieken'], [/^meer$/, paginaMeer, 'Meer'], [/^app$/, paginaApp, 'Op je beginscherm'],
    [/^inloggen$/, paginaInloggen, 'Inloggen'], [/^statuten$/, paginaStatuten, 'Statuten'], [/^kratje$/, paginaKratje, 'Kratje bier & hapjes'], [/^blakers$/, paginaBlakers, 'Blakers'], [/^verjaardagen$/, paginaVerjaardagen, 'Verjaardagen'],
    [/^w\/([0-9a-f-]{36})$/, paginaWedstrijd, 'Wedstrijd'], [/^beheer$/, paginaBeheer, 'Beheer'], [/^beheer\/w\/([0-9a-f-]{36})$/, paginaWedstrijdBeheer, 'Wedstrijd invoeren'],
    [/^beheer\/spelers$/, paginaSpelers, 'Spelerslijst'], [/^beheer\/toegang$/, paginaToegang, 'Toegang'],
    [/^beheer\/opvallend$/, paginaOpvallend, 'Opvallend'], [/^beheer[/]logos$/, paginaLogos, "Clublogo's"], [/^beheer\/regels$/, paginaRegels, 'Regels en onderdelen'],
    [/^trainingen$/, paginaTrainingen, 'Trainingen'], [/^beheer[/]trainingen$/, paginaTrainingBeheer, 'Trainingen'], [/^beheer[/]training[/]([0-9a-f-]{36})$/, paginaTrainingBewerk, 'Training aanpassen'],
    [/^beheer[/]plakken$/, paginaPlakken, 'Uitslagen plakken'], [/^beheer[/]logboek$/, paginaLogboek, 'Logboek'],
    [/^instellingen$/, paginaInstellingen, 'Mijn instellingen'], [/^berichten$/, paginaBerichten, 'Meldingen'],
    [/^beheer[/]wedstrijden$/, paginaWedstrijdenBeheer, 'Wedstrijden'], [/^beheer[/]status$/, paginaStatus, 'Systeemstatus'],
    [/^beheer[/]seizoen$/, paginaSeizoen, 'Nieuw seizoen'], [/^beheer[/]mededelingen$/, paginaMededelingen, 'Mededelingen'],
  ];
  // In de blakers-omgeving: alleen deze pagina's (de rest gaat naar de teamsite)
  const ROUTES_BLAKERS = [
    [/^$/, paginaBlakers, 'Blakers'], [/^indienen$/, paginaIndienen, 'Indienen'], [/^(indieningen|beoordelen)$/, paginaBeoordelen, 'Indieningen'],
    [/^statuten$/, paginaStatuten, 'Regels'], [/^meer$/, paginaBlakerMeer, 'Meer'], [/^instellingen$/, paginaInstellingen, 'Mijn instellingen'],
    [/^berichten$/, paginaBerichten, 'Meldingen'], [/^inloggen$/, paginaInloggen, 'Inloggen'], [/^app$/, paginaApp, 'Op je beginscherm'],
    [/^beheer$/, paginaBlakerBeheer, 'Beheer'], [/^beheer\/toegang$/, paginaToegang, 'Teamleden en toegang'], [/^beheer\/spelers$/, paginaSpelers, 'Spelerslijst'],
    [/^beheer[/]logboek$/, paginaLogboek, 'Logboek'],
  ];
  let bezig = 0;
  async function toon() {
    const nr = ++bezig;
    let route = location.hash.replace(/^#\/?/, '');
    // Snel antwoord vanuit een melding (#/w/<id>?antwoord=ja): verwerken en het adres opschonen
    if (route.includes('?')) {
      const [pad, q] = route.split('?');
      const antw = new URLSearchParams(q).get('antwoord');
      const w = pad.match(/^w\/([0-9a-f-]{36})$/);
      route = pad; history.replaceState(null, '', '#/' + pad);
      if (w && antw) await verwerkAntwoord(w[1], antw);
    }
    const lijst = BLAKERMODUS ? ROUTES_BLAKERS : ROUTES;
    const gevonden = lijst.find(([re]) => re.test(route)) || lijst[0];
    const [re, pagina, titel] = gevonden;
    const arg = route.match(re)?.[1];
    tekenKop(BLAKERMODUS ? 'Ruinen 1 · blakers' : route.startsWith('beheer') ? 'Beheer' : (route ? 'Ruinen 1' : 'VV Ruinen · seizoen 26/27'), titel);
    tekenTabbalk(route);
    const main = $('#inhoud');
    // Duurt het laden even? Dan grijze vlakken in de vorm van kaarten (springt minder dan 'Laden…')
    const wachter = setTimeout(() => { if (nr === bezig) main.replaceChildren(...skelet()); }, 160);
    try {
      const blokken = await pagina(arg);
      clearTimeout(wachter);
      if (nr !== bezig) return;
      main.replaceChildren(...[blokken].flat(Infinity).filter(Boolean));
    } catch (e) {
      clearTimeout(wachter);
      if (nr !== bezig) return;
      main.replaceChildren(kaart({}, h('p', { class: 'waarschuwing', text: 'Er ging iets mis bij het laden. Probeer het opnieuw.' }), h('p', { class: 'klein', text: e.message })));
    }
    document.title = BLAKERMODUS ? (titel === 'Blakers' ? 'Blakers · Ruinen 1' : `${titel} · Blakers`) : titel === 'Ruinen 1' ? 'Ruinen 1' : `${titel} · Ruinen 1`;
  }

  const skelet = () => ['b1', 'b2', 'b3'].map((k) => h('div', { class: 'kaart skelet', 'aria-hidden': 'true' }, h('span', { class: 'balk kort' }), h('span', { class: 'balk ' + k })));

  // Vegen tussen de tabbladen (zoals in sport-apps). Niet in tabellen, formulieren of als er tekst geselecteerd wordt.
  let veeg = null;
  document.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    veeg = e.touches.length === 1 && !e.target.closest('input, textarea, select, .tabel, .knoppen, details, .grafiek, .tabbalk') ? { x: t.clientX, y: t.clientY, tijd: Date.now() } : null;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!veeg) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - veeg.x, dy = t.clientY - veeg.y;
    const snel = Date.now() - veeg.tijd < 600;
    veeg = null;
    if (!snel || Math.abs(dx) < 80 || Math.abs(dy) > 50 || String(window.getSelection?.() || '')) return;
    const tabs = [...document.querySelectorAll('#tabbalk a')];
    const i = tabs.findIndex((a) => a.getAttribute('aria-current') === 'page');
    if (i < 0) return;
    const doel = tabs[i + (dx < 0 ? 1 : -1)];
    if (doel) location.hash = doel.getAttribute('href');
  }, { passive: true });

  async function start() {
    await laadGebruiker().catch(() => {});
    await toon();
    herstelMeldingen();
  }
  window.addEventListener('hashchange', () => { toon(); window.scrollTo(0, 0); });
  sb.auth.onAuthStateChange((gebeurtenis) => { if (gebeurtenis === 'SIGNED_IN' || gebeurtenis === 'SIGNED_OUT') setTimeout(start, 0); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(BASIS + 'sw.js', { scope: BASIS || './' }).catch(() => {});
  start();
})();
