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
  const ICOON = {
    team: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    programma: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
    stand: 'M4 6h16M4 12h16M4 18h10',
    stats: 'M5 20V10M12 20V4M19 20v-7',
    meer: 'M5 12h.01M12 12h.01M19 12h.01',
    beheer: 'M12 8a4 4 0 1 0 0 .01M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
    slot: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
    plek: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z', potlood: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', prullen: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  };
  const fmt = (ts, opties) => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, ...opties }).format(new Date(ts));
  const dagDatum = (ts) => fmt(ts, { weekday: 'short', day: 'numeric', month: 'long' });
  const kortDatum = (ts) => fmt(ts, { weekday: 'short', day: 'numeric', month: 'short' });
  const tijd = (ts) => fmt(ts, { hour: '2-digit', minute: '2-digit' });
  const afk = (naam) => naam.replace(/\s+\d+$/, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  const komma = (n) => n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function melding(tekst) {
    const m = $('#melding'); m.textContent = tekst; m.hidden = false;
    clearTimeout(melding.t); melding.t = setTimeout(() => { m.hidden = true; }, 3500);
  }
  async function vraag(belofte) {
    const { data, error } = await belofte;
    if (error) throw new Error(error.message);
    return data;
  }
  const kaart = (attrs, ...k) => h('section', { ...attrs, class: 'kaart ' + (attrs?.class || '') }, ...k);
  // Uitslag vanuit Ruinen 1 bekeken
  const voor = (w) => Number(w.ruinen_thuis ? w.goals_thuis : w.goals_uit);
  const tegen = (w) => Number(w.ruinen_thuis ? w.goals_uit : w.goals_thuis);
  const uitkomst = (w) => (voor(w) > tegen(w) ? 'W' : voor(w) < tegen(w) ? 'V' : 'G');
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
  const potlood = (doel, label = 'Bewerken') => (isBeheerder() ? icoonKnop(ICOON.potlood, label, doel) : null);

  // ---------- Toestand ----------
  const st = { sessie: null, profiel: null, instellingen: {}, onderdelen: {}, spelers: [] };
  const open = { regel: null, account: null, speler: null };   // welk item staat opengeklapt om te bewerken
  const isTeamlid = () => st.profiel?.status === 'actief';
  const isBeheerder = () => isTeamlid() && st.profiel?.rol === 'beheerder';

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
    } else {
      st.instellingen = {}; st.onderdelen = {}; st.spelers = [];
    }
  }
  const spelerNaam = (id) => st.spelers.find((s) => s.id === id)?.naam ?? 'Onbekend';

  // Openbare gegevens (ook offline beschikbaar: alleen clubgegevens, geen spelers)
  async function laadOpenbaar() {
    try {
      const [wedstrijden, stand, status, clubs] = await Promise.all([
        vraag(sb.from('wedstrijden').select('*').order('aftrap')),
        vraag(sb.from('stand').select('*').order('positie')),
        vraag(sb.from('sitestatus').select('*').maybeSingle()),
        vraag(sb.from('tegenstanders').select('naam,logo_pad')).catch(() => []),
      ]);
      const d = { wedstrijden, stand, status, clubs };
      zetLogos(clubs);
      try { localStorage.setItem('r1-openbaar', JSON.stringify(d)); } catch { /* opslag vol of uit */ }
      return d;
    } catch (e) {
      const bewaard = (() => { try { return JSON.parse(localStorage.getItem('r1-openbaar')); } catch { return null; } })();
      if (bewaard) { zetLogos(bewaard.clubs); melding('Geen verbinding: dit zijn de laatst geladen gegevens.'); return bewaard; }
      throw e;
    }
  }
  function toonStoring(status) {
    const el = $('#storing');
    const oud = status?.laatst_gelukt && (Date.now() - new Date(status.laatst_gelukt).getTime()) > 36 * 3600e3;
    if (status?.storing || oud) {
      const wanneer = status.laatst_gelukt ? `${kortDatum(status.laatst_gelukt)} ${tijd(status.laatst_gelukt)}` : 'onbekend';
      // Teamleden: kort. Beheerders: met de technische reden.
      el.textContent = isBeheerder()
        ? `${status.storing || 'De gegevens zijn een tijd niet bijgewerkt.'} Laatst bijgewerkt: ${wanneer}.`
        : `Clubsite tijdelijk niet bereikbaar · gegevens van ${wanneer}`;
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
  const logoVan = (naam) => LOGOS[naam] || (naam === ONS ? 'icons/logo-96.png' : null);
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
    const r = $('#kop-rechts'); r.replaceChildren();
    if (!st.sessie) r.append(h('a', { href: '#/inloggen', text: 'Inloggen' }));
  }
  function tekenTabbalk(route) {
    const items = [['#/', 'Team', ICOON.team], ['#/programma', 'Programma', ICOON.programma]];
    if (isTeamlid()) items.push(['#/statistieken', 'Statistieken', ICOON.stats], ['#/meer', 'Meer', ICOON.meer]);
    else items.push(['#/stand', 'Stand', ICOON.stand], ['#/inloggen', 'Inloggen', ICOON.slot]);
    if (isBeheerder()) items.push(['#/beheer', 'Beheer', ICOON.beheer]);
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

    // Beheerder op wedstrijddag (of kort erna): snel naar het invoerscherm
    if (isBeheerder()) {
      const invullen = d.wedstrijden.filter((w) => {
        const t = new Date(w.aftrap).getTime();
        return w.status !== 'afgelast' && t < nu + 12 * 3600e3 && t > nu - 48 * 3600e3;
      }).pop();
      if (invullen) blokken.push(h('a', { class: 'knop', href: `#/beheer/w/${invullen.id}`, text: `Uitslag invullen: ${tegenstander(invullen)}` }));
    }

    if (volgende) {
      const wijThuis = volgende.ruinen_thuis;
      const plek = [volgende.sportpark, volgende.adres, volgende.plaats].filter(Boolean).join(', ');
      blokken.push(kaart({},
        kaartKop('Volgende wedstrijd', `${volgende.soort === 'beker' ? 'Beker' : volgende.soort === 'oefen' ? 'Oefen' : 'Competitie'} · ${wijThuis ? 'thuis' : 'uit'}`),
        volgende.status === 'afgelast' ? h('span', { class: 'etiket rood', text: 'Afgelast' }) : null,
        h('div', { class: 'duel' },
          h('div', { class: 'ploeg' }, embleem(volgende.thuisteam, wijThuis), volgende.thuisteam),
          h('div', { class: 'tijd' }, h('b', { text: volgende.tijd_bekend ? tijd(volgende.aftrap) : '--:--' }), h('span', { class: 'klein', text: dagDatum(volgende.aftrap) })),
          h('div', { class: 'ploeg' }, embleem(volgende.uitteam, !wijThuis), volgende.uitteam)),
        plek ? h('div', { class: 'plek' }, svg(ICOON.plek), h('span', { class: 'groei', text: plek }),
          h('a', { class: 'knop stil klein-knop', href: routeLink(plek), target: '_blank', rel: 'noopener', text: 'Route' })) : null,
        isTeamlid() && volgende.tijd_bekend ? h('p', { class: 'klein', text: `Verzamelen ${tijd(verzameltijd(volgende))}${wijThuis ? '' : ' (vertrek)'}` }) : null,
        isTeamlid() && st.onderdelen.afmelden ? await blokAfmelden(volgende) : null,
      ));
    } else {
      blokken.push(kaart({}, kaartKop('Volgende wedstrijd'), h('p', { class: 'leeg', text: 'Nog geen wedstrijd gepland.' })));
    }

    if (laatste) {
      blokken.push(kaart({}, kaartKop('Laatste uitslag'),
        h('a', { class: 'uitslagregel', href: `#/w/${laatste.id}` }, metLogo(laatste.thuisteam), h('span', { class: 'score', text: `${laatste.goals_thuis} – ${laatste.goals_uit}` }), metLogo(laatste.uitteam, { class: 'rechts' })),
        h('p', { class: 'klein', text: `${dagDatum(laatste.aftrap)} · ${laatste.ruinen_thuis ? 'thuis' : 'uit'}${isTeamlid() ? ' · tik voor details' : ''}` })));
    }

    const competitie = d.stand.filter((s) => !/^Beker/.test(s.poule));
    if (competitie.length) {
      const poule = competitie[0].poule;
      const rijen = competitie.filter((s) => s.poule === poule);
      const i = rijen.findIndex((s) => s.team === ONS);
      const uitsnede = rijen.slice(Math.max(0, i - 2), Math.max(0, i - 2) + 5);
      blokken.push(kaart({}, kaartKop(`Stand ${poule}`, 'automatisch bijgewerkt'), standTabel(isTeamlid() ? uitsnede : rijen.filter((s) => s.team === ONS)),
        vormBolletjes(d.wedstrijden),
        h('a', { href: '#/stand', text: 'Hele stand →', class: 'klein' })));
    }

    if (komend.length > 1) {
      blokken.push(kaart({}, kaartKop('Programma'), komend.slice(1, 4).map((w) =>
        h('div', { class: 'rij' }, h('span', { text: `${kortDatum(w.aftrap)}${w.tijd_bekend ? ' · ' + tijd(w.aftrap) : ''}` }),
          h('b', { text: `${w.ruinen_thuis ? w.uitteam : w.thuisteam} (${w.ruinen_thuis ? 'thuis' : 'uit'})` })))));
    }

    if (isTeamlid()) {
      blokken.push(...await blokkenExtra(volgende, d.wedstrijden));
      blokken.push(blokVerjaardagen());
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
      h('thead', {}, h('tr', {}, h('th', { text: '#' }), h('th', { text: 'Team' }), h('th', { text: 'G' }), h('th', { text: 'DS' }), h('th', { text: 'PT' }))),
      h('tbody', {}, rijen.map((s) => h('tr', { class: s.team === ONS ? 'wij' : null },
        h('td', { text: s.positie }), h('td', {}, metLogo(s.team)), h('td', { text: s.gs }), h('td', { text: s.dv - s.dt }), h('td', { text: s.pt })))));
  }

  async function blokAfmelden(w) {
    const mijn = st.profiel?.speler_id;
    const antwoorden = await vraag(sb.from('afmeldingen').select('speler_id,antwoord').eq('wedstrijd_id', w.id));
    const telling = { ja: 0, nee: 0, misschien: 0 };
    antwoorden.forEach((a) => { telling[a.antwoord]++; });
    const eigen = antwoorden.find((a) => a.speler_id === mijn)?.antwoord;
    const knoppen = ['ja', 'misschien', 'nee'].map((a) => h('button', {
      class: 'chip', 'aria-pressed': eigen === a ? 'true' : 'false', text: { ja: 'Ik ben erbij', nee: 'Kan niet', misschien: 'Misschien' }[a],
      onclick: async () => {
        try {
          await vraag(sb.from('afmeldingen').upsert({ wedstrijd_id: w.id, speler_id: mijn, antwoord: a, bijgewerkt_op: new Date().toISOString() }));
          melding('Opgeslagen'); toon();
        } catch (e) { melding(e.message); }
      },
    }));
    return h('div', {}, mijn ? h('div', { class: 'knoppen' }, knoppen) : h('p', { class: 'klein', text: 'Vraag een beheerder je account aan je spelersnaam te koppelen om je af te melden.' }),
      h('p', { class: 'klein', text: `${telling.ja} erbij · ${telling.misschien} misschien · ${telling.nee} kan niet` }));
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
      h('div', { class: 'knoppen' }, SOORTEN.filter(([, s]) => !s || aanwezig.has(s)).map(([naam, s]) =>
        h('button', { class: 'chip', 'aria-pressed': String(programmaFilter === s), text: naam, onclick: () => { programmaFilter = s; toon(); } }))),
      kaart({}, kaartKop('Komende wedstrijden', 'automatisch bijgewerkt'), komend.length ? komend.map(regel) : h('p', { class: 'leeg', text: 'Geen wedstrijden gepland.' })),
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
        h('span', { class: 'score', text: isGespeeld(w) ? `${w.goals_thuis} – ${w.goals_uit}` : (w.tijd_bekend ? tijd(w.aftrap) : '–') }), metLogo(w.uitteam, { class: 'rechts' })))];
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
    return blokken;
  }

  // ---------- Pagina: Stand ----------
  async function paginaStand() {
    const d = await laadOpenbaar(); toonStoring(d.status);
    const poules = [...new Set(d.stand.map((s) => s.poule))];
    if (!poules.length) return [kaart({}, h('p', { class: 'leeg', text: 'Nog geen stand beschikbaar.' }))];
    return poules.map((p) => kaart({}, kaartKop(p, 'automatisch bijgewerkt'), standTabel(d.stand.filter((s) => s.poule === p)),
      /^Beker/.test(p) ? null : vormBolletjes(d.wedstrijden)));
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
        kaart({}, kaartKop('Records'), recordRegel('Grootste overwinning', grootsteWinst), recordRegel('Grootste nederlaag', grootsteVerlies),
          !grootsteWinst && !grootsteVerlies ? h('p', { class: 'leeg', text: 'Nog geen overwinning of nederlaag.' }) : null));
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
          voorbij(w) || s !== 'open' ? h('span', { class: 'etiket' + etiket[s][0], text: etiket[s][1] }) : null, isBeheerder() ? h('a', { class: 'icoonknop', href: `#/beheer/w/${w.id}`, 'aria-label': 'Personen wijzigen', title: 'Personen wijzigen' }, svg(ICOON.potlood)) : null),
        isBeheerder() && voorbij(w) ? h('div', { class: 'knoppen' },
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
      isBeheerder() ? h('button', { class: 'knop', text: 'Lege plekken eerlijk verdelen', onclick: verdeel }) : null,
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
    const links = [['#/stand', 'Stand', 'Competitie en beker']];
    if (o.koeljoppe) links.push(['#/kratje', '🍺 Kratje bier & 🥨 hapjes', 'Rooster en telling']);
    if (o.statuten) links.push(['#/statuten', 'Statuten', 'De regels en hun prijs']);
    if (o.blakers) links.push(['#/blakers', 'Blakers', 'Openstaand en archief']);
    if (o.verjaardagen) links.push(['#/verjaardagen', 'Verjaardagen', 'Wie is er binnenkort jarig']);
    if (!alsApp()) links.push(['#/app', 'Op je beginscherm', 'Installeer als app']);
    const blokken = [kaart({}, links.map(([href, t, sub]) => h('a', { class: 'rij', href, style: null }, h('span', {}, h('b', { text: t }), h('span', { class: 'sub', text: sub })), h('span', { text: '→' }))))];
    if (o.agenda !== false) blokken.push(await blokAgenda());
    const ik = st.spelers.find((s) => s.id === st.profiel.speler_id);
    let mijnVerjaardag = null;
    if (o.verjaardagen && ik) {
      const [kiezer, waarde] = verjaardagKiezer(ik, 'mijn-vj');
      mijnVerjaardag = h('div', { class: 'vj-eigen' }, h('span', { class: 'veld' }, 'Mijn verjaardag (alleen dag en maand)'), kiezer,
        h('button', { class: 'knop rand', text: 'Verjaardag opslaan', onclick: async () => {
          try { const v = waarde(); await vraag(sb.rpc('zet_mijn_verjaardag', { p_dag: v.dag, p_maand: v.maand })); await laadGebruiker(); melding('Verjaardag opgeslagen'); toon(); }
          catch (e) { melding(e.message); }
        } }));
    }
    blokken.push(kaart({}, kaartKop('Account'), h('p', { class: 'klein', text: `Ingelogd als ${st.profiel.email}${st.profiel.speler_id ? ' · ' + spelerNaam(st.profiel.speler_id) : ''}` }),
      mijnVerjaardag,
      h('button', { class: 'knop stil', text: 'Uitloggen', onclick: uitloggen })));
    return blokken;
  }
  async function blokAgenda() {
    let s = (await vraag(sb.from('agenda_sleutels').select('sleutel').eq('profiel_id', st.profiel.id).maybeSingle()));
    const url = s ? `${C.supabaseUrl}/functions/v1/agenda?k=${s.sleutel}` : null;
    return kaart({}, kaartKop('Agenda-abonnement'),
      h('p', { class: 'klein', text: 'Alle wedstrijden met verzameltijd en adres in je telefoonagenda. Wijzigingen en afgelastingen komen er vanzelf in. Deel deze link niet: hij is persoonlijk.' }),
      url ? [h('a', { class: 'knop', href: url.replace(/^https:/, 'webcal:'), text: 'Toevoegen aan agenda' }),
        h('button', { class: 'knop stil', text: 'Link kopiëren', onclick: async () => { await navigator.clipboard.writeText(url); melding('Link gekopieerd'); } }),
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
  function paginaInloggen() {
    if (isTeamlid()) { location.hash = '#/'; return []; }
    const blokken = [h('h2', { class: 'titel', text: 'Inloggen voor teamleden' }),
      h('p', { class: 'klein', text: 'Geen wachtwoord nodig. Je krijgt een e-mail met een code en een inloglink.' })];
    if (st.sessie && !isTeamlid()) {
      blokken.push(kaart({}, h('p', { class: 'waarschuwing', text: 'Je bent ingelogd, maar je account is (nog) niet goedgekeurd. Vraag hieronder toegang aan of neem contact op met een beheerder.' }),
        h('button', { class: 'knop stil', text: 'Uitloggen', onclick: uitloggen })));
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
    const regels = await vraag(sb.from('statuten').select('*').eq('gearchiveerd', false).order('volgorde'));
    return [kaart({}, kaartKop('Statuten', st.instellingen.blaker_waarde || ''),
      regels.length ? regels.map((r, i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i + 1 }), h('span', { class: 'groei', text: r.tekst }), h('span', { class: 'cijfer', text: r.prijs }))) : h('p', { class: 'leeg', text: 'Nog geen regels.' }),
      isBeheerder() ? h('a', { href: '#/beheer/regels', class: 'klein', text: 'Regels aanpassen →' }) : null)];
  }
  const BLAKER_KLEUR = { open: '', ingelost: ' groen', vervallen: ' grijs' };
  const BLAKER_VOLGENDE = { open: 'ingelost', ingelost: 'vervallen', vervallen: 'open' };
  async function paginaBlakers() {
    if (!isTeamlid()) return paginaInloggen();
    const [blakers, regels] = await Promise.all([vraag(sb.from('blakers').select('*').order('datum', { ascending: false })), vraag(sb.from('statuten').select('*').eq('gearchiveerd', false).order('volgorde'))]);
    const open = blakers.filter((b) => b.status === 'open');
    const perSpeler = {}; open.forEach((b) => { perSpeler[b.speler_id] = (perSpeler[b.speler_id] || 0) + Number(b.prijs); });
    const blokken = [kaart({}, kaartKop('Openstaande blakers', `totaal ${Object.values(perSpeler).reduce((a, b) => a + b, 0)}`),
      Object.keys(perSpeler).length ? Object.entries(perSpeler).sort((a, b) => b[1] - a[1]).map(([id, n]) => h('div', { class: 'rij' }, h('b', { text: spelerNaam(id) }), h('span', { class: 'cijfer', text: n }))) : h('p', { class: 'leeg', text: 'Niets open.' }))];
    blokken.push(kaart({}, kaartKop('Alle blakers'), blakers.length ? blakers.map((b) => h('div', { class: 'rij' },
      h('span', {}, h('b', { text: spelerNaam(b.speler_id) }), h('span', { class: 'sub', text: `${new Date(b.datum).toLocaleDateString('nl-NL')} · ${b.reden}${b.toelichting ? ' · ' + b.toelichting : ''}` })),
      isBeheerder() ? h('button', { class: 'etiket tik' + BLAKER_KLEUR[b.status], 'aria-label': `Status ${b.status}, tik om te wijzigen`, title: 'Tik om de status te wijzigen', text: b.status,
        onclick: async () => { const nieuw = BLAKER_VOLGENDE[b.status]; await vraag(sb.from('blakers').update({ status: nieuw }).eq('id', b.id)); melding(`Blaker ${nieuw}`); toon(); } })
        : h('span', { class: 'etiket' + BLAKER_KLEUR[b.status], text: b.status }))) : h('p', { class: 'leeg', text: 'Nog geen blakers.' })),
      isBeheerder() && blakers.length ? h('p', { class: 'klein', text: 'Tik op het label om te wisselen: open → ingelost → vervallen → open.' }) : null);
    if (isBeheerder() && regels.length) {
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
          melding('Blaker gegeven'); toon();
        } })));
    }
    return blokken;
  }

  // ---------- Beheer ----------
  async function paginaBeheer() {
    if (!isBeheerder()) return paginaInloggen();
    const [wedstrijden, opst, aanvragen] = await Promise.all([
      vraag(sb.from('wedstrijden').select('*').order('aftrap', { ascending: false })),
      vraag(sb.from('opstellingen').select('wedstrijd_id')),
      vraag(sb.from('toegangsaanvragen').select('id').eq('status', 'open')),
    ]);
    const metOpstelling = new Set(opst.map((o) => o.wedstrijd_id));
    const nu = Date.now();
    const teDoen = wedstrijden.filter((w) => w.status === 'gespeeld' && !metOpstelling.has(w.id) && (!st.instellingen.stats_vanaf || w.aftrap.slice(0, 10) >= st.instellingen.stats_vanaf));
    const regel = (w) => h('a', { class: 'rij', href: `#/beheer/w/${w.id}` },
      h('span', {}, h('b', { text: `${w.thuisteam} – ${w.uitteam}` }), h('span', { class: 'sub', text: `${dagDatum(w.aftrap)}${w.status === 'gespeeld' ? ` · ${w.goals_thuis}–${w.goals_uit}` : ''}` })),
      !metOpstelling.has(w.id) && w.status === 'gespeeld' ? h('span', { class: 'etiket rood', text: 'invoeren' }) : h('span', { text: '→' }));
    return [
      teDoen.length ? h('p', { class: 'waarschuwing', text: `${teDoen.length} gespeelde wedstrijd(en) nog niet ingevoerd.` }) : null,
      kaart({}, [['#/beheer/toegang', `Teamleden en toegang${aanvragen.length ? ` (${aanvragen.length} aanvraag)` : ''}`], ['#/beheer/spelers', 'Spelerslijst'], ['#/beheer/opvallend', 'Opvallend'], ['#/beheer/logos', "Clublogo's"], ...(st.onderdelen.koeljoppe ? [['#/kratje', 'Kratje bier & hapjes']] : []), ['#/beheer/regels', 'Regels en onderdelen']]
        .map(([href, t]) => h('a', { class: 'rij', href }, h('b', { text: t }), h('span', { text: '→' })))),
      kaart({}, kaartKop('Gespeeld'), wedstrijden.filter((w) => w.status === 'gespeeld').map(regel)),
      kaart({}, kaartKop('Komend'), wedstrijden.filter((w) => w.status !== 'gespeeld' && new Date(w.aftrap).getTime() > nu - 6 * 3600e3).reverse().map(regel)),
      blokNieuweWedstrijd(),
    ];
  }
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
        const { data: seizoen } = await sb.from('seizoenen').select('id').eq('actief', true).single();
        const aftrap = new Date(`${datum.value}T${tijdVeld.value || '12:00'}:00`);
        await vraag(sb.from('wedstrijden').insert({ seizoen: seizoen.id, soort: soort.value, aftrap: aftrap.toISOString(), tijd_bekend: !!tijdVeld.value,
          thuisteam: wij ? ONS : tegen.value.trim(), uitteam: wij ? tegen.value.trim() : ONS, ruinen_thuis: wij, tegenstander: tegen.value.trim(), bron: 'handmatig' }));
        melding('Wedstrijd toegevoegd'); toon();
      } }));
  }

  async function paginaWedstrijdBeheer(id) {
    if (!isBeheerder()) return paginaInloggen();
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
        handmatig ? h('button', { class: 'knop gevaar', text: 'Wedstrijd verwijderen', onclick: async () => {
          if (!confirm('Deze wedstrijd en alles wat erbij is ingevoerd verwijderen? Dit kan niet ongedaan worden.')) return;
          await vraag(sb.from('wedstrijden').delete().eq('id', id)); location.hash = '#/beheer';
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
      try { await vraag(sb.rpc('bewaar_wedstrijd', { p_id: id, p })); melding('Opgeslagen'); location.hash = '#/beheer'; }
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
    const rol = h('select', { id: 'ui-rol' }, h('option', { value: 'teamlid', text: 'Teamlid' }), h('option', { value: 'beheerder', text: 'Beheerder' }));
    return [
      kaart({}, kaartKop('Toegangsaanvragen'), aanvragen.length ? aanvragen.map((a) => h('div', { class: 'rij' },
        h('span', {}, h('b', { text: a.naam }), h('span', { class: 'sub', text: `${a.email} · ${kortDatum(a.aangevraagd_op)}` })),
        h('span', { class: 'knoppen' }, h('button', { class: 'knop stil', text: 'Goedkeuren', onclick: async () => { if (await beheer({ actie: 'goedkeuren', id: a.id })) toon(); } }),
          h('button', { class: 'knop gevaar', text: 'Afwijzen', onclick: async () => { if (confirm(`Aanvraag van ${a.naam} afwijzen?`) && await beheer({ actie: 'afwijzen', id: a.id })) toon(); } })))) : h('p', { class: 'leeg', text: 'Geen open aanvragen.' })),
      kaart({}, kaartKop('Iemand uitnodigen'), h('label', { class: 'veld', for: 'ui-mail' }, 'E-mailadres', email), h('label', { class: 'veld', for: 'ui-rol' }, 'Rol', rol),
        h('button', { class: 'knop rand', text: 'Uitnodigen', onclick: async () => { if (await beheer({ actie: 'uitnodigen', email: email.value, rol: rol.value })) toon(); } })),
      kaart({}, kaartKop('Accounts'), !ikEigenaar ? h('p', { class: 'klein', text: 'Accounts met het label Eigenaar kunnen alleen door een eigenaar worden aangepast.' }) : null, profielen.map((p) => {
        const beschermd = p.eigenaar && !ikEigenaar;
        const koppel = h('select', { 'aria-label': `Speler voor ${p.email}` }, h('option', { value: '', text: 'Geen speler' }), st.spelers.map((s) => h('option', { value: s.id, text: s.naam, selected: s.id === p.speler_id })));
        koppel.addEventListener('change', async () => { await vraag(sb.from('profielen').update({ speler_id: koppel.value || null }).eq('id', p.id)); melding('Gekoppeld'); toon(); });
        const rolKeuze = h('select', { 'aria-label': `Rol van ${p.email}`, disabled: beschermd || null }, ['teamlid', 'beheerder'].map((r) => h('option', { value: r, text: r, selected: r === p.rol })));
        rolKeuze.addEventListener('change', async () => { try { await vraag(sb.from('profielen').update({ rol: rolKeuze.value }).eq('id', p.id)); melding('Rol gewijzigd'); } catch (e) { melding(e.message); } toon(); });
        const actief = p.status === 'actief';
        const kop = h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: p.email }),
            h('span', { class: 'sub', text: [p.rol, p.speler_id ? spelerNaam(p.speler_id) : null].filter(Boolean).join(' · ') })),
          p.eigenaar ? h('span', { class: 'etiket goud', text: 'Eigenaar' }) : null,
          !actief ? h('span', { class: 'etiket rood', text: 'geen toegang' }) : null,
          icoonKnop(ICOON.potlood, `Account ${p.email} bewerken`, () => { open.account = open.account === p.id ? null : p.id; toon(); }));
        if (open.account !== p.id) return kop;
        return h('div', { class: 'kaart bewerk', style: null }, kop,
          h('div', { class: 'raster2' }, h('label', { class: 'veld' }, 'Speler', koppel), h('label', { class: 'veld' }, 'Rol', rolKeuze)),
          h('div', { class: 'knoppen' },
            actief && p.id !== st.profiel.id && !beschermd ? h('button', { class: 'knop gevaar', text: 'Toegang intrekken', onclick: async () => {
              if (confirm(`Toegang van ${p.email} intrekken? Je kunt dit later terugzetten met 'Toegang herstellen'.`) && await beheer({ actie: 'intrekken', id: p.id })) toon(); } }) : null,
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
        icoonKnop(ICOON.prullen, 'Verwijderen', async () => { if (!confirm(`'${o.onderwerp}' verwijderen?`)) return; await vraag(sb.from('opvallend').delete().eq('id', o.id)); toon(); }))) : h('p', { class: 'leeg', text: 'Nog niets.' })),
      kaart({}, kaartKop('Toevoegen'), h('label', { class: 'veld', for: 'op-soort' }, 'Soort', soort), h('label', { class: 'veld', for: 'op-onderwerp' }, 'Naam of onderwerp', onderwerp),
        h('label', { class: 'veld', for: 'op-tekst' }, 'Wat er opviel', tekst),
        h('button', { class: 'knop rand', text: 'Toevoegen', onclick: async () => {
          if (!onderwerp.value.trim() || !tekst.value.trim()) return;
          const { data: seizoen } = await sb.from('seizoenen').select('id').eq('actief', true).single();
          await vraag(sb.from('opvallend').insert({ seizoen: seizoen.id, soort: soort.value, onderwerp: onderwerp.value.trim(), tekst: tekst.value.trim(), volgorde: items.length + 1 })); toon();
        } })),
    ];
  }

  async function paginaRegels() {
    if (!isBeheerder()) return paginaInloggen();
    const [regels, wijzigingen] = await Promise.all([
      vraag(sb.from('statuten').select('*').order('gearchiveerd').order('volgorde')),
      vraag(sb.from('wijzigingen').select('*').order('op', { ascending: false }).limit(8)),
    ]);
    const zetInstelling = async (sleutel, waarde) => { await vraag(sb.from('instellingen').upsert({ sleutel, waarde })); await laadGebruiker(); melding('Opgeslagen'); toon(); };
    const onderdelen = [['agenda', 'Agenda-abonnement'], ['afmelden', 'Afmelden'], ['rijschema', 'Rijschema'], ['kantine', 'Kantinedienst'], ['koeljoppe', 'Kratje bier & hapjes'], ['blakers', 'Blakers'], ['statuten', 'Statuten'], ['verjaardagen', 'Verjaardagen'], ['verjaardagen_agenda', 'Verjaardagen in agenda-abonnement']];
    const getal = (sleutel, label) => {
      const el = h('input', { type: 'number', min: 0, max: 300, value: st.instellingen[sleutel] ?? '', id: 'i-' + sleutel });
      el.addEventListener('change', () => zetInstelling(sleutel, Number(el.value)));
      return h('label', { class: 'veld', for: 'i-' + sleutel }, label, el);
    };
    const tekstInstelling = (sleutel, label) => {
      const el = h('input', { type: 'text', maxlength: 120, value: st.instellingen[sleutel] ?? '', id: 'i-' + sleutel });
      el.addEventListener('change', () => zetInstelling(sleutel, el.value));
      return h('label', { class: 'veld', for: 'i-' + sleutel }, label, el);
    };
    const nieuweTekst = h('input', { type: 'text', id: 'r-tekst', maxlength: 300 });
    const nieuwePrijs = h('input', { type: 'number', id: 'r-prijs', min: 0, step: '0.5', value: 1 });
    const effectief = h('select', { id: 'i-eff' }, h('option', { value: 'goals_assists', text: 'Goals + assists per wedstrijd', selected: st.instellingen.meest_effectief !== 'goals' }), h('option', { value: 'goals', text: 'Alleen goals per wedstrijd', selected: st.instellingen.meest_effectief === 'goals' }));
    effectief.addEventListener('change', () => zetInstelling('meest_effectief', effectief.value));
    const vanaf = h('input', { type: 'date', id: 'i-vanaf', value: st.instellingen.stats_vanaf || '' });
    vanaf.addEventListener('change', () => zetInstelling('stats_vanaf', vanaf.value || null));
    return [
      kaart({}, kaartKop('Onderdelen'), onderdelen.map(([k, label]) => {
        const aan = !!st.onderdelen[k];
        return h('div', { class: 'rij' }, h('b', { text: label }), h('button', { class: 'schakel', role: 'switch', 'aria-checked': String(aan), 'aria-label': label,
          onclick: () => zetInstelling('onderdelen', { ...st.onderdelen, [k]: !aan }) }, h('span')));
      })),
      kaart({}, kaartKop('Statuten'), tekstInstelling('blaker_waarde', 'Waarde van een blaker'),
        regels.map((r) => {
          if (open.regel !== r.id) {
            return h('div', { class: 'rij' + (r.gearchiveerd ? ' gedimd' : '') }, h('span', { class: 'groei' }, h('b', { text: r.tekst }),
              r.gearchiveerd ? h('span', { class: 'sub', text: 'gearchiveerd' }) : null), h('span', { class: 'cijfer', text: r.prijs }),
              icoonKnop(ICOON.potlood, 'Regel bewerken', () => { open.regel = r.id; toon(); }));
          }
          const t = h('input', { type: 'text', value: r.tekst, maxlength: 300, 'aria-label': 'Regel' });
          const pr = h('input', { type: 'number', value: r.prijs, min: 0, step: '0.5', 'aria-label': 'Prijs', style: null });
          const vg = h('input', { type: 'number', value: r.volgorde, 'aria-label': 'Volgorde' });
          return h('div', { class: 'kaart bewerk', style: null }, r.gearchiveerd ? h('span', { class: 'etiket', text: 'gearchiveerd' }) : null,
            h('label', { class: 'veld' }, 'Regel', t),
            h('div', { class: 'raster2' }, h('label', { class: 'veld' }, 'Prijs', pr), h('label', { class: 'veld' }, 'Volgorde', vg)),
            h('div', { class: 'knoppen' },
              h('button', { class: 'knop', text: 'Opslaan', onclick: async () => { await vraag(sb.from('statuten').update({ tekst: t.value, prijs: Number(pr.value), volgorde: Number(vg.value), geldig_vanaf: new Date().toISOString().slice(0, 10) }).eq('id', r.id)); open.regel = null; melding('Regel opgeslagen'); toon(); } }),
              h('button', { class: 'knop stil', text: 'Annuleren', onclick: () => { open.regel = null; toon(); } }),
              h('button', { class: 'knop gevaar', text: r.gearchiveerd ? 'Terugzetten' : 'Archiveren', onclick: async () => { await vraag(sb.from('statuten').update({ gearchiveerd: !r.gearchiveerd }).eq('id', r.id)); open.regel = null; toon(); } })));
        }),
        h('label', { class: 'veld', for: 'r-tekst' }, 'Nieuwe regel', nieuweTekst), h('label', { class: 'veld', for: 'r-prijs' }, 'Prijs', nieuwePrijs),
        h('button', { class: 'knop rand', text: '+ Regel toevoegen', onclick: async () => {
          if (!nieuweTekst.value.trim()) return;
          await vraag(sb.from('statuten').insert({ tekst: nieuweTekst.value.trim(), prijs: Number(nieuwePrijs.value), volgorde: regels.length + 1 })); toon();
        } }),
        h('p', { class: 'klein', text: 'Een gewijzigde of gearchiveerde regel verandert niets aan blakers die al gegeven zijn.' })),
      kaart({}, kaartKop('Rekenregels en tijden'), h('div', { class: 'raster2' }, getal('verzamelen_thuis_min', 'Verzamelen thuis (min)'), getal('verzamelen_uit_min', 'Verzamelen uit (min)'),
        getal('autos_per_uitwedstrijd', 'Auto\'s per uitwedstrijd'), getal('min_wedstrijden_ranglijst', 'Min. wedstrijden ranglijst'),
        getal('kratje_per_wedstrijd', 'Kratje bier / hapjes: personen per wedstrijd')),
        h('label', { class: 'veld', for: 'i-eff' }, 'Meest effectief telt', effectief), h('label', { class: 'veld', for: 'i-vanaf' }, 'Statistieken tellen vanaf', vanaf),
        tekstInstelling('kantine_melding', 'Melding bij kantine (bijv. geen diensten meer)')),
      kaart({}, kaartKop('Laatste wijzigingen'), wijzigingen.map((x) => h('p', { class: 'klein', text: `${kortDatum(x.op)} ${tijd(x.op)} · ${x.tabel} · ${{ INSERT: 'toegevoegd', UPDATE: 'gewijzigd', DELETE: 'verwijderd' }[x.actie]}${x.door ? '' : ' (automatisch)'}` }))),
      kaart({}, kaartKop('Back-up'), h('p', { class: 'klein', text: 'Download alle gegevens als bestand. Bewaar het op een veilige plek: er staan namen in.' }),
        h('button', { class: 'knop stil', text: 'Back-up downloaden', onclick: backup })),
    ];
  }
  async function backup() {
    const tabellen = ['seizoenen', 'wedstrijden', 'stand', 'spelers', 'opstellingen', 'doelpunten', 'kaarten', 'wedstrijdrollen', 'kratje', 'taakrooster', 'opvallend', 'afmeldingen', 'statuten', 'vrijstellingen', 'blakers', 'instellingen', 'profielen', 'uitnodigingen', 'toegangsaanvragen'];
    const uit = { gemaakt_op: new Date().toISOString() };
    for (const t of tabellen) uit[t] = await vraag(sb.from(t).select('*'));
    const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(uit, null, 1)], { type: 'application/json' })), download: `ruinen1-backup-${uit.gemaakt_op.slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
  }

  // ---------- Router ----------
  const ROUTES = [
    [/^$/, paginaTeam, 'Ruinen 1'], [/^programma$/, paginaProgramma, 'Programma'], [/^stand$/, paginaStand, 'Stand'],
    [/^statistieken$/, paginaStatistieken, 'Statistieken'], [/^meer$/, paginaMeer, 'Meer'], [/^app$/, paginaApp, 'Op je beginscherm'],
    [/^inloggen$/, paginaInloggen, 'Inloggen'], [/^statuten$/, paginaStatuten, 'Statuten'], [/^kratje$/, paginaKratje, 'Kratje bier & hapjes'], [/^blakers$/, paginaBlakers, 'Blakers'], [/^verjaardagen$/, paginaVerjaardagen, 'Verjaardagen'],
    [/^w\/([0-9a-f-]{36})$/, paginaWedstrijd, 'Wedstrijd'], [/^beheer$/, paginaBeheer, 'Beheer'], [/^beheer\/w\/([0-9a-f-]{36})$/, paginaWedstrijdBeheer, 'Wedstrijd invoeren'],
    [/^beheer\/spelers$/, paginaSpelers, 'Spelerslijst'], [/^beheer\/toegang$/, paginaToegang, 'Toegang'],
    [/^beheer\/opvallend$/, paginaOpvallend, 'Opvallend'], [/^beheer[/]logos$/, paginaLogos, "Clublogo's"], [/^beheer\/regels$/, paginaRegels, 'Regels en onderdelen'],
  ];
  let bezig = 0;
  async function toon() {
    const nr = ++bezig;
    const route = location.hash.replace(/^#\/?/, '');
    const gevonden = ROUTES.find(([re]) => re.test(route)) || ROUTES[0];
    const [re, pagina, titel] = gevonden;
    const arg = route.match(re)?.[1];
    tekenKop(route.startsWith('beheer') ? 'Beheer' : (route ? 'Ruinen 1' : 'VV Ruinen · seizoen 26/27'), titel);
    tekenTabbalk(route);
    const main = $('#inhoud');
    try {
      const blokken = await pagina(arg);
      if (nr !== bezig) return;
      main.replaceChildren(...[blokken].flat(Infinity).filter(Boolean));
    } catch (e) {
      if (nr !== bezig) return;
      main.replaceChildren(kaart({}, h('p', { class: 'waarschuwing', text: 'Er ging iets mis bij het laden. Probeer het opnieuw.' }), h('p', { class: 'klein', text: e.message })));
    }
    document.title = titel === 'Ruinen 1' ? 'Ruinen 1' : `${titel} · Ruinen 1`;
  }

  async function start() {
    await laadGebruiker().catch(() => {});
    await toon();
  }
  window.addEventListener('hashchange', () => { toon(); window.scrollTo(0, 0); });
  sb.auth.onAuthStateChange((gebeurtenis) => { if (gebeurtenis === 'SIGNED_IN' || gebeurtenis === 'SIGNED_OUT') setTimeout(start, 0); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  start();
})();
