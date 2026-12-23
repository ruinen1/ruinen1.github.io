// Service worker: bewaart alleen de vaste bestanden van de site (geen spelersgegevens)
// en laat pushmeldingen zien.
const VERSIE = 'r1-shell-v24';
const BESTANDEN = ['./', 'index.html', 'blakers/', 'blakers/manifest.webmanifest', 'blakers/icons/blakers-192.png', 'css/site.css', 'js/app.js', 'js/config.js', 'js/thema.js', 'js/vendor/supabase.js',
  'manifest.webmanifest', 'icons/logo-96.png', 'icons/icon-192.png',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSIE).then((c) => c.addAll(BESTANDEN)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSIE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Eerst het netwerk (altijd de nieuwste versie), bij geen verbinding de bewaarde kopie.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const kopie = r.clone(); caches.open(VERSIE).then((c) => c.put(e.request, kopie)); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});

// Pushmelding tonen. De inhoud komt van onze eigen functie 'meldingen'.
// Meldingen van dezelfde soort worden samengevoegd tot één melding ("🍺 3 nieuwe blakers") zolang de vorige nog op het scherm staat.
// Meldingen met knoppen (toegangsaanvragen) en beveiligingsmeldingen blijven altijd los.
const GROEPTITEL = {
  blaker_nieuw: (n) => `🍺 ${n} nieuwe blakers`, inlossen: (n) => `📸 ${n} meldingen over inlossingen`, bezwaar: (n) => `⚖️ ${n} meldingen over bezwaren`,
  wijziging: (n) => `✏️ ${n} wijzigingen door de commissie`, verjaardag: (n) => `🎂 ${n} verjaardagsmeldingen`, herinnering: (n) => `⏰ ${n} herinneringen`,
};
const LOS = ['beveiliging', 'toegang'];
async function toonMelding(m) {
  const url = typeof m.url === 'string' && m.url.startsWith(self.registration.scope) ? m.url : self.registration.scope;
  const acties = Array.isArray(m.acties) ? m.acties.filter((x) => ['ja', 'nee', 'goed', 'af'].includes(x?.action)).slice(0, 2).map((x) => ({ action: x.action, title: String(x.title).slice(0, 30) })) : [];
  const basis = { icon: 'icons/icon-192.png', badge: 'icons/badge-96.png' };
  if (acties.length || !m.soort || LOS.includes(m.soort)) {
    return self.registration.showNotification(m.titel || 'Ruinen 1', { ...basis, body: m.tekst || '', tag: m.tag || undefined, data: { url }, actions: acties });
  }
  const tag = 'groep-' + m.soort;
  const oud = (await self.registration.getNotifications({ tag }))[0];
  const items = [...(oud?.data?.items || []), { titel: m.titel || '', tekst: m.tekst || '' }].slice(-8);
  if (items.length === 1) {
    return self.registration.showNotification(m.titel || 'Ruinen 1', { ...basis, body: m.tekst || '', tag, renotify: true, data: { url, items } });
  }
  const kort = (t) => (t.length > 90 ? t.slice(0, 88) + '…' : t);
  const regels = items.slice().reverse().slice(0, 5).map((x) => '• ' + kort(m.soort === 'blaker_nieuw' ? x.tekst : `${x.titel.replace(/^\S+\s/, '')}: ${x.tekst}`));
  if (items.length > 5) regels.push(`en nog ${items.length - 5}…`);
  const titel = (GROEPTITEL[m.soort] || ((n) => `🔔 ${n} nieuwe meldingen`))(items.length);
  return self.registration.showNotification(titel, { ...basis, body: regels.join('\n'), tag, renotify: true, data: { url: items.length > 1 ? self.registration.scope : url, items } });
}
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { tekst: e.data ? e.data.text() : '' }; }
  e.waitUntil(toonMelding(m));
});
// Tikken op de melding: open (of focus) de site op de juiste pagina
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  let url = e.notification.data?.url || self.registration.scope;
  // Gekozen knop: de app verwerkt het antwoord (de gebruiker moet ingelogd zijn)
  if (['ja', 'nee'].includes(e.action) && /#\/w\/[0-9a-f-]{36}$/.test(url)) url += '?antwoord=' + e.action;
  // Toegangsaanvraag direct toestaan of afwijzen (de app voert het uit, alleen als je beheerder bent)
  if (['goed', 'af'].includes(e.action) && /#\/beheer\/toegang\?aanvraag=[\w-]+$/.test(url)) url += '&actie=' + e.action;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lijst) => {
    for (const c of lijst) if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
