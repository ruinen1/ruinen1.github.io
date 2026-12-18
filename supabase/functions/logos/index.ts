// Hulpfunctie voor clublogo's van tegenstanders (alleen aan te roepen met het ophaalgeheim).
//   { actie: 'zoek', url }            -> mogelijke logo-afbeeldingen op een clubsite
//   { actie: 'bewaar', naam, url }    -> logo ophalen, controleren en in de opslag 'logos' zetten
//   { actie: 'bewaar_data', naam, data, versie } -> aangeleverd PNG-logo (base64) opslaan onder een nieuwe naam
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseHTML } from 'npm:linkedom@0.18.12';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const UA = 'Mozilla/5.0 (compatible; Ruinen1-teamsite/1.0; +https://ruinen1.github.io)';
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/gif': 'gif' };
const antwoord = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const slug = (s: string) => s.toLowerCase().replace(/\s+\d+$/, '').normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function zoek(url: string) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  const html = await r.text();
  // deno-lint-ignore no-explicit-any
  const doc = (parseHTML(html) as any).document;
  const basis = r.url || url;
  const abs = (u: string | null) => { try { return u ? new URL(u, basis).href : null; } catch { return null; } };
  const uit: { bron: string; url: string; info: string }[] = [];
  const voeg = (bron: string, u: string | null, info = '') => { const a = abs(u); if (a && !uit.some((x) => x.url === a)) uit.push({ bron, url: a, info: info.slice(0, 120) }); };
  // deno-lint-ignore no-explicit-any
  for (const img of [...doc.querySelectorAll('img')] as any[]) {
    const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
    const extra = `${img.getAttribute('alt') ?? ''} ${img.getAttribute('class') ?? ''} ${img.parentElement?.getAttribute('class') ?? ''} ${img.parentElement?.getAttribute('href') ?? ''}`;
    if (/logo|embleem|clublogo|wapen|header/i.test(src + ' ' + extra)) voeg('img', src, extra.trim());
  }
  // deno-lint-ignore no-explicit-any
  for (const l of [...doc.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]')] as any[]) voeg('icoon', l.getAttribute('href'), `${l.getAttribute('rel')} ${l.getAttribute('sizes') ?? ''}`);
  voeg('og:image', doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? null);
  return { status: r.status, eindadres: basis, titel: doc.querySelector('title')?.textContent?.trim() ?? '', kandidaten: uit.slice(0, 15) };
}

async function bewaar(naam: string, url: string) {
  const { data: t } = await db.from('tegenstanders').select('naam').eq('naam', naam).maybeSingle();
  if (!t) return { fout: `Onbekende tegenstander: ${naam}` };
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/*' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!r.ok) return { fout: `Status ${r.status}` };
  const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = TYPES[type];
  if (!ext) return { fout: `Geen ondersteund plaatje (${type || 'onbekend type'})` };
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > 1_000_000) return { fout: `Te groot (${bytes.length} bytes)` };
  if (ext === 'svg' && /<script|on\w+\s*=/i.test(new TextDecoder().decode(bytes))) return { fout: 'SVG met scripts geweigerd' };
  const pad = `${slug(naam)}.${ext}`;
  const { error } = await db.storage.from('logos').upload(pad, bytes, { contentType: type, upsert: true, cacheControl: '604800' });
  if (error) return { fout: error.message };
  await db.from('tegenstanders').update({ logo_pad: pad }).eq('naam', naam);
  return { ok: true, pad, bytes: bytes.length, type };
}

async function bewaarData(naam: string, data: string, versie: string) {
  const { data: t } = await db.from('tegenstanders').select('naam').eq('naam', naam).maybeSingle();
  if (!t) return { fout: `Onbekende tegenstander: ${naam}` };
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  if (bytes.length > 300_000) return { fout: `Te groot (${bytes.length} bytes)` };
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
  if (!png) return { fout: 'Geen PNG' };
  // Nieuwe bestandsnaam per versie, zodat browsers niet het oude logo uit hun cache blijven tonen
  const pad = `${slug(naam)}-${versie.replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'v2'}.png`;
  const { error } = await db.storage.from('logos').upload(pad, bytes, { contentType: 'image/png', upsert: true, cacheControl: '604800' });
  if (error) return { fout: error.message };
  await db.from('tegenstanders').update({ logo_pad: pad }).eq('naam', naam);
  return { ok: true, pad, bytes: bytes.length };
}

Deno.serve(async (req) => {
  const { data: ok } = await db.rpc('ophaal_geheim_klopt', { p_geheim: req.headers.get('x-ophaal-geheim') ?? '' });
  if (!ok) return antwoord({ fout: 'Niet toegestaan' }, 401);
  try {
    const b = await req.json();
    if (b.actie === 'zoek') return antwoord(await zoek(String(b.url)));
    if (b.actie === 'bewaar') return antwoord(await bewaar(String(b.naam), String(b.url)));
    if (b.actie === 'bewaar_data') return antwoord(await bewaarData(String(b.naam), String(b.data), String(b.versie ?? 'v2')));
    return antwoord({ fout: 'Onbekende actie' }, 400);
  } catch (e) {
    return antwoord({ fout: String(e) }, 500);
  }
});
