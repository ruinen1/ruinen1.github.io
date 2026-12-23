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
  const BASIS = document.documentElement.dataset.basis || '';
  const ICOON = {
    team: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    programma: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
    stand: 'M4 6h16M4 12h16M4 18h10',
    stats: 'M5 20V10M12 20V4M19 20v-7',
    meer: 'M4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M10.4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M16.8 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0',
    regels: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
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
  // Datum als 'jjjj-mm-dd' in Nederlandse tijd, en het aantal kalenderdagen tussen twee momenten
  const lokaal = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
  // ---------- Verjaardagen (alleen dag en maand) ----------
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const verjaardagTekst = (s) => `${s.verjaardag_dag} ${MAANDEN[s.verjaardag_maand - 1]}`;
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
      await Promise.all([laadTeBeoordelen(), laadBerichten()]);
    } else {
      st.instellingen = {}; st.onderdelen = {}; st.spelers = [];
    }
  }
  async function laadTeBeoordelen() {
    const rij = isTeamlid() ? (await vraag(sb.from('blaker_indieningen').select('id,foto_pad,speler_id').eq('status', 'ingediend')).catch(() => [])) : [];
    st.openIndieningen = new Set(rij.map((x) => x.foto_pad || x.id)).size;   // één foto = één indiening
    st.leiders = isCommissie() ? Number(await vraag(sb.rpc('aantal_commissieleiders')).catch(() => 2)) : 2;
    st.teBeoordelen = isCommissie() ? new Set(rij.filter((x) => enigeLeider() || x.speler_id !== st.profiel?.speler_id).map((x) => x.foto_pad || x.id)).size : 0;
  }
  // Is er maar één commissieleider? Dan mag die (zichtbaar) zijn eigen zaken afhandelen.
  const enigeLeider = () => isCommissie() && st.leiders === 1;
  async function laadBerichten() {
    st.berichten = await vraag(sb.from('berichten').select('*').order('op', { ascending: false }).limit(40)).catch(() => []);
  }
  const gelezenTot = () => { try { return localStorage.getItem('r1-gelezen') || ''; } catch { return ''; } };
  const ongelezen = () => (st.berichten || []).filter((b) => b.op > gelezenTot()).length;
  // Dubbelingen: 'Jan de Vries' lijkt op 'jan  de vries' of 'Jan de Vries.'
  const kaal = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const lijktOp = (a, b) => kaal(a) === kaal(b) || (kaal(a).length > 3 && kaal(b).length > 3 && (kaal(a).startsWith(kaal(b)) || kaal(b).startsWith(kaal(a))));
  const spelerNaam = (id) => st.spelers.find((s) => s.id === id)?.naam ?? 'Onbekend';

  // ---------- Kop en tabbalk ----------
  function tekenKop(boven, titel) {
    $('#kop-boven').textContent = boven || 'VV Ruinen';
    $('#kop-titel').textContent = titel || ONS;
    const rechts = [];
    if (isTeamlid()) {
      const n = ongelezen();
      rechts.push(h('a', { class: 'kopknop', href: '#/berichten', 'aria-label': n ? `Meldingen, ${n} nieuw` : 'Meldingen', title: 'Meldingen' }, svg(ICOON.bel), n ? h('span', { class: 'teller', text: n > 9 ? '9+' : n }) : null));
    }
    if (isTeamlid() && st.online) rechts.unshift(h('span', { class: 'online', id: 'online', title: 'Nu in de app', 'aria-label': `${st.online} nu online` }, h('span', { class: 'stip groen', 'aria-hidden': 'true' }), h('span', { text: `${st.online} online` })));
    $('#kop-rechts').replaceChildren(...rechts);
  }
  function tekenTabbalk(route) {
    const items = isTeamlid() ? [['#/', 'Stand', ICOON.stand], ['#/indienen', 'Indienen', ICOON.camera],
      ['#/indieningen', isCommissie() ? 'Beoordelen' : 'Indieningen', ICOON.vink, isCommissie() ? st.teBeoordelen : st.openIndieningen], ['#/statuten', 'Regels', ICOON.regels]]
      : [['#/inloggen', 'Inloggen', ICOON.slot]];
    if (isTeamlid()) items.push(['#/meer', 'Meer', ICOON.meer]);
    const nav = $('#tabbalk'); nav.replaceChildren();
    for (const [href, label, icoon, n] of items) {
      const actief = items.length === 1 || (href === '#/' ? route === '' : route.startsWith(href.slice(2)));
      nav.append(h('a', { href, 'aria-current': actief ? 'page' : null, class: 'tabmetteller' }, svg(icoon), label, n ? h('span', { class: 'teller', text: n }) : null));
    }
  }

  function redenVeld(opslaan, huidig) {
    const veld = h('input', { type: 'text', maxlength: 200, placeholder: 'Reden (optioneel)', title: 'Alleen jij en de beheerders zien de reden', value: huidig || '', 'aria-label': 'Reden' });
    return h('div', { class: 'reden' }, veld, h('button', { class: 'knop stil klein-knop', text: 'Bewaar', onclick: async () => { try { await opslaan(veld.value.trim()); melding('Reden bewaard'); } catch (e) { melding(e.message); } } }));
  }
  const WEEKDAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
  // ---------- Pushmeldingen ----------
  // [sleutel, label, uitleg, groep]; groep bepaalt voor wie de schakelaar zichtbaar is
  const SOORTEN_MELDING = [
    ['blaker_nieuw', '🍺 Nieuwe blakers', 'wie er een blaker krijgt'],
    ['inlossen', '📸 Inlossingen', 'foto ingediend, goed- of afgekeurd'],
    ['bezwaar', '⚖️ Bezwaren', 'nieuw bezwaar en de beslissing'],
    ['wijziging', '✏️ Wijzigingen door de commissie', 'status aangepast of blaker verwijderd'],
    ['verjaardag', '🎂 Verjaardagen', 'wie er jarig is, verjaardag gewijzigd'],
    ['koning', '👑 Inloskoning', 'als iemand de kroon pakt'],
    ['regels', '📜 Regels en seizoen', 'regel gewijzigd, regel van de week/maand, seizoen afgesloten'],
    ['overzicht', '📊 Weekoverzicht', 'zondagavond'],
    ['herinnering', '⏰ Herinneringen', 'je eigen open blakers, verjaardag invullen', 'jij'],
    ['beveiliging', '🔐 Inloggen met je wachtwoord', 'seintje als er met jouw wachtwoord wordt ingelogd (aanrader: laat aan)', 'jij'],
    ['toegang', '👤 Toegangsaanvragen', 'iemand vraagt toegang tot de app; goedkeuren kan vanuit de melding', 'beheer'],
  ];
  const MELDINGGROEPEN = [['', 'Voor het hele team', 'Iedereen in het team krijgt deze, zodat alles zichtbaar is.'], ['jij', 'Alleen over jou', ''], ['beheer', 'Alleen voor beheerders', '']];
  const mijnSoorten = () => SOORTEN_MELDING.filter(([, , , g]) => g !== 'beheer' || isBeheerder());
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
      return kaart({}, kop, h('p', { class: 'klein', text: 'Krijg een seintje bij een nieuwe blaker, een indiening, een bezwaar en de beslissing erover. Per telefoon aan te zetten.' }),
        h('p', { class: 'klein uitleg', text: 'Te veel meldingen? Na het aanzetten kies je zelf per soort welke je wilt krijgen; de rest blijft gewoon in de lijst in de app staan.' }),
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
    const lijst = mijnSoorten();
    const aantalAan = lijst.filter(([k]) => rij.soorten.includes(k)).length;
    const alles = async (aan) => { try { await vraag(sb.from('push_abonnementen').update({ soorten: aan ? SOORTEN_MELDING.map(([k]) => k) : [] }).eq('endpoint', rij.endpoint)); toon(); } catch (e) { melding(e.message); } };
    return kaart({}, kop, h('p', { class: 'status-goed', text: '✅ Meldingen staan aan op dit apparaat' }),
      h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: 'Welke meldingen wil je?' }), h('span', { class: 'sub', text: `${aantalAan} van ${lijst.length} aan · alles blijft ook in de lijst in de app staan` })),
        h('button', { class: 'linkknop', type: 'button', text: aantalAan === lijst.length ? 'Alles uit' : 'Alles aan', onclick: () => alles(aantalAan !== lijst.length) })),
      MELDINGGROEPEN.map(([g, titel, uitleg]) => {
        const items = lijst.filter(([, , , gg]) => (gg || '') === g);
        if (!items.length) return null;
        return [h('h3', { class: 'label meldinggroep', text: titel }), uitleg ? h('p', { class: 'klein uitleg', text: uitleg }) : null,
          items.map(([k, label, sub]) => h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('span', { class: 'klein-tekst', text: label }), h('span', { class: 'sub', text: sub })),
            h('button', { class: 'schakel', role: 'switch', 'aria-checked': String(rij.soorten.includes(k)), 'aria-label': label, onclick: () => zet(k) }, h('span'))))];
      }),
      h('div', { class: 'knoppen' },
        h('button', { class: 'knop stil klein-knop', text: 'Stuur testmelding', onclick: async () => {
          const { data, error } = await sb.functions.invoke('meldingen', { body: { actie: 'test' } });
          melding(error ? 'Test mislukt: ' + error.message : data?.verstuurd ? 'Testmelding verstuurd' : 'Geen telefoon gevonden om naar te sturen');
        } }),
        h('button', { class: 'knop stil klein-knop', text: 'Uitzetten', onclick: async () => {
          try { await vraag(sb.from('push_abonnementen').delete().eq('endpoint', rij.endpoint)); await sub.unsubscribe(); try { localStorage.removeItem('r1-push'); } catch { /* */ } melding('Meldingen uitgezet'); toon(); } catch (e) { melding(e.message); }
        } })));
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
  // Inloggen in stappen: eerst je e-mailadres; daarna wachtwoord, code per mail of toegang aanvragen
  let inlogEmail = '';                 // code is verstuurd naar dit adres
  let inlog = { email: null, status: null, wachtwoord: false, code: false };
  const nieuwInlog = () => { inlog = { email: inlog.email, status: null, wachtwoord: false, code: false }; inlogEmail = ''; toon(); };
  async function stuurCode(knop) {
    if (knop) knop.disabled = true;
    const { error } = await sb.auth.signInWithOtp({ email: inlog.email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
    if (knop) knop.disabled = false;
    if (error) {
      const teVaak = error.status === 429 || /rate limit|security purposes|seconds/i.test(error.message);
      melding(teVaak ? 'Je hebt net al een e-mail gekregen. Kijk in je inbox (en spam) of wacht een paar minuten.' : 'Versturen lukte niet. Probeer het later opnieuw.');
      if (!teVaak) return;
    }
    inlogEmail = inlog.email; toon();
  }
  function paginaInloggen() {
    if (isTeamlid()) { location.hash = '#/'; return []; }
    if (inlog.email === null) inlog.email = lees('r1-email') || '';
    const blokken = [h('h2', { class: 'titel', text: 'Inloggen' })];
    if (st.sessie && !isTeamlid()) {
      blokken.push(kaart({ class: 'inlog' }, h('p', { class: 'waarschuwing', text: 'Je bent ingelogd, maar je account is (nog) niet goedgekeurd. Een beheerder moet je eerst toegang geven.' }),
        h('button', { class: 'knop stil', text: 'Uitloggen', onclick: uitloggen })));
      return blokken;
    }
    const anderAdres = h('button', { class: 'linkknop', type: 'button', text: 'Ander e-mailadres', onclick: () => { inlog.email = ''; nieuwInlog(); } });
    const adresRij = h('div', { class: 'rij inlog-adres' }, h('span', { class: 'groei' }, h('span', { class: 'sub', text: 'E-mailadres' }), h('b', { text: inlog.email })), anderAdres);

    // Stap 3: code uit de mail invullen
    if (inlogEmail) {
      const code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 12, id: 'code' });
      setTimeout(() => code.focus(), 50);
      blokken.push(kaart({ class: 'accent inlog' }, adresRij, h('h3', { class: 'label', text: 'Check je mail' }),
        h('p', { class: 'klein', text: 'Je hebt een e-mail met een code en een inlogknop. De knop werkt alleen in deze browser; lees je je mail ergens anders, typ dan de code over. Gebruik altijd de nieuwste mail.' }),
        h('form', { onsubmit: async (e) => {
          e.preventDefault();
          let gelukt = false;
          for (const type of ['email', 'magiclink', 'invite']) {
            const { error } = await sb.auth.verifyOtp({ email: inlogEmail, token: code.value.replace(/\D/g, ''), type });
            if (!error) { gelukt = true; break; }
          }
          if (!gelukt) { melding('Die code klopt niet of is verlopen. Gebruik de code uit de nieuwste mail.'); return; }
          inlogEmail = ''; location.hash = '#/'; await start();
        } }, h('label', { class: 'veld', for: 'code' }, 'Code uit de e-mail', code), h('button', { class: 'knop', type: 'submit', text: 'Inloggen' })),
        h('button', { class: 'linkknop', type: 'button', text: 'Geen mail gekregen? Opnieuw sturen', onclick: (e) => stuurCode(e.target) })));
      return blokken;
    }

    // Stap 1: alleen het e-mailadres
    if (!inlog.status) {
      const email = h('input', { type: 'email', autocomplete: 'username email', required: true, id: 'email', placeholder: 'naam@voorbeeld.nl', value: inlog.email });
      setTimeout(() => email.focus(), 50);
      blokken.push(kaart({ class: 'inlog' }, h('form', { onsubmit: async (e) => {
        e.preventDefault();
        const knop = e.target.querySelector('button'); knop.disabled = true;
        try {
          const r = await vraag(sb.rpc('inlog_check', { p_email: email.value }));
          inlog = { email: email.value.trim().toLowerCase(), status: r.status, wachtwoord: !!r.wachtwoord, code: !r.wachtwoord };
          bewaar('r1-email', inlog.email);
          toon();
        } catch (err) { knop.disabled = false; melding(nlFout(err.message)); }
      } }, h('label', { class: 'veld', for: 'email' }, 'Je e-mailadres', email), h('button', { class: 'knop', type: 'submit', text: 'Verder' }))),
        h('p', { class: 'klein uitleg', text: 'Alleen voor teamleden van Ruinen 1. Nog geen account? Vul je e-mailadres in, dan kun je toegang aanvragen.' }));
      return blokken;
    }

    // Stap 2a: account bestaat → wachtwoord (of een code per mail)
    if (inlog.status === 'account') {
      const ww = h('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'wachtwoord', maxlength: 72 });
      const verborgenNaam = h('input', { type: 'email', autocomplete: 'username', value: inlog.email, hidden: true, 'aria-hidden': 'true', tabindex: -1 });
      const metWachtwoord = !inlog.code;
      if (metWachtwoord) setTimeout(() => ww.focus(), 50);
      blokken.push(kaart({ class: 'inlog' }, adresRij,
        metWachtwoord ? h('form', { onsubmit: async (e) => {
          e.preventDefault();
          const knop = e.target.querySelector('button[type=submit]'); knop.disabled = true;
          const { error } = await sb.auth.signInWithPassword({ email: inlog.email, password: ww.value });
          knop.disabled = false;
          if (error) {
            melding(error.status === 429 || /rate limit|too many/i.test(error.message) ? 'Te vaak geprobeerd. Wacht even, of log in met een code per mail.' : 'Dat wachtwoord klopt niet. Vergeten? Log in met een code per mail.');
            ww.select(); return;
          }
          location.hash = '#/'; await start();
        } }, verborgenNaam, h('label', { class: 'veld', for: 'wachtwoord' }, 'Wachtwoord', ww), h('button', { class: 'knop', type: 'submit', text: 'Inloggen' }),
          h('button', { class: 'linkknop', type: 'button', text: 'Wachtwoord vergeten of liever een code per mail?', onclick: () => { inlog.code = true; toon(); } }))
        : [h('p', { class: 'klein', text: inlog.wachtwoord ? 'We sturen je een e-mail met een code en een inlogknop.' : 'Je hebt nog geen wachtwoord. We sturen je een e-mail met een code en een inlogknop. Daarna kun je bij Mijn instellingen een wachtwoord instellen.' }),
          h('button', { class: 'knop', type: 'button', text: '✉️ Stuur inlogcode', onclick: (e) => stuurCode(e.target) }),
          inlog.wachtwoord ? h('button', { class: 'linkknop', type: 'button', text: 'Toch met wachtwoord', onclick: () => { inlog.code = false; toon(); } }) : null]));
      return blokken;
    }

    // Stap 2b: al aangevraagd
    if (inlog.status === 'aangevraagd') {
      blokken.push(kaart({ class: 'accent inlog' }, adresRij, h('p', { class: 'status-let', text: '⏳ Je aanvraag is binnen' }),
        h('p', { class: 'klein', text: 'Een beheerder van Ruinen 1 moet hem nog goedkeuren. Daarna krijg je een e-mail en kun je hier inloggen.' })));
      return blokken;
    }

    // Stap 2c: onbekend adres → toegang aanvragen
    const naam = h('input', { type: 'text', autocomplete: 'name', id: 'aanvraag-naam', required: true, maxlength: 80 });
    setTimeout(() => naam.focus(), 50);
    blokken.push(kaart({ class: 'inlog' }, adresRij,
      h('p', { class: 'klein', text: 'Dit e-mailadres heeft nog geen toegang. Klopt het adres? Vraag dan toegang aan; een beheerder van Ruinen 1 keurt het goed en je krijgt daarna een e-mail.' }),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        const knop = e.target.querySelector('button'); knop.disabled = true;
        try { await vraag(sb.rpc('vraag_toegang', { p_email: inlog.email, p_naam: naam.value })); inlog.status = 'aangevraagd'; melding('Aanvraag verstuurd'); toon(); }
        catch (err) { knop.disabled = false; melding(err.message); }
      } }, h('label', { class: 'veld', for: 'aanvraag-naam' }, 'Je naam', naam), h('button', { class: 'knop', type: 'submit', text: 'Toegang aanvragen' }))));
    return blokken;
  }

  // ---------- Pagina's: Statuten en Blakers ----------
  async function paginaStatuten() {
    if (!isTeamlid()) return paginaInloggen();
    const alle = await vraag(sb.from('statuten').select('*').order('gearchiveerd').order('volgorde'));
    const regels = alle.filter((r) => !r.gearchiveerd);
    if (isCommissie()) return [blokStatutenBewerken(alle), st.instellingen.blakers_commissie_tekst ? h('p', { class: 'klein uitleg', text: st.instellingen.blakers_commissie_tekst }) : null];
    return [kaart({}, kaartKop('Statuten', st.instellingen.blaker_waarde || ''),
      regels.length ? regels.map((r, i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i + 1 }), h('span', { class: 'groei' }, h('span', { text: r.tekst }), regelHistorie(r)), h('span', { class: 'cijfer', text: r.prijs }))) : h('p', { class: 'leeg', text: 'Nog geen regels.' }),
      alle.some((r) => r.gearchiveerd) ? h('details', { class: 'uitklap' }, h('summary', { text: 'Geschrapte regels' }), alle.filter((r) => r.gearchiveerd).map((r) => h('div', { class: 'rij gedimd' }, h('span', { class: 'groei' }, h('span', { text: r.tekst }), regelHistorie(r)), h('span', { class: 'cijfer', text: r.prijs })))) : null,
      st.instellingen.blakers_commissie_tekst ? h('p', { class: 'klein', text: st.instellingen.blakers_commissie_tekst }) : null,
      null)];
  }
  // Wanneer een regel voor het laatst is gewijzigd, door wie, en hoe hij eerst was
  const regelHistorie = (r) => (r.gewijzigd_op ? h('span', { class: 'sub', text: `${r.gearchiveerd ? 'geschrapt' : r.vorige_tekst != null ? 'aangepast' : 'toegevoegd'} ${KORT(r.gewijzigd_op)}${r.gewijzigd_door ? ' door ' + r.gewijzigd_door : ''}${r.vorige_tekst != null && (r.vorige_tekst !== r.tekst || Number(r.vorige_prijs) !== Number(r.prijs)) ? ` · was: ${r.vorige_tekst} (${r.vorige_prijs})` : ''}` }) : null);
  // Regels (statuten) bewerken: alleen de commissieleider, in de blakers-omgeving
  function blokStatutenBewerken(regels) {
    const nieuweTekst = h('input', { type: 'text', id: 'r-tekst', maxlength: 300 });
    const nieuwePrijs = h('input', { type: 'number', id: 'r-prijs', min: 0, step: '0.5', value: 1 });
    return kaart({}, kaartKop('Regels beheren', 'commissieleider'),
        regels.map((r) => {
        if (open.regel !== r.id) {
          return h('div', { class: 'rij' + (r.gearchiveerd ? ' gedimd' : '') }, h('span', { class: 'groei' }, h('b', { text: r.tekst }),
            r.gearchiveerd ? h('span', { class: 'sub', text: 'gearchiveerd' }) : null, regelHistorie(r)), h('span', { class: 'cijfer', text: r.prijs }),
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
  // ---------- Plezier: inloskoning, badges, dagen open, regel van de week/maand ----------
  const DAG = 864e5;
  const ingelostDatum = (b) => (b.ingelost_op ? lokaal(b.ingelost_op) : b.datum);
  const dagenOpen = (b) => Math.max(0, Math.round((Date.parse(lokaal(Date.now())) - Date.parse(b.aangemaakt_op ? lokaal(b.aangemaakt_op) : b.datum)) / DAG));
  const dagenTekst = (d) => (d === 0 ? 'vandaag gekregen' : d === 1 ? 'sinds gisteren' : `${d} dagen open`);
  const openLabel = (b) => { const d = dagenOpen(b); return h('span', { class: 'dagen-open' + (d >= 14 ? ' rood' : d >= 7 ? ' oranje' : ''), text: dagenTekst(d) }); };
  const duur = (ms) => { const u = Math.max(1, Math.round(ms / 36e5)); return u < 48 ? `${u} uur` : `${Math.round(u / 24)} dagen`; };
  // Inloskoning: de meeste blakers ingelost in de periode (gelijkspel = gedeelde kroon). Sparen loont dus niet.
  function inloskoningen(blakers, vanaf, tot = '9999-12-31') {
    const t = {};
    blakers.filter((b) => b.status === 'ingelost').forEach((b) => { const d = ingelostDatum(b); if (d >= vanaf && d <= tot) t[b.speler_id] = (t[b.speler_id] || 0) + Number(b.prijs); });
    const max = Math.max(0, ...Object.values(t));
    return { ids: max ? Object.keys(t).filter((id) => t[id] === max) : [], aantal: max, telling: t };
  }
  const naamK = (id) => spelerNaam(id) + ((st.koningen || []).includes(id) ? ' 👑' : '');
  const seizoenVanaf = (seizoenen) => seizoenen.find((z) => z.actief)?.start || `${new Date().getFullYear() - (new Date().getMonth() < 6 ? 1 : 0)}-07-01`;
  // Badges (worden telkens uit de gegevens berekend; er wordt niets extra opgeslagen)
  function badges(sid, profielId, { blakers, proosten, bezwaren, vanaf, indieningen = [] }) {
    const mijn = blakers.filter((b) => b.speler_id === sid);
    const ditS = blakers.filter((b) => b.datum >= vanaf && b.status !== 'vervallen').sort((a, b) => (a.aangemaakt_op || a.datum).localeCompare(b.aangemaakt_op || b.datum));
    const ingelost = mijn.filter((b) => b.status === 'ingelost');
    const geldig = mijn.filter((b) => b.status !== 'vervallen');
    const mijnInd = indieningen.filter((i) => i.speler_id === sid);
    const fotos = {}; mijnInd.filter((i) => i.status === 'goedgekeurd').forEach((i) => { const k = i.foto_pad || i.duim_pad || i.id; fotos[k] = (fotos[k] || 0) + 1; });
    const perDag = {}; geldig.forEach((b) => { perDag[b.datum] = (perDag[b.datum] || 0) + 1; });
    const weken = [...new Set(geldig.map((b) => periodeNr('week', b.datum)))].sort((a, b) => a - b);
    let reeks = weken.length ? 1 : 0;
    for (let i = 1, r = 1; i < weken.length; i++) { r = weken[i] === weken[i - 1] + 1 ? r + 1 : 1; reeks = Math.max(reeks, r); }
    return [
      ['👑', 'Inloskoning', 'De meeste blakers ingelost dit seizoen', inloskoningen(blakers, vanaf).ids.includes(sid)],
      ['🧼', 'Schone lei', 'Niets open en 30 dagen geen nieuwe blaker', !mijn.some((b) => b.status === 'open') && !mijn.some((b) => b.status !== 'vervallen' && Date.now() - new Date(b.aangemaakt_op || b.datum).getTime() < 30 * DAG)],
      ['⚡', 'Snelle betaler', 'Een blaker binnen 48 uur ingelost (dit seizoen)', ingelost.some((b) => b.ingelost_op && ingelostDatum(b) >= vanaf && new Date(b.ingelost_op) - new Date(b.aangemaakt_op) < 48 * 36e5)],
      ['🥇', 'IJsbreker', 'De allereerste blaker van het seizoen', ditS[0]?.speler_id === sid],
      ['💯', 'Tientje', '10 blakers ingelost (in totaal)', ingelost.reduce((t, b) => t + Number(b.prijs), 0) >= 10],
      ['🍻', 'Proostmeester', '10 keer geproost op andermans inlossing', proosten.filter((p) => p.profiel_id === profielId).length >= 10],
      ['⚖️', 'Advocaat', 'Een bezwaar gewonnen', bezwaren.some((z) => z.speler_id === sid && z.status === 'toegekend')],
      ['🎂', 'Jarige Job', 'Een verjaardagsblaker ingelost', ingelost.some((b) => /^jarig/i.test(b.reden || '') || /verjaardag/i.test(b.gegeven_door || ''))],
      ['🏃', 'Bliksem', 'Een blaker binnen 1 uur ingelost', ingelost.some((b) => b.ingelost_op && new Date(b.ingelost_op) - new Date(b.aangemaakt_op) < 36e5)],
      ['💸', 'Royaal', 'In één keer 5 blakers of meer ingelost', Object.values(fotos).some((n) => n >= 5)],
      ['📸', 'Fotograaf', '5 inlosfoto\'s goedgekeurd', Object.keys(fotos).length >= 5],
      ['🥂', 'Populair', 'Een inlossing waar 5 mensen op proostten', ingelost.some((b) => proosten.filter((p) => p.blaker_id === b.id).length >= 5)],
      ['🦉', 'Nachtbraker', 'Een inlosfoto ingediend tussen 0 en 5 uur \'s nachts', mijnInd.some((i) => i.ingediend_op && new Date(i.ingediend_op).getHours() < 5)],
      ['🎄', 'Kerstblaker', 'Een blaker gekregen met kerst (24 t/m 26 december)', geldig.some((b) => /-12-2[456]$/.test(b.datum))],
      ['🎯', 'Hattrick', 'Drie blakers op één dag', Object.values(perDag).some((n) => n >= 3), true],
      ['🐢', 'Slak', 'Een blaker die meer dan 30 dagen openstond', mijn.some((b) => (b.status === 'open' && dagenOpen(b) > 30) || (b.ingelost_op && new Date(b.ingelost_op) - new Date(b.aangemaakt_op) > 30 * DAG)), true],
      ['🔁', 'Vaste klant', 'Vier weken achter elkaar een blaker', reeks >= 4, true],
    ].map(([icoon, naam, uitleg, gehaald, schande]) => ({ icoon, naam, uitleg, gehaald, schande: !!schande }));
  }
  function blokBadges(lijst) {
    const tegel = (b) => h('div', { class: 'badge' + (b.gehaald ? ' aan' : '') + (b.schande ? ' schande' : ''), title: b.uitleg },
      h('span', { class: 'icoon', 'aria-hidden': 'true', text: b.icoon }), h('b', { text: b.naam }), h('span', { class: 'sub', text: b.gehaald ? (b.schande ? '😬 helaas behaald' : '✓ behaald') : b.uitleg }));
    const wel = lijst.filter((b) => b.gehaald), niet = lijst.filter((b) => !b.gehaald);
    return kaart({}, kaartKop('🏅 Badges', `${wel.length} van ${lijst.length}`),
      wel.length ? h('div', { class: 'badges' }, wel.map(tegel)) : h('p', { class: 'leeg', text: 'Nog geen badges. Kijk hieronder hoe je ze haalt.' }),
      niet.length ? h('details', { class: 'uitklap' }, h('summary', { text: `Nog te halen (${niet.length})` }), h('div', { class: 'badges' }, niet.map(tegel))) : null,
      h('p', { class: 'klein uitleg', text: 'Rode badges zijn schandbadges: die wil je liever niet hebben 😉' }));
  }

  // Regel van de week of maand: de regels om de beurt, voor iedereen dezelfde
  const periodeNr = (modus, datum) => (modus === 'week' ? Math.floor((Date.parse(datum + 'T12:00:00Z') - Date.parse('2024-01-01T12:00:00Z')) / (7 * DAG)) : Number(datum.slice(0, 4)) * 12 + Number(datum.slice(5, 7)) - 1);
  function regelVanNu(regels) {
    const modus = st.instellingen.regel_van ?? 'maand';
    if (!['week', 'maand'].includes(modus) || !regels.length) return null;
    const lijst = [...regels].sort((a, b) => a.volgorde - b.volgorde || a.id.localeCompare(b.id));
    return { modus, regel: lijst[periodeNr(modus, lokaal(Date.now())) % lijst.length] };
  }
  function blokRegelVanNu(regels, blakers, vanaf) {
    const r = regelVanNu(regels);
    if (!r) return null;
    const n = blakers.filter((b) => b.regel_id === r.regel.id && b.datum >= vanaf && b.status !== 'vervallen').length;
    return h('a', { class: 'kaart rij regel-nu', href: '#/statuten' }, h('span', { class: 'groei' }, h('span', { class: 'sub', text: `📜 Regel van de ${r.modus}` }), h('b', { text: r.regel.tekst }),
      h('span', { class: 'sub', text: `${r.regel.prijs} per keer · dit seizoen ${n === 0 ? 'nog niemand' : n + '× gegeven'}` })), h('span', { text: '→' }));
  }

  // ---------- Fotomuur: alle goedgekeurde inlosfoto's ----------
  async function paginaMuur() {
    if (!isTeamlid()) return paginaInloggen();
    const [ind, proosten] = await Promise.all([
      vraag(sb.from('blaker_indieningen').select('blaker_id,speler_id,foto_pad,duim_pad,beoordeeld_op').eq('status', 'goedgekeurd').order('beoordeeld_op', { ascending: false }).limit(300)),
      vraag(sb.from('blaker_proosten').select('blaker_id,profiel_id')).catch(() => []),
    ]);
    const groepen = [];
    const per = {};
    ind.forEach((i) => { const k = i.duim_pad || i.foto_pad; if (!k) return; if (!per[k]) groepen.push(per[k] = { ...i, aantal: 0 }); per[k].aantal++; });
    const toon_ = groepen.slice(0, 60);
    const paden = [...new Set(toon_.flatMap((g) => [g.duim_pad, g.foto_pad]).filter(Boolean))];
    const url = {};
    if (paden.length) { const { data } = await sb.storage.from('bewijzen').createSignedUrls(paden, 900); (data || []).forEach((d) => { if (d.signedUrl) url[d.path] = d.signedUrl; }); }
    if (!toon_.length) return kaart({}, kaartKop('📸 Fotomuur'), h('p', { class: 'leeg', text: 'Nog geen goedgekeurde inlosfoto\'s. De eerste die inlost, komt hier te hangen.' }));
    return [
      h('p', { class: 'klein uitleg', text: 'Alle goedgekeurde inlosfoto\'s. Tik op een foto om hem groot te zien, en proost mee.' }),
      h('div', { class: 'muur' }, toon_.map((g) => {
        const klein = url[g.duim_pad] || url[g.foto_pad], groot = url[g.foto_pad] || klein;
        if (!klein) return null;
        return h('figure', { class: 'muurfoto' },
          h('a', { href: groot, target: '_blank', rel: 'noopener' }, h('img', { src: klein, alt: `Inlosfoto van ${spelerNaam(g.speler_id)}`, loading: 'lazy' })),
          h('figcaption', {}, h('span', { class: 'groei' }, h('b', { text: spelerNaam(g.speler_id) }), h('span', { class: 'sub', text: `${KORT(g.beoordeeld_op)}${g.aantal > 1 ? ` · ${g.aantal} blakers` : ''}` })),
            proostKnop({ id: g.blaker_id }, proosten)));
      })),
      groepen.length > 60 ? h('p', { class: 'klein uitleg', text: `De nieuwste 60 van ${groepen.length} foto's.` }) : null,
    ];
  }

  // ---------- Wrapped: jouw seizoen in cijfers ----------
  async function paginaWrapped(sz) {
    if (!isTeamlid()) return paginaInloggen();
    const ik = st.profiel.speler_id;
    const [seizoenen, blakers, proosten, bezwaren, indieningen] = await Promise.all([
      vraag(sb.from('seizoenen').select('*').order('start', { ascending: false })),
      vraag(sb.from('blakers').select('*')),
      vraag(sb.from('blaker_proosten').select('blaker_id,profiel_id')).catch(() => []),
      vraag(sb.from('blaker_bezwaren').select('speler_id,status')).catch(() => []),
      vraag(sb.from('blaker_indieningen').select('speler_id,status,foto_pad,duim_pad,ingediend_op,id').eq('speler_id', ik || '00000000-0000-0000-0000-000000000000')).catch(() => []),
    ]);
    const s = seizoenen.find((z) => z.id === sz) || seizoenen.find((z) => z.actief) || seizoenen[0];
    if (!s) return kaart({}, h('p', { class: 'leeg', text: 'Er is nog geen seizoen.' }));
    const tot = s.actief ? '9999-12-31' : s.eind;
    const inS = (b) => b.datum >= s.start && b.datum <= tot && b.status !== 'vervallen';
    const team = blakers.filter(inS);
    const keuze = seizoenen.filter((z) => z.actief || blakers.some((b) => b.datum >= z.start && b.datum <= z.eind)).slice(0, 6);
    const kop = [
      keuze.length > 1 ? h('div', { class: 'keuze', role: 'group', 'aria-label': 'Seizoen' }, keuze.map((z) => h('a', { class: 'chip', href: `#/wrapped/${z.id}`, 'aria-pressed': String(z.id === s.id), text: z.id.replace('-', '/') }))) : null,
    ];
    const vak = (kleur, boven, groot, onder) => h('section', { class: 'wrapped ' + kleur }, h('span', { class: 'boven', text: boven }), h('span', { class: 'groot', text: groot }), onder ? h('span', { class: 'onder', text: onder }) : null);
    const blokken = [...kop, vak('w1', s.actief ? 'Jouw seizoen tot nu toe' : 'Jouw seizoen', `🍺 ${s.id.replace('-', '/')}`, `${spelerNaam(ik)}, dit is jouw blakerjaar in cijfers.`)];
    const mijn = team.filter((b) => b.speler_id === ik);
    const som = (l) => l.reduce((t, b) => t + Number(b.prijs), 0);
    const perSpeler = {}; team.forEach((b) => { perSpeler[b.speler_id] = (perSpeler[b.speler_id] || 0) + Number(b.prijs); });
    const spelersMet = Object.keys(perSpeler).length;
    const gemiddeld = spelersMet ? Math.round((som(team) / spelersMet) * 10) / 10 : 0;
    const plek = Object.entries(perSpeler).sort((a, b) => b[1] - a[1]).findIndex(([id]) => id === ik);
    if (!ik) blokken.push(vak('w2', 'Hmm', '🤷', 'Je account is nog niet aan een speler gekoppeld.'));
    else if (!mijn.length) blokken.push(vak('w2', 'Je kreeg', '0 blakers', 'Geen enkele. Engeltje 😇'));
    else {
      blokken.push(vak('w2', 'Je kreeg', `${som(mijn)} blaker${som(mijn) === 1 ? '' : 's'}`, `Plek ${plek + 1} van ${spelersMet} · teamgemiddelde ${gemiddeld}`));
      const inl = blakers.filter((b) => b.speler_id === ik && b.status === 'ingelost' && ingelostDatum(b) >= s.start && ingelostDatum(b) <= tot);
      blokken.push(vak('w3', 'Je loste in', `🍺 ${som(inl)}`, som(inl) ? 'Proost! Daar is het team je dankbaar voor.' : 'Nog niets… het team heeft dorst.'));
      const redenen = {}; mijn.forEach((b) => { redenen[b.reden] = (redenen[b.reden] || 0) + 1; });
      const [fav, favN] = Object.entries(redenen).sort((a, b) => b[1] - a[1])[0];
      blokken.push(vak('w4', 'Je favoriete overtreding', `${favN}×`, fav));
      const snel = inl.filter((b) => b.ingelost_op).map((b) => new Date(b.ingelost_op) - new Date(b.aangemaakt_op)).sort((a, b) => a - b)[0];
      const langst = Math.max(...mijn.map((b) => (b.status === 'ingelost' && b.ingelost_op ? new Date(b.ingelost_op) : b.status === 'open' ? Date.now() : new Date(b.aangemaakt_op)) - new Date(b.aangemaakt_op)));
      if (snel != null || langst > DAG) blokken.push(vak('w5', snel != null ? 'Snelste inlossing' : 'Langst open', snel != null ? `⚡ ${duur(snel)}` : `🐢 ${duur(langst)}`, snel != null && langst > 2 * DAG ? `Langst open: ${duur(langst)} 🐢` : null));
      const maat = {};
      mijn.forEach((b) => team.forEach((c) => { if (c.speler_id !== ik && c.datum === b.datum && c.reden === b.reden) maat[c.speler_id] = (maat[c.speler_id] || 0) + 1; }));
      const m = Object.entries(maat).sort((a, b) => b[1] - a[1])[0];
      if (m) blokken.push(vak('w6', 'Je blakermaatje', spelerNaam(m[0]), `${m[1]}× samen dezelfde blaker op dezelfde dag 🤝`));
      const ontv = proosten.filter((p) => mijn.some((b) => b.id === p.blaker_id)).length, gaf = proosten.filter((p) => p.profiel_id === st.profiel.id && team.some((b) => b.id === p.blaker_id)).length;
      if (ontv || gaf) blokken.push(vak('w7', 'Proosten', `🍻 ${ontv}`, `zo vaak proostte het team op jouw inlossingen · jij proostte ${gaf}×`));
      const mnd = {}; mijn.forEach((b) => { const k = b.datum.slice(0, 7); mnd[k] = (mnd[k] || 0) + 1; });
      const [dm, dn] = Object.entries(mnd).sort((a, b) => b[1] - a[1])[0];
      if (dn > 1) blokken.push(vak('w8', 'Je zwaarste maand', MAANDEN[Number(dm.slice(5, 7)) - 1], `${dn} blakers in één maand 😬`));
    }
    const kon = inloskoningen(blakers, s.start, tot);
    const meest = Object.entries(perSpeler).sort((a, b) => b[1] - a[1])[0];
    blokken.push(vak('w9', 'Het team', `🍺 ${som(blakers.filter((b) => b.status === 'ingelost' && ingelostDatum(b) >= s.start && ingelostDatum(b) <= tot))} ingelost`,
      [kon.ids.length ? `👑 Inloskoning: ${kon.ids.map(spelerNaam).join(' & ')} (${kon.aantal})` : null, meest ? `Meeste blakers: ${Object.keys(perSpeler).filter((id) => perSpeler[id] === meest[1]).map(spelerNaam).join(' & ')} (${meest[1]})` : null, `${som(team)} blakers in totaal`].filter(Boolean).join(' · ')));
    if (ik && s.actief) blokken.push(blokBadges(badges(ik, st.profiel.id, { blakers, proosten, bezwaren, vanaf: s.start, indieningen })));
    blokken.push(h('a', { class: 'klein uitleg', href: '#/muur', text: '📸 Bekijk de fotomuur →' }));
    return blokken;
  }

  const BLAKER_KLEUR = { open: '', ingelost: ' groen', vervallen: ' grijs' };
  async function paginaBlakers() {
    if (!isTeamlid()) return paginaInloggen();
    const [blakers, regels, bezwaren, seizoenen] = await Promise.all([
      vraag(sb.from('blakers').select('*').order('aangemaakt_op', { ascending: false })),
      vraag(sb.from('statuten').select('*').eq('gearchiveerd', false).order('volgorde')),
      vraag(sb.from('blaker_bezwaren').select('*').order('ingediend_op', { ascending: false })).catch(() => []),
      vraag(sb.from('seizoenen').select('*').order('start', { ascending: false })).then((l) => { st.seizoenenAlle = l; return l.filter((z) => z.actief); }).catch(() => []),
    ]);
    const [proosten, archief] = await Promise.all([
      vraag(sb.from('blaker_proosten').select('blaker_id,profiel_id')).catch(() => []),
      vraag(sb.from('blaker_seizoenen').select('*').order('seizoen', { ascending: false })).catch(() => []),
    ]);
    const fotoPaden = [...new Set(blakers.map((b) => b.foto_pad).filter(Boolean))];
    const fotoUrl = {};
    if (fotoPaden.length) { const { data } = await sb.storage.from('bewijzen').createSignedUrls(fotoPaden, 900); (data || []).forEach((d) => { if (d.signedUrl) fotoUrl[d.path] = d.signedUrl; }); }
    const ik = st.profiel?.speler_id;
    const open = blakers.filter((b) => b.status === 'open');
    const perSpeler = {}; open.forEach((b) => { perSpeler[b.speler_id] = (perSpeler[b.speler_id] || 0) + Number(b.prijs); });
    const mijnOpen = open.filter((b) => b.speler_id === ik).length;
    const kon = inloskoningen(blakers, seizoenVanaf(seizoenen));
    st.koningen = kon.ids.length === 1 || kon.aantal >= 2 ? kon.ids : [];   // kroon in lijsten alleen bij een echte koning
    const blokken = [blokPushOproep()];
    // Bierteller: dit seizoen
    const vanaf = seizoenen[0]?.start || `${new Date().getFullYear() - (new Date().getMonth() < 6 ? 1 : 0)}-07-01`;
    const dit = blakers.filter((b) => b.datum >= vanaf);
    const ingelost = dit.filter((b) => b.status === 'ingelost').reduce((t, b) => t + Number(b.prijs), 0);
    blokken.push(h('div', { class: 'bierteller' },
      h('div', { class: 'tel' }, h('span', { class: 'cijfer', text: `🍺 ${ingelost}` }), h('span', { class: 'sub', text: 'ingelost dit seizoen' })),
      h('div', { class: 'tel' }, h('span', { class: 'cijfer', text: Object.values(perSpeler).reduce((a, b) => a + b, 0) }), h('span', { class: 'sub', text: 'nog open' })),
      h('div', { class: 'tel' }, h('span', { class: 'cijfer', text: dit.filter((b) => b.status !== 'vervallen').length }), h('span', { class: 'sub', text: 'gegeven dit seizoen' }))));
    blokken.push(h('div', { class: 'kaart rij koning' }, h('span', { class: 'kroon', 'aria-hidden': 'true', text: '👑' }), h('span', { class: 'groei' },
      h('span', { class: 'sub', text: 'Inloskoning dit seizoen' }),
      kon.ids.length ? h('b', { text: `${kon.ids.map(spelerNaam).join(' & ')} · ${kon.aantal} ingelost` }) : h('b', { text: 'Nog niemand. Los als eerste in en pak de kroon!' }),
      h('span', { class: 'sub', text: 'Wie de meeste blakers inlost, draagt de kroon. Sparen loont dus niet.' }))));
    if (ik) {
      const plek = Object.entries(dit.filter((b) => b.status !== 'vervallen').reduce((m, b) => ((m[b.speler_id] = (m[b.speler_id] || 0) + Number(b.prijs)), m), {}))
        .sort((a, b) => b[1] - a[1]).findIndex(([id]) => id === ik);
      blokken.push(h('a', { class: 'kaart rij', href: '#/mijn' }, h('span', { class: 'groei' }, h('b', { text: 'Mijn blakers' }),
        h('span', { class: 'sub', text: `${mijnOpen} open${plek >= 0 ? ` · plek ${plek + 1} in het klassement` : ' · nog geen blakers dit seizoen 👏'}` })), h('span', { text: '→' })));
    }
    if (mijnOpen) blokken.push(h('a', { class: 'knop', href: '#/indienen', text: `📸 ${mijnOpen} blaker${mijnOpen > 1 ? 's' : ''} inlossen met een foto` }));

    // Bezwaar maken: eigen open blaker, binnen 48 uur
    const bezwaarVan = (b) => bezwaren.find((z) => z.blaker_id === b.id);
    const kanBezwaar = (b) => b.speler_id === ik && b.status === 'open' && !bezwaarVan(b) && Date.now() - new Date(b.aangemaakt_op).getTime() < 48 * 3600e3;
    const bezwaarbaar = blakers.filter(kanBezwaar);
    if (bezwaarbaar.length) {
      blokken.push(kaart({ class: 'accent' }, kaartKop('Niet eens met een blaker?', 'binnen 48 uur'), bezwaarbaar.map((b) => {
        const veld = h('input', { type: 'text', maxlength: 300, placeholder: 'Waarom niet terecht?', 'aria-label': `Bezwaar tegen ${b.reden}` });
        const uit = h('div', { class: 'afkeuren', hidden: true }, veld, h('button', { class: 'knop', text: 'Bezwaar indienen', onclick: async (e) => {
          e.target.disabled = true;
          try { await vraag(sb.rpc('maak_bezwaar', { p_blaker: b.id, p_reden: veld.value })); melding('Bezwaar ingediend. Het team krijgt een melding.'); toon(); }
          catch (err) { melding(err.message); e.target.disabled = false; }
        } }));
        const uur = Math.max(1, Math.round((48 * 3600e3 - (Date.now() - new Date(b.aangemaakt_op).getTime())) / 3600e3));
        return h('div', {}, h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: b.reden }), h('span', { class: 'sub', text: `nog ${uur} uur${b.gegeven_door ? ' · gegeven door ' + b.gegeven_door : ''}` })),
          h('button', { class: 'knop stil klein-knop', text: 'Bezwaar', onclick: () => { uit.hidden = false; veld.focus(); } })), uit);
      })));
    }
    const i0 = blokken.length;   // bezwaren en verzoeken komen straks onder het klassement
    // Bezwaren: open (commissieleider beslist) en recent beslist
    const openZ = bezwaren.filter((z) => z.status === 'open');
    const recentZ = bezwaren.filter((z) => z.status !== 'open').slice(0, 5);
    if (openZ.length || recentZ.length) {
      const blakerVan = (z) => blakers.find((b) => b.id === z.blaker_id) || {};
      blokken.push(kaart({}, kaartKop('⚖️ Bezwaren', openZ.length ? `${openZ.length} open` : null),
        openZ.map((z) => {
          const b = blakerVan(z);
          const eigen = z.speler_id === ik, zelfGegeven = b.gegeven_door_id && b.gegeven_door_id === st.profiel?.id;
          const tl = h('input', { type: 'text', maxlength: 300, placeholder: 'Toelichting (verplicht bij afwijzen)', 'aria-label': 'Toelichting' });
          const beslis = async (toekennen) => {
            try { await vraag(sb.rpc('beslis_bezwaar', { p_id: z.id, p_toekennen: toekennen, p_toelichting: tl.value || null })); melding(toekennen ? 'Toegekend: blaker vervalt' : 'Afgewezen: blaker blijft'); toon(); }
            catch (e) { melding(e.message); }
          };
          return h('div', { class: 'bezwaar' },
            h('b', { text: `${spelerNaam(z.speler_id)}: ${b.reden || 'blaker'}` }),
            h('p', { class: 'klein', text: `“${z.reden}” · ${KORT(z.ingediend_op)}${b.gegeven_door ? ' · gegeven door ' + b.gegeven_door : ''}` }),
            !isCommissie() ? h('p', { class: 'klein', text: '⏳ Wacht op de commissieleider' })
              : (eigen || zelfGegeven) && !enigeLeider() ? h('p', { class: 'klein let-op', text: eigen ? 'Je eigen bezwaar: een andere commissieleider beslist.' : 'Je gaf deze blaker zelf: een andere commissieleider beslist.' })
              : [(eigen || zelfGegeven) ? h('p', { class: 'klein let-op', text: 'Je bent hier zelf bij betrokken. Omdat je de enige commissieleider bent, mag je toch beslissen; dat is voor iedereen zichtbaar.' }) : null, tl, h('div', { class: 'knoppen' }, h('button', { class: 'knop', text: 'Toekennen (blaker vervalt)', onclick: () => beslis(true) }), h('button', { class: 'knop stil', text: 'Afwijzen', onclick: () => beslis(false) }))]);
        }),
        recentZ.map((z) => h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: `${spelerNaam(z.speler_id)}: ${blakerVan(z).reden || 'blaker'}` }),
          h('span', { class: 'sub', text: `${z.status === 'toegekend' ? 'toegekend' : 'afgewezen'} door ${z.beslist_door_naam || 'commissieleider'}${z.toelichting ? ' · “' + z.toelichting + '”' : ''}` })),
          h('span', { class: 'etiket' + (z.status === 'toegekend' ? ' groen' : ' rood'), text: z.status === 'toegekend' ? 'vervalt' : 'blijft' })))));
    }

    const vj = await blokVerjaardagen();
    blokken.push(...vj.filter((k) => !k.classList.contains('vj-leeg')));
    const tussen = blokken.splice(i0);
    blokken.push(kaart({}, kaartKop('Openstaande blakers', `totaal ${Object.values(perSpeler).reduce((a, b) => a + b, 0)}`),
      Object.keys(perSpeler).length ? Object.entries(perSpeler).sort((a, b) => b[1] - a[1]).map(([id, n]) => { const oudste = open.filter((b) => b.speler_id === id).sort((a, b) => dagenOpen(b) - dagenOpen(a))[0];
        return h('div', { class: 'rij' + (id === ik ? ' ik' : '') }, h('span', { class: 'groei' }, h('b', { text: naamK(id) }), h('span', { class: 'sub' }, 'oudste: ', openLabel(oudste))), h('span', { class: 'cijfer', text: n })); }) : h('p', { class: 'leeg', text: 'Niets open.' })));
    // Klassement dit seizoen (vervallen telt niet mee)
    const telt = {}; dit.filter((b) => b.status !== 'vervallen').forEach((b) => { telt[b.speler_id] = (telt[b.speler_id] || 0) + Number(b.prijs); });
    const rang = Object.entries(telt).sort((a, b) => b[1] - a[1] || spelerNaam(a[0]).localeCompare(spelerNaam(b[0])));
    if (rang.length) blokken.push(kaart({}, kaartKop('Blakerklassement', 'dit seizoen, ook ingelost'),
      rang.slice(0, 10).map(([id, n], i) => h('div', { class: 'rij' + (id === ik ? ' ik' : '') }, h('span', { class: 'nr', text: i === 0 ? '🍺' : i + 1 }), h('b', { class: 'groei', text: naamK(id) }), h('span', { class: 'cijfer', text: `${n}×` })))));
    blokken.push(blokRegelVanNu(regels, blakers, vanaf));
    blokken.push(...tussen);
    if (isCommissie() && regels.length) blokken.push(h('a', { class: 'knop geef-knop', href: '#/geven' }, '➕ Blaker geven'));
    const kortDatum = (d) => { const x = new Date(d); return x.toLocaleDateString('nl-NL', x.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }); };
    const nuttig = (b) => {   // toelichting en 'door' alleen als ze iets toevoegen
      const t = (b.toelichting || '').trim();
      const toel = t && !/^overgenomen uit de lijst/i.test(t) && !(b.reden || '').toLowerCase().includes(t.toLowerCase()) ? t : null;
      const door = b.gegeven_door && !/oude lijst/i.test(b.gegeven_door) ? b.gegeven_door : null;
      return [kortDatum(b.datum), toel, door ? 'door ' + door : null, bezwaarVan(b) ? 'bezwaar ' + bezwaarVan(b).status : null].filter(Boolean).join(' · ');
    };
    const magWijzigen = (b) => isCommissie() && b.speler_id !== ik;
    const lijst = (b) => h('div', { class: 'blakerrij' + (b.status === 'open' ? '' : ' gedaan') },
      h('span', { class: 'tekst' }, h('b', { text: naamK(b.speler_id) }), h('span', { class: 'reden', text: b.reden }),
        h('span', { class: 'sub' }, nuttig(b), b.status === 'open' ? [' · ', openLabel(b)] : null)),
      h('span', { class: 'extra' },
        b.foto_pad && fotoUrl[b.foto_pad] ? h('a', { href: fotoUrl[b.foto_pad], target: '_blank', rel: 'noopener', class: 'duimnagel', title: 'Foto bekijken' }, h('img', { src: fotoUrl[b.foto_pad], alt: 'Foto bij de blaker' })) : null,
        b.status === 'ingelost' ? proostKnop(b, proosten) : null),
      magWijzigen(b) ? h('button', { class: 'etiket tik status' + BLAKER_KLEUR[b.status], 'aria-label': `Status ${b.status}, tik om te wijzigen`, title: 'Status wijzigen', text: `${b.status} ▾`, onclick: () => wijzigStatus(b) })
        : h('span', { class: 'etiket status' + BLAKER_KLEUR[b.status], text: b.status }));
    // Open bovenaan (oudste eerst), daarna de rest (nieuwste eerst)
    const openL = blakers.filter((b) => b.status === 'open').sort((a, b) => (a.aangemaakt_op || a.datum).localeCompare(b.aangemaakt_op || b.datum));
    const klaarL = blakers.filter((b) => b.status !== 'open');
    blokken.push(kaart({}, kaartKop('Alle blakers', `${openL.length} open · ${blakers.length} totaal`),
      blakers.length ? null : h('p', { class: 'leeg', text: 'Nog geen blakers.' }),
      openL.length ? [h('h3', { class: 'label lijstkop', text: `Open (${openL.length})` }), openL.map(lijst)] : null,
      klaarL.length ? [h('h3', { class: 'label lijstkop', text: 'Ingelost en vervallen' }), klaarL.slice(0, 8).map(lijst),
        klaarL.length > 8 ? h('details', { class: 'uitklap' }, h('summary', { text: `Eerder (${klaarL.length - 8})` }), klaarL.slice(8).map(lijst)) : null] : null,
      isCommissie() && blakers.length ? h('p', { class: 'klein', text: 'Tik op het label om de status te wijzigen of een blaker te verwijderen; je kiest en bevestigt in een venster. Je eigen blakers kun je niet zelf wijzigen.' }) : null));
    blokken.push(...vj.filter((k) => k.classList.contains('vj-leeg')));
    blokken.push(h('div', { class: 'raster2 snelknoppen' }, h('a', { class: 'kaart rij', href: '#/muur' }, h('b', { class: 'groei', text: '📸 Fotomuur' }), h('span', { text: '→' })),
      h('a', { class: 'kaart rij', href: '#/wrapped' }, h('b', { class: 'groei', text: '🎁 Mijn seizoen' }), h('span', { text: '→' }))));
    if (archief.length) blokken.push(kaart({}, kaartKop('Vorige seizoenen'), archief.map((z) => {
      const k = z.klassement || [];
      const sz = st.seizoenenAlle?.find((x) => x.id === z.seizoen);
      const kk = sz ? inloskoningen(blakers, sz.start, sz.eind) : { ids: [] };
      return h('a', { class: 'rij', href: `#/wrapped/${z.seizoen}` }, h('span', { class: 'groei' }, h('b', { text: `${z.seizoen.replace('-', '/')}${kk.ids.length ? ' · 👑 ' + kk.ids.map(spelerNaam).join(' & ') : ''}` }),
        h('span', { class: 'sub', text: `${z.ingelost} ingelost${kk.ids.length ? ` (koning: ${kk.aantal})` : ''}${k.length ? ` · meeste blakers: ${k.filter((x) => x.aantal === k[0].aantal).map((x) => x.naam).join(' & ')} (${k[0].aantal})` : ''}` })), h('span', { text: '🎁' }));
    })));
    if (isCommissie()) blokken.push(h('a', { class: 'klein uitleg', href: '#/seizoen', text: 'Seizoen afsluiten (einde seizoen) →' }));
    return blokken;
  }
  // Blaker helemaal verwijderen: alleen na het typen van VERWIJDEREN; het hele team krijgt een melding
  function verwijderBlaker(b) {
    bevestigVerwijderen({ titel: '🗑 Blaker verwijderen?', wat: [h('b', { text: spelerNaam(b.speler_id) }), ` · ${b.reden} · ${new Date(b.datum).toLocaleDateString('nl-NL')} · ${b.status}`],
      uitleg: 'De blaker verdwijnt helemaal, met de bijbehorende inlosfoto, bezwaren en proosten. Dit kan niet ongedaan worden gemaakt. Het hele team krijgt een melding en het staat in het logboek. Wil je hem alleen laten vervallen? Tik dan op het label.',
      actie: (w) => sb.rpc('verwijder_blaker', { p_id: b.id, p_bevestiging: w }), klaar: 'Blaker verwijderd' });
  }
  // Status wijzigen: eerst kiezen, dan bevestigen (niet meer per ongeluk met één tik)
  const STATUS_UITLEG = { open: 'Moet nog worden ingelost', ingelost: 'Is betaald / geleverd', vervallen: 'Telt niet meer mee (bijv. kwijtgescholden)' };
  function wijzigStatus(b) {
    let keuze = b.status;
    const knop = h('button', { class: 'knop', type: 'submit', text: 'Wijzigen', disabled: true });
    const opties = ['open', 'ingelost', 'vervallen'].map((st_) => h('button', { type: 'button', class: 'statuskeuze', 'aria-pressed': String(st_ === b.status), onclick: (ev) => {
      keuze = st_; opties.forEach((o) => o.setAttribute('aria-pressed', String(o === ev.currentTarget))); knop.disabled = keuze === b.status;
    } }, h('span', { class: 'etiket' + BLAKER_KLEUR[st_], text: st_ }), h('span', { class: 'sub', text: st_ === b.status ? `${STATUS_UITLEG[st_]} · huidig` : STATUS_UITLEG[st_] })));
    const dlg = h('dialog', { class: 'venster', 'aria-labelledby': 'status-titel' },
      h('form', { method: 'dialog', onsubmit: async (e) => {
        e.preventDefault();
        if (keuze === b.status) return;
        knop.disabled = true;
        try {
          await vraag(sb.from('blakers').update({ status: keuze }).eq('id', b.id)); dlg.close();
          melding(`Blaker ${keuze}`, () => vraag(sb.from('blakers').update({ status: b.status }).eq('id', b.id))); toon();
        } catch (err) { knop.disabled = false; melding(err.message); }
      } },
        h('h2', { id: 'status-titel', text: 'Status wijzigen' }),
        h('p', {}, h('b', { text: spelerNaam(b.speler_id) }), ` · ${b.reden} · ${new Date(b.datum).toLocaleDateString('nl-NL')}`),
        h('div', { class: 'statuskeuzes', role: 'group', 'aria-label': 'Nieuwe status' }, opties),
        h('p', { class: 'klein uitleg', text: 'Het hele team krijgt een melding van de wijziging.' }),
        h('div', { class: 'knoppen' }, h('button', { class: 'knop stil', type: 'button', text: 'Annuleren', onclick: () => dlg.close() }), knop),
        h('button', { class: 'linkknop gevaar-link', type: 'button', text: '🗑 Blaker helemaal verwijderen…', onclick: () => { dlg.close(); verwijderBlaker(b); } })));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg); dlg.showModal();
  }
  // Algemeen venster: pas na het typen van VERWIJDEREN gaat de rode knop aan
  function bevestigVerwijderen({ titel, wat, uitleg, actie, klaar, na }) {
    const veld = h('input', { type: 'text', id: 'verwijder-bevestig', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'VERWIJDEREN' });
    const knop = h('button', { class: 'knop gevaar', type: 'submit', text: 'Definitief verwijderen', disabled: true });
    veld.addEventListener('input', () => { knop.disabled = veld.value.trim() !== 'VERWIJDEREN'; });
    const dlg = h('dialog', { class: 'venster', 'aria-labelledby': 'verwijder-titel' },
      h('form', { method: 'dialog', onsubmit: async (e) => {
        e.preventDefault();
        if (veld.value.trim() !== 'VERWIJDEREN') return;
        knop.disabled = true;
        try { await vraag(actie(veld.value.trim())); dlg.close(); if (na) await na(); open.speler = null; melding(klaar); toon(); }
        catch (err) { knop.disabled = false; melding(err.message); }
      } },
        h('h2', { id: 'verwijder-titel', text: titel }), h('p', {}, wat), h('p', { class: 'klein', text: uitleg }),
        h('label', { class: 'veld', for: 'verwijder-bevestig' }, 'Typ VERWIJDEREN om te bevestigen', veld),
        h('div', { class: 'knoppen' }, h('button', { class: 'knop stil', type: 'button', text: 'Annuleren', onclick: () => dlg.close() }), knop)));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg); dlg.showModal(); setTimeout(() => veld.focus(), 50);
  }
  // Proosten op een ingeloste blaker (🍻), één per persoon
  function proostKnop(b, proosten) {
    const van = proosten.filter((p) => p.blaker_id === b.id);
    const ikOok = van.some((p) => p.profiel_id === st.profiel?.id);
    return h('button', { class: 'proost' + (ikOok ? ' aan' : '') + (van.length ? '' : ' leeg'), type: 'button', 'aria-pressed': String(ikOok), 'aria-label': `Proosten (${van.length})`, text: `🍻 ${van.length || ''}`.trim(), onclick: async () => {
      try {
        if (ikOok) await vraag(sb.from('blaker_proosten').delete().eq('blaker_id', b.id).eq('profiel_id', st.profiel.id));
        else await vraag(sb.from('blaker_proosten').insert({ blaker_id: b.id }));
        toon();
      } catch (e) { melding(e.message); }
    } });
  }
  // Mijn blakers: je eigen overzicht
  async function paginaMijn() {
    if (!isTeamlid()) return paginaInloggen();
    const ik = st.profiel.speler_id;
    if (!ik) return kaart({}, h('p', { class: 'klein', text: 'Je account is nog niet aan een speler gekoppeld. Vraag een beheerder om dat te doen.' }));
    const [alle, bezwaren, indieningen, seizoenen, proosten] = await Promise.all([
      vraag(sb.from('blakers').select('*').order('aangemaakt_op', { ascending: false })),
      vraag(sb.from('blaker_bezwaren').select('*')).catch(() => []),
      vraag(sb.from('blaker_indieningen').select('*').eq('speler_id', ik)).catch(() => []),
      vraag(sb.from('seizoenen').select('*').eq('actief', true)).catch(() => []),
      vraag(sb.from('blaker_proosten').select('blaker_id,profiel_id')).catch(() => []),
    ]);
    const vanaf = seizoenen[0]?.start || '2000-01-01';
    const mijn = alle.filter((b) => b.speler_id === ik);
    { const k = inloskoningen(alle, seizoenVanaf(seizoenen)); st.koningen = k.ids.length === 1 || k.aantal >= 2 ? k.ids : []; }
    const dit = mijn.filter((b) => b.datum >= vanaf && b.status !== 'vervallen');
    const open = mijn.filter((b) => b.status === 'open');
    const tegel = (n, t) => h('div', { class: 'tel' }, h('span', { class: 'cijfer', text: n }), h('span', { class: 'sub', text: t }));
    const status = (b) => {
      const z = bezwaren.find((x) => x.blaker_id === b.id && x.speler_id === ik), i = indieningen.filter((x) => x.blaker_id === b.id).sort((a, c) => c.ingediend_op.localeCompare(a.ingediend_op))[0];
      return [z ? `bezwaar ${z.status}` : null, b.status === 'open' && i?.status === 'ingediend' ? 'foto ingediend' : null, b.status === 'open' && i?.status === 'afgekeurd' ? `foto afgekeurd: ${i.reden}` : null].filter(Boolean).join(' · ');
    };
    const rij = (b) => h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: b.reden }),
      h('span', { class: 'sub' }, [new Date(b.datum).toLocaleDateString('nl-NL'), b.gegeven_door ? 'door ' + b.gegeven_door : null, status(b)].filter(Boolean).join(' · '), b.status === 'open' ? [' · ', openLabel(b)] : null)),
      b.status === 'ingelost' ? proostKnop(b, proosten) : h('span', { class: 'etiket' + BLAKER_KLEUR[b.status], text: b.status }));
    return [
      h('div', { class: 'bierteller' }, tegel(open.length, 'open'), tegel(dit.filter((b) => b.status === 'ingelost').length, 'ingelost dit seizoen'), tegel(dit.length, 'gekregen dit seizoen')),
      open.length ? h('a', { class: 'knop', href: '#/indienen', text: `📸 ${open.length} inlossen met een foto` }) : h('p', { class: 'status-goed', text: '✅ Niets open. Netjes!' }),
      h('a', { class: 'kaart rij wrapped-link', href: '#/wrapped' }, h('span', { class: 'groei' }, h('b', { text: '🎁 Mijn seizoen in cijfers' }), h('span', { class: 'sub', text: 'favoriete overtreding, snelste inlossing, blakermaatje…' })), h('span', { text: '→' })),
      blokBadges(badges(ik, st.profiel.id, { blakers: alle, proosten, bezwaren, vanaf, indieningen })),
      kaart({}, kaartKop('Al mijn blakers', `${mijn.length}`), mijn.length ? mijn.map(rij) : h('p', { class: 'leeg', text: 'Nog nooit een blaker gehad. Respect.' })),
    ];
  }
  // Einde seizoen: eindklassement bewaren en een nieuw seizoen starten (alleen commissieleider)
  async function paginaSeizoen() {
    if (!isCommissie()) return paginaInloggen();
    const [seizoenen, blakers] = await Promise.all([vraag(sb.from('seizoenen').select('*').eq('actief', true)), vraag(sb.from('blakers').select('speler_id,prijs,status,datum'))]);
    const nu = seizoenen[0];
    if (!nu) return kaart({}, h('p', { class: 'leeg', text: 'Er is geen actief seizoen.' }));
    const tel = {}; blakers.filter((b) => b.status !== 'vervallen' && b.datum >= nu.start).forEach((b) => { tel[b.speler_id] = (tel[b.speler_id] || 0) + Number(b.prijs); });
    const rang = Object.entries(tel).sort((a, b) => b[1] - a[1]);
    const j = Number(nu.id.slice(5, 9)) || new Date().getFullYear();
    const id = h('input', { type: 'text', id: 'sz-id', value: `${j}-${j + 1}` });
    const start = h('input', { type: 'date', id: 'sz-start', value: `${j}-07-01` });
    const eind = h('input', { type: 'date', id: 'sz-eind', value: `${j + 1}-06-30` });
    return [
      kaart({}, kaartKop(`Eindstand ${nu.id.replace('-', '/')}`, 'tot nu toe'), rang.length ? rang.slice(0, 10).map(([sid, n], i) => h('div', { class: 'rij' }, h('span', { class: 'nr', text: i === 0 ? '🍺' : i + 1 }), h('b', { class: 'groei', text: spelerNaam(sid) }), h('span', { class: 'cijfer', text: n })))
        : h('p', { class: 'leeg', text: 'Nog geen blakers dit seizoen.' })),
      kaart({}, kaartKop('Seizoen afsluiten'),
        h('p', { class: 'klein', text: 'Het eindklassement wordt bewaard en het hele team krijgt een melding met de inloskoning en een link naar ieders seizoen in cijfers. Het nieuwe seizoen begint met een schone stand. Openstaande blakers blijven open.' }),
        h('label', { class: 'veld', for: 'sz-id' }, 'Nieuw seizoen (jaar-jaar)', id),
        h('div', { class: 'raster2' }, h('label', { class: 'veld', for: 'sz-start' }, 'Begint', start), h('label', { class: 'veld', for: 'sz-eind' }, 'Eindigt', eind)),
        h('button', { class: 'knop', text: `Seizoen ${nu.id.replace('-', '/')} afsluiten`, onclick: async (e) => {
          if (!confirm(`Seizoen ${nu.id} afsluiten en ${id.value} starten? Dit kan niet worden teruggedraaid.`)) return;
          e.target.disabled = true;
          try { await vraag(sb.rpc('sluit_blakerseizoen', { p_nieuw: id.value.trim(), p_start: start.value, p_eind: eind.value })); melding('Seizoen afgesloten 👑'); location.hash = '#/'; }
          catch (err) { melding(err.message); e.target.disabled = false; }
        } })),
    ];
  }
  // Verjaardagen: wie heeft hem nog niet ingevuld, en wijzigingsverzoeken (beslist door de commissieleider)
  async function blokVerjaardagen() {
    const uit = [];
    const verzoeken = await vraag(sb.from('verjaardag_verzoeken').select('*').order('ingediend_op', { ascending: false }).limit(10)).catch(() => []);
    const open = verzoeken.filter((v) => v.status === 'open');
    const MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
    const dm = (d, m) => (d ? `${d} ${MND[m - 1]}` : '?');
    if (open.length) {
      uit.push(kaart({}, kaartKop('🎂 Verjaardag wijzigen', `${open.length} open`), open.map((v) => {
        const eigen = v.speler_id === st.profiel?.speler_id;
        const tl = h('input', { type: 'text', maxlength: 300, placeholder: 'Toelichting (verplicht bij afwijzen)', 'aria-label': 'Toelichting' });
        const beslis = async (goed) => { try { await vraag(sb.rpc('beslis_verjaardag', { p_id: v.id, p_goed: goed, p_toelichting: tl.value || null })); melding(goed ? 'Verjaardag aangepast' : 'Verzoek afgewezen'); await laadGebruiker(); toon(); } catch (e) { melding(e.message); } };
        return h('div', { class: 'bezwaar' }, h('b', { text: `${spelerNaam(v.speler_id)}: ${dm(v.oud_dag, v.oud_maand)} → ${dm(v.dag, v.maand)}` }),
          h('p', { class: 'klein', text: `“${v.reden}” · ${KORT(v.ingediend_op)}` }),
          !isCommissie() ? h('p', { class: 'klein', text: '⏳ Wacht op de commissieleider' })
            : eigen && !enigeLeider() ? h('p', { class: 'klein let-op', text: 'Je eigen verzoek: een andere commissieleider beslist.' })
            : [tl, h('div', { class: 'knoppen' }, h('button', { class: 'knop', text: 'Goedkeuren', onclick: () => beslis(true) }), h('button', { class: 'knop stil', text: 'Afwijzen', onclick: () => beslis(false) }))]);
      })));
    }
    const zonder = st.spelers.filter((s) => s.actief && !s.gast && !s.verjaardag_dag);
    if (zonder.length) {
      uit.push(kaart({ class: 'vj-leeg' }, kaartKop('🎂 Verjaardag nog niet ingevuld', `${zonder.length}`),
        h('p', { class: 'klein', text: zonder.map((s) => s.naam).join(', ') }),
        zonder.some((s) => s.id === st.profiel?.speler_id) ? h('a', { class: 'knop rand', href: '#/instellingen', text: 'Mijn verjaardag invullen' }) : null,
        h('p', { class: 'klein', text: 'Jarig = blaker. Eenmaal ingevuld staat de verjaardag vast; wijzigen kan alleen met goedkeuring van de commissieleider.' })));
    }
    return uit;
  }
  // Snel blakers geven: meerdere spelers tegelijk, met knoppen voor de meest gegeven regels
  async function paginaGeven() {
    if (!isTeamlid()) return paginaInloggen();
    if (!isCommissie()) return kaart({}, h('p', { class: 'leeg', text: 'Blakers geven kan alleen de commissieleider.' }));
    const [blakers, regels] = await Promise.all([
      vraag(sb.from('blakers').select('regel_id')),
      vraag(sb.from('statuten').select('*').eq('gearchiveerd', false).order('volgorde')),
    ]);
    if (!regels.length) return kaart({}, h('p', { class: 'leeg', text: 'Er zijn nog geen regels. Voeg eerst regels toe bij Regels.' }));
    return [blokBlakerGeven(regels, blakers), h('a', { class: 'klein uitleg', href: '#/', text: '← Terug naar de stand' })];
  }
  function blokBlakerGeven(regels, blakers) {
    const gebruik = {}; blakers.forEach((b) => { if (b.regel_id) gebruik[b.regel_id] = (gebruik[b.regel_id] || 0) + 1; });
    const vaak = [...regels].sort((a, b) => (gebruik[b.id] || 0) - (gebruik[a.id] || 0)).slice(0, 4);
    const regel = h('select', { id: 'bl-regel' }, regels.map((r) => h('option', { value: r.id, text: `${r.tekst} (${r.prijs})` })));
    const snel = h('div', { class: 'keuze wrap' }, vaak.map((r) => h('button', { type: 'button', class: 'chip', text: r.tekst.length > 28 ? r.tekst.slice(0, 26) + '…' : r.tekst, onclick: (ev) => { regel.value = r.id; snel.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === ev.currentTarget))); } })));
    const spelers = st.spelers.filter((s) => s.actief && !s.gast);
    const vinkjes = spelers.map((s) => h('input', { type: 'checkbox', value: s.id, id: 'bg-' + s.id }));
    const teller = h('span', { class: 'klein', text: '0 gekozen' });
    vinkjes.forEach((v) => v.addEventListener('change', () => { teller.textContent = `${vinkjes.filter((x) => x.checked).length} gekozen`; }));
    const toel = h('input', { type: 'text', id: 'bl-toel', maxlength: 200, placeholder: 'bijv. thuis tegen Pesse' });
    const foto = h('input', { type: 'file', accept: 'image/*', id: 'bg-foto', class: 'sr' });
    const fotoVak = h('div', { class: 'fotovak' }, h('span', { class: 'klein', text: 'Geen foto (optioneel)' }));
    let fotoBlob = null;
    foto.addEventListener('change', async () => {
      if (!foto.files[0]) return;
      try { fotoBlob = await maakBewijsfoto(foto.files[0]); fotoVak.replaceChildren(h('img', { src: URL.createObjectURL(fotoBlob), alt: 'Gekozen foto' }), h('span', { class: 'klein', text: `${Math.round(fotoBlob.size / 1024)} kB` })); }
      catch (e) { fotoBlob = null; fotoVak.replaceChildren(h('span', { class: 'klein let-op', text: e.message })); }
    });
    return kaart({}, kaartKop('Blaker geven', 'commissieleider'),
      h('span', { class: 'veld' }, 'Snel kiezen'), snel,
      h('label', { class: 'veld', for: 'bl-regel' }, 'Regel uit de statuten', regel),
      h('div', { class: 'kaart-kop' }, h('span', { class: 'veld', text: 'Speler(s)' }), teller),
      h('div', { class: 'spelerkeuze' }, spelers.map((s, k) => h('label', { class: 'vinkje', for: 'bg-' + s.id }, vinkjes[k], ' ' + s.naam))),
      h('label', { class: 'veld', for: 'bl-toel' }, 'Toelichting (optioneel)', toel),
      h('label', { class: 'knop rand fotoknop', for: 'bg-foto' }, svg(ICOON.camera), ' Foto als bewijs (optioneel)'), foto, fotoVak,
      h('button', { class: 'knop', text: 'Blaker geven', onclick: async (e) => {
        const ids = vinkjes.filter((v) => v.checked).map((v) => v.value);
        if (!ids.length) { melding('Kies minstens één speler'); return; }
        const r = regels.find((x) => x.id === regel.value);
        try {
          const vrij = await vraag(sb.from('vrijstellingen').select('speler_id').eq('regel_id', r.id).in('speler_id', ids));
          if (vrij.length && !confirm(`${vrij.map((v) => spelerNaam(v.speler_id)).join(', ')} ${vrij.length === 1 ? 'heeft' : 'hebben'} vrijstelling voor deze regel. Toch geven?`)) return;
          e.target.disabled = true;
          let pad = null;
          if (fotoBlob) {
            pad = `${st.profiel.id}/${crypto.randomUUID()}.jpg`;
            const { error } = await sb.storage.from('bewijzen').upload(pad, fotoBlob, { contentType: 'image/jpeg', upsert: false });
            if (error) throw new Error(nlFout(error.message));
          }
          await vraag(sb.from('blakers').insert(ids.map((sid) => ({ speler_id: sid, regel_id: r.id, reden: r.tekst, prijs: r.prijs, toelichting: toel.value.trim() || null, foto_pad: pad }))));
          melding(`${ids.length} blaker${ids.length > 1 ? 's' : ''} gegeven. Het team krijgt één melding.`); location.hash = '#/';
        } catch (err) { melding(err.message); e.target.disabled = false; }
      } }));
  }

  // ---------- Beheer: logboek ----------
  const LOG_ACTIE = { INSERT: 'toegevoegd', UPDATE: 'gewijzigd', DELETE: 'verwijderd' };
  const LOG_TABEL = { wedstrijden: 'Wedstrijd', spelers: 'Speler', profielen: 'Account', instellingen: 'Instelling', statuten: 'Regel', blakers: 'Blaker', vrijstellingen: 'Vrijstelling', blaker_indieningen: 'Indiening', blaker_bezwaren: 'Bezwaar', verjaardag_verzoeken: 'Verjaardagsverzoek', seizoenen: 'Seizoen', uitnodigingen: 'Uitnodiging', opvallend: 'Opvallend', trainingen: 'Training', trainingsschema: 'Trainingsschema' };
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
      case 'blaker_indieningen': return `${spelerNaam(r.speler_id)}: ${r.status}${r.reden ? ' (' + r.reden + ')' : ''}`;
      case 'blaker_bezwaren': return `${spelerNaam(r.speler_id)}: ${r.status} · “${r.reden}”`;
      case 'verjaardag_verzoeken': return `${spelerNaam(r.speler_id)}: ${r.dag}-${r.maand} (${r.status})`;
      case 'vrijstellingen': return spelerNaam(r.speler_id);
      case 'seizoenen': return `${r.id}${r.actief ? ' (actief)' : ''}`;
      default: return '';
    }
  }
  // Logboek: voor iedereen de blakerzaken (wie deed wat), voor beheerders alles
  async function paginaLogboek() {
    if (!isTeamlid()) return paginaInloggen();
    const [log, profielen] = await Promise.all([vraag(sb.from('wijzigingen').select('*').order('op', { ascending: false }).limit(150)), isBeheerder() ? vraag(sb.from('profielen').select('id,email,speler_id')) : []]);
    const wie = (id, naam) => { if (!id) return 'automatisch'; if (naam) return naam; const p = profielen.find((x) => x.id === id); return p ? (p.speler_id ? spelerNaam(p.speler_id) : p.email) : 'iemand'; };
    const velden = (x) => x.actie === 'UPDATE' && x.oud && x.nieuw ? Object.keys(x.nieuw).filter((k) => !['bijgewerkt_op', 'handmatige_velden'].includes(k) && JSON.stringify(x.oud[k]) !== JSON.stringify(x.nieuw[k])) : [];
    const handmatig = log.filter((x) => x.door);
    return [
      h('p', { class: 'klein', text: 'Alles wat er met blakers, regels, vrijstellingen, indieningen, bezwaren en verjaardagen gebeurt, met wie het deed. Niets kan hier worden gewist.' }),
      kaart({}, kaartKop('Logboek', `${handmatig.length} wijzigingen`), handmatig.length ? handmatig.map((x) => h('div', { class: 'rij' },
        h('span', { class: 'groei' }, h('b', { text: `${LOG_TABEL[x.tabel] || x.tabel} ${LOG_ACTIE[x.actie]}` }),
          h('span', { class: 'sub', text: [logOnderwerp(x), velden(x).length ? `(${velden(x).join(', ')})` : null].filter(Boolean).join(' ') })),
        h('span', { class: 'klein rechts-tekst', text: `${wie(x.door, x.door_naam)}\n${kortDatum(x.op)} ${tijd(x.op)}` }))) : h('p', { class: 'leeg', text: 'Nog geen wijzigingen.' })),
    ];
  }

  async function paginaSpelers() {
    if (!isBeheerder()) return paginaInloggen();
    const [spelers, metBlakers, metAccount] = await Promise.all([
      vraag(sb.from('spelers').select('*').order('actief', { ascending: false }).order('naam')),
      vraag(sb.from('blakers').select('speler_id')).then((l) => new Set(l.map((x) => x.speler_id))).catch(() => new Set()),
      vraag(sb.from('profielen').select('id,naam,email,speler_id,status')).catch(() => []),
    ]);
    const accounts = metAccount;
    const accountVan = (sid) => accounts.find((p) => p.speler_id === sid);
    const accountNaam = (p) => (p.naam && p.naam !== p.email ? `${p.naam} (${p.email})` : p.email) + (p.status !== 'actief' ? ' · geblokkeerd' : '');
    // Account aan een speler koppelen of ontkoppelen (direct opgeslagen)
    const blokAccount = (s) => {
      const huidig = accountVan(s.id);
      const vrij = accounts.filter((p) => !p.speler_id || p.speler_id === s.id).sort((a, b) => accountNaam(a).localeCompare(accountNaam(b)));
      const keuze = h('select', { id: 'acc-' + s.id }, h('option', { value: '', text: huidig ? 'Ontkoppelen (geen account)' : 'Geen account' }),
        vrij.map((p) => h('option', { value: p.id, text: accountNaam(p), selected: p.id === huidig?.id })));
      keuze.addEventListener('change', async () => {
        const nieuw = keuze.value || null;
        if ((nieuw || null) === (huidig?.id || null)) return;
        const doel = accounts.find((p) => p.id === nieuw);
        if (!confirm(nieuw ? `${accountNaam(doel)} koppelen aan ${s.naam}? Die persoon ziet dan "Mijn blakers" van ${s.naam} en kan zijn blakers inlossen.` : `Account ${accountNaam(huidig)} loskoppelen van ${s.naam}?`)) { keuze.value = huidig?.id || ''; return; }
        try {
          if (huidig) await vraag(sb.from('profielen').update({ speler_id: null }).eq('id', huidig.id));
          if (nieuw) await vraag(sb.from('profielen').update({ speler_id: s.id }).eq('id', nieuw));
          melding(nieuw ? `Gekoppeld aan ${s.naam}` : 'Losgekoppeld'); await laadGebruiker(); toon();
        } catch (e) { melding(e.message); keuze.value = huidig?.id || ''; }
      });
      return [h('label', { class: 'veld', for: 'acc-' + s.id }, 'Account', keuze),
        vrij.length || huidig ? h('p', { class: 'klein uitleg', text: 'Alleen accounts die nog aan geen speler gekoppeld zijn staan in de lijst. Wordt direct opgeslagen.' })
          : h('p', { class: 'klein uitleg', text: 'Alle accounts zijn al aan een speler gekoppeld. Nieuwe accounts komen via een toegangsaanvraag.' })];
    };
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
      kaart({}, kaartKop('Spelers', 'actief · gast'), h('p', { class: 'klein', text: 'Niet-actieve spelers en gasten tellen niet mee voor de verjaardagsblaker. Met 🗑 verwijder je een speler; heeft hij blakers of een account, zet hem dan op niet actief.' }),
        spelers.map((s) => {
          const rij = h('div', { class: 'rij' }, h('span', { class: 'groei' }, h('b', { text: s.naam }), h('span', { class: 'sub', text: [accountVan(s.id) ? '👤 ' + (accountVan(s.id).naam || accountVan(s.id).email) : 'geen account', s.functie, s.aangemaakt_door === 'ophaaltaak' ? 'automatisch' : null, s.verjaardag_dag ? '🎂 ' + verjaardagTekst(s) : null].filter(Boolean).join(' · ') })),
            h('span', { class: 'knoppen' }, schakel(s, 'actief', 'actief'), schakel(s, 'gast', 'gast')),
            icoonKnop(ICOON.potlood, `${s.naam} bewerken`, () => { open.speler = open.speler === s.id ? null : s.id; toon(); }),
            h('button', { class: 'prullenbak', type: 'button', 'aria-label': `${s.naam} verwijderen`, title: 'Verwijderen', onclick: () => {
              if (metBlakers.has(s.id)) return melding(`${s.naam} heeft blakers en kan niet worden verwijderd. Zet hem op niet actief.`);
              if (accountVan(s.id)) return melding(`Aan ${s.naam} is een account gekoppeld; verwijderen kan niet. Zet hem op niet actief.`);
              bevestigVerwijderen({ titel: '🗑 Speler verwijderen?', wat: [h('b', { text: s.naam })],
                uitleg: 'De speler verdwijnt uit de spelerslijst. Het team krijgt een melding en het staat in het logboek. Heeft hij nog wedstrijdgegevens van de oude teamsite, dan weigert de app en kun je hem op niet actief zetten.',
                actie: (w) => sb.rpc('verwijder_speler', { p_id: s.id, p_bevestiging: w }), klaar: 'Speler verwijderd', na: laadGebruiker });
            } }, '🗑'));
          if (open.speler !== s.id) return rij;
          const naamVeld = h('input', { type: 'text', value: s.naam, maxlength: 60, 'aria-label': 'Naam' });
          const [kiezer, waarde] = verjaardagKiezer(s, 'vj-' + s.id);
          return h('div', { class: 'kaart bewerk', style: null }, rij,
            h('label', { class: 'veld' }, 'Naam', naamVeld),
            blokAccount(s),
            s.verjaardag_dag ? h('p', { class: 'klein', text: `🔒 Verjaardag ${verjaardagTekst(s)} staat vast. Wijzigen kan alleen via een verzoek van de speler, goedgekeurd door de commissieleider.` })
              : [h('span', { class: 'veld' }, 'Verjaardag (alleen dag en maand; staat daarna vast)'), kiezer],
            h('div', { class: 'knoppen' },
              h('button', { class: 'knop', text: 'Opslaan', onclick: async () => {
                try {
                  const v = waarde();
                  if (naamVeld.value.trim().length < 2) throw new Error('Vul een naam in');
                  await vraag(sb.from('spelers').update(s.verjaardag_dag ? { naam: naamVeld.value.trim() } : { naam: naamVeld.value.trim(), verjaardag_dag: v.dag, verjaardag_maand: v.maand }).eq('id', s.id));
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
        const rolKeuze = h('select', { 'aria-label': `Rol van ${p.email}`, disabled: beschermd || null }, [...new Set(['teamlid', 'beheerder', p.rol])].map((r) => h('option', { value: r, text: ROLNAAM[r], selected: r === p.rol })));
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

  // ---------- Startkaart voor nieuwe teamleden ----------
  const lees = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const bewaar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };
  // ---------- Meldingencentrum (belletje) ----------
  async function paginaBerichten() {
    if (!isTeamlid()) return paginaInloggen();
    await laadBerichten();
    const vorige = gelezenTot();
    if (st.berichten.length) bewaar('r1-gelezen', st.berichten[0].op);
    tekenKop('Ruinen 1 · blakers', 'Meldingen');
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
      h('p', { class: 'klein uitleg', text: 'Meldingen en de app gelden per telefoon. Wachtwoord, verjaardag en account gelden overal.' }),
      kaart({}, kaartKop('App op dit apparaat'), status(alsApp(), alsApp() ? 'Geïnstalleerd' : 'Nog niet op je beginscherm'), alsApp() ? null : h('a', { class: 'knop rand', href: '#/app', text: 'Hoe installeer ik de app?' })),
      blokWeergave(),
      await blokMeldingen(),
      blokWachtwoord(),
    ];
    if (ik) {
      const [kiezer, waarde] = verjaardagKiezer(ik, 'mijn-vj');
      const verzoeken = await vraag(sb.from('verjaardag_verzoeken').select('*').eq('speler_id', ik.id).order('ingediend_op', { ascending: false }).limit(3)).catch(() => []);
      const openV = verzoeken.find((v) => v.status === 'open');
      if (!ik.verjaardag_dag) {
        blokken.push(kaart({ class: 'accent' }, kaartKop('Mijn verjaardag'), status(false, 'Nog niet ingevuld'),
          h('p', { class: 'klein', text: 'Alleen dag en maand. Op je verjaardag krijg je automatisch je blaker 🎂. Let op: daarna staat hij vast; wijzigen kan alleen met goedkeuring van de commissieleider.' }), kiezer,
          h('button', { class: 'knop', text: 'Opslaan (staat daarna vast)', onclick: async () => {
            try { const v = waarde(); if (!v.dag) throw new Error('Kies dag en maand'); await vraag(sb.rpc('zet_mijn_verjaardag', { p_dag: v.dag, p_maand: v.maand })); await laadGebruiker(); melding('Verjaardag opgeslagen'); toon(); }
            catch (e) { melding(e.message); }
          } })));
      } else {
        const reden = h('input', { type: 'text', maxlength: 300, placeholder: 'Waarom klopt hij niet?', 'aria-label': 'Reden' });
        blokken.push(kaart({}, kaartKop('Mijn verjaardag', '🔒 staat vast'), status(true, verjaardagTekst(ik)),
          openV ? h('p', { class: 'klein let-op', text: `⏳ Je verzoek om ${openV.dag}-${openV.maand} wacht op de commissieleider.` })
            : h('details', { class: 'uitklap' }, h('summary', { text: 'Klopt niet? Vraag een wijziging aan' }), kiezer, reden,
              h('p', { class: 'klein', text: 'De commissieleider beslist en het hele team ziet het verzoek.' }),
              h('button', { class: 'knop rand', text: 'Verzoek indienen', onclick: async () => {
                try { const v = waarde(); if (!v.dag) throw new Error('Kies dag en maand'); await vraag(sb.rpc('vraag_verjaardag_wijziging', { p_dag: v.dag, p_maand: v.maand, p_reden: reden.value })); melding('Verzoek ingediend'); toon(); }
                catch (e) { melding(e.message); }
              } })),
          verzoeken.filter((v) => v.status !== 'open').slice(0, 1).map((v) => h('p', { class: 'klein', text: `Laatste verzoek ${v.status} door ${v.beslist_door_naam || 'commissieleider'}${v.toelichting ? ': “' + v.toelichting + '”' : ''}` }))));
      }
    }
    blokken.push(kaart({}, kaartKop('Account'), status(!!st.profiel.speler_id, st.profiel.speler_id ? `Gekoppeld aan ${spelerNaam(st.profiel.speler_id)}` : 'Nog niet aan een speler gekoppeld: vraag de beheerder'),
      h('p', { class: 'klein', text: `Ingelogd als ${st.profiel.email} · rol: ${ROLNAAM[st.profiel.rol] || st.profiel.rol}` }),
      h('button', { class: 'knop stil', text: 'Uitloggen', onclick: uitloggen })));
    return blokken;
  }
  // Weergave: automatisch (systeem), licht of donker; per apparaat bewaard
  function blokWeergave() {
    const nu = lees('r1-thema') || 'auto';
    const kies = (t) => {
      if (t === 'auto') { try { localStorage.removeItem('r1-thema'); } catch { /* */ } document.documentElement.removeAttribute('data-thema'); }
      else { bewaar('r1-thema', t); document.documentElement.setAttribute('data-thema', t); }
      toon();
    };
    return kaart({}, kaartKop('Weergave'),
      h('div', { class: 'keuze', role: 'group', 'aria-label': 'Weergave' }, [['auto', 'Automatisch'], ['licht', '☀️ Licht'], ['donker', '🌙 Donker']]
        .map(([t, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(nu === t), text: l, onclick: () => kies(t) }))),
      h('p', { class: 'klein', text: 'Automatisch volgt de instelling van je telefoon.' }));
  }
  const ROLNAAM = { teamlid: 'Teamlid', trainer: 'Trainer / aanvoerder', beheerder: 'Beheerder' };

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
        open.length > 1 ? h('button', { class: 'knop stil klein-knop', type: 'button', text: 'Alles aanvinken', onclick: () => vinkjes.forEach((v) => { v.checked = true; }) }) : null,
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
    blokken.push(h('p', { class: 'klein uitleg', text: 'Iedereen ziet alle indieningen, de foto’s en wie er besliste.' }));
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
          : g.speler === st.profiel?.speler_id && !enigeLeider() ? h('p', { class: 'klein let-op', text: 'Dit is je eigen indiening: een andere commissieleider moet hem beoordelen.' })
          : [g.speler === st.profiel?.speler_id ? h('p', { class: 'klein let-op', text: 'Je eigen indiening. Omdat je de enige commissieleider bent, mag je hem zelf beoordelen; dat is voor iedereen zichtbaar.' }) : null,
            h('div', { class: 'knoppen' },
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
      kaart({}, [['#/mijn', '🍺 Mijn blakers', 'Jouw overzicht en badges'], ['#/wrapped', '🎁 Mijn seizoen in cijfers', 'Jouw blakerjaar, Wrapped-stijl'], ['#/muur', '📸 Fotomuur', 'Alle inlosfoto\'s'], ['#/instellingen', '⚙️ Mijn instellingen', 'Meldingen, wachtwoord, account'], ['#/berichten', 'Meldingen', 'Alles wat de app je stuurde'], ['#/logboek', '📖 Logboek', 'Wie deed wat (voor iedereen zichtbaar)'],
        ...(alsApp() ? [] : [['#/app', 'Op je beginscherm', 'Blakers als eigen app']])].map(rij)),
      isBeheerder() ? kaart({}, rij(['#/beheer', 'Beheer', 'Teamleden, toegang en commissieleider, spelerslijst'])) : null,
    ];
  }
  async function paginaBlakerBeheer() {
    if (!isBeheerder()) return paginaInloggen();
    const leiders = await vraag(sb.from('profielen').select('id').eq('blakercommissie', true).eq('status', 'actief')).catch(() => []);
    const rij = ([href, t, sub]) => h('a', { class: 'rij', href }, h('span', { class: 'groei' }, h('b', { text: t }), h('span', { class: 'sub', text: sub })), h('span', { text: '→' }));
    return [kaart({}, kaartKop('Beheer'), [['#/beheer/toegang', 'Teamleden en toegang', 'uitnodigen, aanvragen, commissieleider aanwijzen'],
      ['#/beheer/spelers', 'Spelerslijst', 'namen van spelers (voor blakers)'], ['#/beheer/logboek', 'Logboek', 'wie wijzigde wat'],
      st.profiel?.eigenaar ? ['#/beheer/gebruikers', '📊 Gebruikers en verbruik', 'alleen voor de eigenaar: laatst actief, inlogs, Supabase-verbruik'] : null].filter(Boolean).map(rij)),
      leiders.length < 2 ? h('p', { class: 'waarschuwing', text: leiders.length ? 'Er is maar één commissieleider. Die mag daarom ook zijn eigen indieningen en bezwaren afhandelen (zichtbaar voor iedereen). Wijs een tweede aan als je dat liever niet hebt.' : 'Er is nog geen commissieleider. Wijs er minstens twee aan bij Teamleden en toegang.' }) : null,
      blokRegelInstelling(),
      h('p', { class: 'klein uitleg', text: 'Blakers en regels beheert de commissieleider, niet de beheerder.' })];
  }
  // Kort seintje "ik ben er" (alleen het tijdstip), voor de gebruikersstatistiek van de eigenaar
  let laatstGemeld = 0;
  function ikBenEr() {
    if (!isTeamlid() || document.visibilityState !== 'visible' || Date.now() - laatstGemeld < 5 * 60e3) return;
    laatstGemeld = Date.now();
    sb.rpc('ik_ben_er').then(() => {}, () => {});
  }
  document.addEventListener('visibilitychange', ikBenEr);

  // ---------- Eigenaar: gebruikers en Supabase-verbruik ----------
  const geleden = (t) => {
    if (!t) return 'nooit';
    const m = Math.round((Date.now() - new Date(t)) / 60e3);
    if (m < 5) return 'net nog';
    if (m < 60) return `${m} min geleden`;
    if (m < 24 * 60) return `${Math.round(m / 60)} uur geleden`;
    const d = Math.round(m / 1440);
    return d === 1 ? 'gisteren' : d < 60 ? `${d} dagen geleden` : new Date(t).toLocaleDateString('nl-NL');
  };
  const apparaatVan = (ua = '') => {
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
    return [br, os].filter(Boolean).join(' op ') || 'onbekend';
  };
  const grootte = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
  const methodeNaam = (m) => (m === 'otp' ? 'code per mail' : m === 'magiclink' ? 'inloglink' : /signup|invite/.test(m) ? 'uitnodiging' : /^pass/.test(m) ? 'wachtwoord' : m);
  const maat = (el, eig, pct) => { el.style[eig] = `${pct}%`; return el; }; // via CSSOM, past binnen de CSP
  function meter(label, waarde, max, tekst) {
    const pct = Math.min(100, (waarde / max) * 100);
    return h('div', { class: 'meter' }, h('div', { class: 'meter-kop' }, h('b', { text: label }), h('span', { class: 'sub', text: tekst })),
      h('div', { class: 'meter-balk', role: 'meter', 'aria-valuenow': String(Math.round(pct)), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': label },
        maat(h('span', { class: pct > 80 ? 'rood' : pct > 50 ? 'oranje' : '' }), 'width', Math.max(pct, 0.8))));
  }
  async function paginaGebruikers() {
    if (!st.profiel?.eigenaar) return kaart({}, h('p', { class: 'leeg', text: 'Deze pagina is alleen voor de eigenaar.' }));
    const d = await vraag(sb.rpc('gebruikers_statistiek'));
    const g = d.gebruikers || [];
    const sorteer = st.gebrSort || 'actief';
    g.sort((a, b) => (sorteer === 'naam' ? (a.naam || '').localeCompare(b.naam || '') : new Date(b.laatst_actief || 0) - new Date(a.laatst_actief || 0)));
    const binnen = (u) => g.filter((x) => x.status === 'actief' && x.laatst_actief && Date.now() - new Date(x.laatst_actief) < u * 3600e3).length;
    const tegel = (n, t) => h('div', { class: 'tegel' }, h('span', { class: 'cijfer', text: String(n) }), h('span', { class: 'sub', text: t }));
    const pd = d.per_dag || [];
    const maxDag = Math.max(1, ...pd.map((x) => x.n));
    const v = d.verbruik || {};
    const opslag = (v.opslag || []).reduce((t, b) => t + Number(b.bytes), 0);
    const BUCKET = { bewijzen: 'inlosfoto\'s', backups: 'back-ups', logos: 'logo\'s', publiceer: 'publiceren' };
    const stip = (t) => { const u = t ? (Date.now() - new Date(t)) / 3600e3 : 1e9; return h('span', { class: 'stip ' + (u < 1 ? 'groen' : u < 24 * 7 ? 'geel' : 'grijs'), 'aria-hidden': 'true' }); };
    return [
      h('p', { class: 'klein uitleg', text: 'Alleen jij als eigenaar ziet deze pagina. "Laatst actief" is wanneer iemand de app voor het laatst open had.' }),
      h('div', { class: 'tegels' }, tegel(st.online || 0, 'nu online'), tegel(binnen(24), 'vandaag actief'), tegel(binnen(24 * 7), 'deze week'),
        tegel(g.filter((x) => x.status === 'actief').length, 'accounts'), tegel(g.filter((x) => x.push > 0).length, 'met push'), tegel(g.filter((x) => x.wachtwoord).length, 'met wachtwoord')),
      kaart({}, kaartKop('Actieve gebruikers per dag', 'laatste 30 dagen'),
        h('div', { class: 'staafjes', role: 'img', 'aria-label': `Actieve gebruikers per dag, hoogste ${maxDag}` }, pd.map((x) => maat(h('span', { class: 'staaf', title: `${new Date(x.dag).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })}: ${x.n}` }), 'height', Math.max(4, (x.n / maxDag) * 100)))),
        h('div', { class: 'staaf-as' }, h('span', { text: pd[0] ? KORT(pd[0].dag) : '' }), h('span', { text: 'vandaag' }))),
      kaart({}, kaartKop('Gebruikers', `${g.length}`),
        h('div', { class: 'keuze', role: 'group', 'aria-label': 'Sorteren' }, [['actief', 'Laatst actief'], ['naam', 'Naam']].map(([k, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(sorteer === k), text: l, onclick: () => { st.gebrSort = k; toon(); } }))),
        g.map((u) => h('details', { class: 'gebruiker' + (u.status !== 'actief' ? ' uit' : '') },
          h('summary', {}, stip(u.laatst_actief), h('span', { class: 'groei' }, h('b', { text: (u.naam || u.email) + (u.eigenaar ? ' ⭐' : '') }),
            h('span', { class: 'sub', text: [u.status !== 'actief' ? 'geblokkeerd' : geleden(u.laatst_actief), apparaatVan(u.apparaat || '')].join(' · ') })),
            h('span', { class: 'sub', text: `${u.dagen30}/30 d` })),
          h('dl', { class: 'gegevens' },
            [['E-mail', u.email], ['Rol', [u.rol, u.blakercommissie ? 'commissieleider' : null, u.eigenaar ? 'eigenaar' : null].filter(Boolean).join(', ')],
              ['Speler gekoppeld', u.gekoppeld ? 'ja' : 'nee'], ['Account sinds', new Date(u.aangemaakt).toLocaleDateString('nl-NL')],
              ['Laatste inlog', u.laatste_inlog ? `${geleden(u.laatste_inlog)}${u.methode ? ' met ' + methodeNaam(u.methode) : ''}` : 'nooit'],
              ['Wachtwoord', u.wachtwoord ? 'ingesteld' : 'nee (logt in met code)'], ['Ingelogde apparaten', String(u.sessies)], ['Pushmeldingen', u.push ? `aan op ${u.push} apparaat${u.push > 1 ? 'en' : ''}` : 'uit'],
              ['Actief laatste 30 dagen', `${u.dagen30} dag${u.dagen30 === 1 ? '' : 'en'}`], ['Bijdragen', `${u.gegeven} blakers gegeven · ${u.indieningen} inlosfoto's · ${u.proosten} proosten`]]
              .flatMap(([k, w]) => [h('dt', { text: k }), h('dd', { text: w })]))))),
      kaart({}, kaartKop('Supabase-verbruik', 'gratis abonnement'),
        meter('Database', v.db_bytes || 0, 500e6, `${grootte(v.db_bytes || 0)} van 500 MB`),
        meter('Bestandsopslag', opslag, 1e9, `${grootte(opslag)} van 1 GB`),
        h('div', { class: 'klein' }, (v.opslag || []).map((b) => h('div', { class: 'rij dun' }, h('span', { class: 'groei', text: BUCKET[b.bucket] || b.bucket }), h('span', { class: 'sub', text: `${b.n} bestanden · ${grootte(Number(b.bytes))}` })))),
        h('div', { class: 'tegels klein-tegels' }, tegel(v.rijen?.blakers ?? 0, 'blakers'), tegel(v.rijen?.indieningen ?? 0, 'indieningen'), tegel(v.rijen?.berichten ?? 0, 'berichten'), tegel(v.rijen?.pushapparaten ?? 0, 'pushapparaten')),
        h('p', { class: 'klein', text: `Functie-aanroepen: ${v.functies_6u ?? 0} in de laatste 6 uur (≈ ${Math.round((v.functies_6u ?? 0) * 4 * 30)} per maand, limiet 500.000). Geplande taken: ${v.cron_24u ?? 0} keer gedraaid in 24 uur${v.cron_fouten_24u ? `, ${v.cron_fouten_24u} mislukt ⚠️` : ', geen fouten'}.` }),
        h('p', { class: 'klein uitleg', text: 'Dataverkeer (limiet 5 GB per maand) is hier niet te meten; dat staat in het Supabase-dashboard onder Usage. Na een week zonder enige activiteit zet Supabase een gratis project op pauze; met dagelijks gebruik gebeurt dat niet.' }),
        d.aanvragen_open ? h('a', { class: 'kaart rij', href: '#/beheer/toegang' }, h('b', { class: 'groei', text: `${d.aanvragen_open} open toegangsaanvra${d.aanvragen_open > 1 ? 'gen' : 'ag'}` }), h('span', { text: '→' })) : null),
    ];
  }
  function blokRegelInstelling() {
    const nu = st.instellingen.regel_van ?? 'maand';
    const kies = async (w) => {
      try { await vraag(sb.from('instellingen').upsert({ sleutel: 'regel_van', waarde: w })); st.instellingen.regel_van = w; melding(w === 'uit' ? 'Regel van de week/maand staat uit' : `Elke ${w} een regel in de schijnwerpers`); toon(); }
      catch (e) { melding(e.message); }
    };
    return kaart({}, kaartKop('📜 Regel in de schijnwerpers'),
      h('p', { class: 'klein', text: 'Telkens één regel uit de statuten bovenaan, met hoe vaak hij dit seizoen is gegeven. Het team krijgt er een melding van (maandag of de 1e van de maand, 10:00).' }),
      h('div', { class: 'keuze', role: 'group', 'aria-label': 'Regel van de week of maand' }, [['uit', 'Uit'], ['week', 'Per week'], ['maand', 'Per maand']]
        .map(([w, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(nu === w), text: l, onclick: () => kies(w) }))));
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

  // Toegangsaanvraag afhandelen vanuit de knop in de pushmelding
  async function verwerkAanvraag(id, goed) {
    if (!isBeheerder()) { melding('Alleen een beheerder kan aanvragen afhandelen. Log in als beheerder.'); return; }
    const { data, error } = await sb.functions.invoke('beheer', { body: { actie: goed ? 'goedkeuren' : 'afwijzen', id } });
    if (error) {
      let t = error.message; try { t = (await error.context.json()).fout || t; } catch { /* */ }
      melding(/niet gevonden/i.test(t) ? 'Deze aanvraag is al afgehandeld (misschien door een andere beheerder).' : nlFout(t));
      return;
    }
    melding(goed ? `Toegestaan: ${data?.ok || 'er is een uitnodiging verstuurd'}` : 'Aanvraag afgewezen');
  }
  // ---------- Router ----------
  const ROUTES = [
    [/^$/, paginaBlakers, 'Blakers'], [/^indienen$/, paginaIndienen, 'Indienen'], [/^(indieningen|beoordelen)$/, paginaBeoordelen, 'Indieningen'],
    [/^statuten$/, paginaStatuten, 'Regels'], [/^meer$/, paginaBlakerMeer, 'Meer'], [/^instellingen$/, paginaInstellingen, 'Mijn instellingen'],
    [/^berichten$/, paginaBerichten, 'Meldingen'], [/^inloggen$/, paginaInloggen, 'Inloggen'], [/^app$/, paginaApp, 'Op je beginscherm'],
    [/^beheer$/, paginaBlakerBeheer, 'Beheer'], [/^beheer\/toegang$/, paginaToegang, 'Teamleden en toegang'], [/^beheer\/spelers$/, paginaSpelers, 'Spelerslijst'], [/^beheer\/gebruikers$/, paginaGebruikers, 'Gebruikers en verbruik'],
    [/^(beheer[/])?logboek$/, paginaLogboek, 'Logboek'], [/^mijn$/, paginaMijn, 'Mijn blakers'], [/^seizoen$/, paginaSeizoen, 'Seizoen afsluiten'], [/^geven$/, paginaGeven, 'Blaker geven'],
    [/^muur$/, paginaMuur, 'Fotomuur'], [/^wrapped(?:\/(\d{4}-\d{4}))?$/, paginaWrapped, 'Mijn seizoen'],
  ];
  let bezig = 0;
  let vorigeRoute = null;
  async function toon() {
    const nr = ++bezig;
    let route = location.hash.replace(/^#\/?/, '');
    if (route.includes('?')) {
      const [pad, q] = route.split('?');
      route = pad; history.replaceState(null, '', '#/' + route);
      const p = new URLSearchParams(q);
      if (pad === 'beheer/toegang' && p.get('aanvraag') && ['goed', 'af'].includes(p.get('actie'))) await verwerkAanvraag(p.get('aanvraag'), p.get('actie') === 'goed');
    }
    const lijst = ROUTES;
    const gevonden = lijst.find(([re]) => re.test(route)) || lijst[0];
    const [re, pagina, titel] = gevonden;
    const arg = route.match(re)?.[1];
    tekenKop('Ruinen 1 · blakers', titel);
    tekenTabbalk(route);
    const main = $('#inhoud');
    // Zelfde pagina opnieuw tekenen (na een wijziging)? Dan blijft alles staan tot het nieuwe klaar is en houden we de scrollpositie vast
    const zelfde = route === vorigeRoute && main.childElementCount > 0;
    const y = window.scrollY;
    vorigeRoute = route;
    // Duurt het laden van een nieuwe pagina even? Dan grijze vlakken in de vorm van kaarten (springt minder dan 'Laden…')
    const wachter = zelfde ? null : setTimeout(() => { if (nr === bezig) main.replaceChildren(...skelet()); }, 160);
    try {
      const blokken = await pagina(arg);
      clearTimeout(wachter);
      if (nr !== bezig) return;
      if (zelfde) main.style.minHeight = `${main.offsetHeight}px`;   // voorkomt een sprong tijdens het vervangen
      main.replaceChildren(...[blokken].flat(Infinity).filter(Boolean));
      if (zelfde) { window.scrollTo(0, y); requestAnimationFrame(() => { main.style.minHeight = ''; window.scrollTo(0, y); }); }
    } catch (e) {
      clearTimeout(wachter);
      if (nr !== bezig) return;
      main.replaceChildren(kaart({}, h('p', { class: 'waarschuwing', text: 'Er ging iets mis bij het laden. Probeer het opnieuw.' }), h('p', { class: 'klein', text: e.message })));
    }
    document.title = titel === 'Blakers' ? 'Blakers · Ruinen 1' : `${titel} · Blakers`;
  }

  // Vegen tussen de tabbladen (zoals in sport-apps). Niet in tabellen, formulieren of als er tekst geselecteerd wordt.
  let veeg = null;
  const skelet = () => ['b1', 'b2', 'b3'].map((k) => h('div', { class: 'kaart skelet', 'aria-hidden': 'true' }, h('span', { class: 'balk kort' }), h('span', { class: 'balk ' + k })));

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
    startOnline();
    ikBenEr();
  }
  // Wie is er nu online: alleen het aantal, geen namen. Via Supabase Realtime (presence); niets wordt opgeslagen.
  let onlineKanaal = null;
  function tekenOnline() {
    const el = $('#online');
    if (el) { el.lastChild.textContent = `${st.online} online`; el.setAttribute('aria-label', `${st.online} nu online`); }
    else tekenKop($('#kop-boven').textContent, $('#kop-titel').textContent);
  }
  function startOnline() {
    if (!isTeamlid()) { if (onlineKanaal) { sb.removeChannel(onlineKanaal); onlineKanaal = null; st.online = 0; } return; }
    if (onlineKanaal) return;
    onlineKanaal = sb.channel('online', { config: { presence: { key: st.profiel.id } } });
    onlineKanaal.on('presence', { event: 'sync' }, () => { st.online = Object.keys(onlineKanaal.presenceState()).length; tekenOnline(); })
      .subscribe(async (status) => { if (status === 'SUBSCRIBED' && document.visibilityState === 'visible') await onlineKanaal.track({}); });
    // App op de achtergrond = niet meer 'nu online'
    document.addEventListener('visibilitychange', () => {
      if (!onlineKanaal) return;
      if (document.visibilityState === 'visible') onlineKanaal.track({}); else onlineKanaal.untrack();
    });
  }
  window.addEventListener('hashchange', () => { toon(); window.scrollTo(0, 0); });
  sb.auth.onAuthStateChange((gebeurtenis) => { if (gebeurtenis === 'SIGNED_IN' || gebeurtenis === 'SIGNED_OUT') setTimeout(start, 0); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(BASIS + 'sw.js', { scope: BASIS || './' }).catch(() => {});
  start();
})();
