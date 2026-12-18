// Publiceert bestanden als één commit naar GitHub (ruinen1/ruinen1.github.io, main).
// Grote bestanden komen in delen binnen (één deel per versie van deze functie) en worden eerst in de
// besloten opslag 'publiceer' bewaard. Zodra alle delen er zijn, volgt de commit en wordt de opslag opgeruimd.
// Alleen aan te roepen met het ophaalgeheim. Het GitHub-token staat als geheim GITHUB_TOKEN in Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { BERICHT, OVERZICHT, DELEN } from './deel.ts';
import * as D from './deel.ts';
import { Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const REPO = 'ruinen1/ruinen1.github.io';
const OPSLAG = 'publiceer';
const antwoord = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const deelNaam = (pad: string, nr: number) => `${pad.replaceAll('/', '__')}.${String(nr).padStart(3, '0')}`;

async function gh(pad: string, methode = 'GET', body?: unknown) {
  const r = await fetch(`https://api.github.com/repos/${REPO}${pad}`, {
    method: methode, body: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: `Bearer ${Deno.env.get('GITHUB_TOKEN')}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ruinen1-publiceer', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`GitHub ${methode} ${pad}: ${r.status} ${j?.message ?? ''}`);
  return j;
}

// Meldingsicoon (badge): wit silhouet van een bierpul op transparant; Android gebruikt alleen de vorm
function badgeIcoon(z: number) {
  const W = 96, img = new Image(W, W).fill(0x00000000), WIT = Image.rgbaToColor(255, 255, 255, 255), LEEG = 0x00000000;
  const vlak = (x0: number, y0: number, x1: number, y1: number, r: number, kleur: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = Math.max(x0 + r - x, 0, x - (x1 - r)), dy = Math.max(y0 + r - y, 0, y - (y1 - r));
      if (dx * dx + dy * dy <= r * r) img.setPixelAt(x, y, kleur);
    }
  };
  vlak(20, 30, 62, 88, 6, WIT);                       // glas
  vlak(58, 42, 84, 76, 12, WIT); vlak(64, 50, 76, 68, 5, LEEG);   // oor
  for (const [cx, cy, r] of [[28, 26, 11], [42, 21, 12], [56, 27, 10]]) img.drawCircle(cx, cy, r, WIT);   // schuim
  for (const x of [32, 41, 50]) vlak(x, 46, x + 3, 80, 1, LEEG);   // strepen in het glas
  return z === W ? img : img.resize(z, z);
}

// Blakers-icoon: het clubicoon met een amber achtergrond en een bierpul rechtsonder
async function blakerIcoon(png: Uint8Array) {
  const img = await Image.decode(png) as Image;
  const AMBER = Image.rgbaToColor(232, 180, 0, 255), NAVY = Image.rgbaToColor(38, 49, 79, 255), WIT = Image.rgbaToColor(255, 255, 255, 255);
  const BIER = Image.rgbaToColor(255, 196, 30, 255), SCHUIM = Image.rgbaToColor(255, 236, 170, 255);
  for (let y = 1; y <= 512; y++) for (let x = 1; x <= 512; x++) {
    if (y > 478) continue;
    const [r, g, b] = Image.colorToRGBA(img.getPixelAt(x, y));
    if (Math.abs(r - 38) < 22 && Math.abs(g - 49) < 22 && Math.abs(b - 79) < 26 && Math.hypot(x - 256, y - 232) > 205) img.setPixelAt(x, y, AMBER);
  }
  const vlak = (x0: number, y0: number, x1: number, y1: number, r: number, kleur: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = Math.max(x0 + r - x, 0, x - (x1 - r)), dy = Math.max(y0 + r - y, 0, y - (y1 - r));
      if (dx * dx + dy * dy <= r * r) img.setPixelAt(x, y, kleur);
    }
  };
  const ox = 330, oy = 300;
  vlak(ox - 8, oy - 8, ox + 176, oy + 186, 40, NAVY);
  vlak(ox + 108, oy + 70, ox + 150, oy + 140, 18, WIT); vlak(ox + 117, oy + 79, ox + 141, oy + 131, 10, NAVY);   // oor
  vlak(ox + 18, oy + 40, ox + 112, oy + 165, 14, WIT); vlak(ox + 25, oy + 47, ox + 105, oy + 158, 9, BIER);     // glas
  for (const k of [46, 68, 90]) vlak(ox + k - 2, oy + 75, ox + k + 2, oy + 150, 2, SCHUIM);
  for (const [cx, cy, r] of [[36, 37, 24], [68, 32, 24], [98, 39, 22]]) img.drawCircle(ox + cx, oy + cy, r, WIT);
  return img;
}

Deno.serve(async (req) => {
  const { data: ok } = await db.rpc('ophaal_geheim_klopt', { p_geheim: req.headers.get('x-ophaal-geheim') ?? '' });
  if (!ok) return antwoord({ fout: 'Niet toegestaan' }, 401);
  if (!Deno.env.get('GITHUB_TOKEN')) return antwoord({ fout: 'GITHUB_TOKEN ontbreekt' }, 500);
  try {
    // 1. De delen uit deze versie bewaren
    for (const [pad, nr, inhoud] of DELEN) {
      const { error } = await db.storage.from(OPSLAG).upload(deelNaam(pad, nr), new Blob([inhoud], { type: 'text/plain;charset=utf-8' }), { upsert: true, contentType: 'text/plain;charset=utf-8' });
      if (error) throw new Error(error.message);
    }
    // 2. Compleet? Dan alles samenvoegen
    const bestanden: [string, string][] = [];
    for (const [pad, aantal] of OVERZICHT) {
      let tekst = '';
      for (let nr = 0; nr < aantal; nr++) {
        const { data, error } = await db.storage.from(OPSLAG).download(deelNaam(pad, nr));
        if (error || !data) return antwoord({ ok: true, wacht: `${pad} deel ${nr + 1} van ${aantal} ontbreekt nog` });
        tekst += await data.text();
      }
      bestanden.push([pad, tekst]);
    }
    // Iconen die hier worden gemaakt (afbeeldingen kunnen niet als tekst mee): [pad, grootte, maskable]
    const gemaakt: [string, Uint8Array][] = [];
    const GEMAAKT = ((D as Record<string, unknown>).GEMAAKT ?? []) as [string, number, boolean][];
    if (GEMAAKT.length) {
      const r = await fetch(`https://raw.githubusercontent.com/${REPO}/main/site/icons/icon-512.png`);
      if (!r.ok) throw new Error('Basisicoon niet gevonden');
      const basis = await blakerIcoon(new Uint8Array(await r.arrayBuffer()));
      for (const [pad, grootte, maskable] of GEMAAKT) {
        if (pad.includes('badge')) { gemaakt.push([pad, await badgeIcoon(grootte).encode(9)]); continue; }
        let img = basis.clone();
        if (maskable) { const m = new Image(512, 512).fill(Image.rgbaToColor(232, 180, 0, 255)); m.composite(img.resize(410, 410), 51, 51); img = m; }
        if (grootte !== 512) img = img.resize(grootte, grootte);
        gemaakt.push([pad, await img.encode(9)]);
      }
    }
    // 3. Eén commit
    const ref = await gh('/git/ref/heads/main');
    const basis = await gh(`/git/commits/${ref.object.sha}`);
    const tree = [];
    for (const [pad, inhoud] of bestanden) {
      // Afbeeldingen komen als base64 binnen
      const blob = await gh('/git/blobs', 'POST', { content: inhoud, encoding: /\.(png|jpg|webp|ico)$/.test(pad) ? 'base64' : 'utf-8' });
      tree.push({ path: pad, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (const [pad, bytes] of gemaakt) {
      let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
      const blob = await gh('/git/blobs', 'POST', { content: btoa(bin), encoding: 'base64' });
      tree.push({ path: pad, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const boom = await gh('/git/trees', 'POST', { base_tree: basis.tree.sha, tree });
    let commit = ref.object.sha;
    if (boom.sha !== basis.tree.sha) {
      commit = (await gh('/git/commits', 'POST', { message: BERICHT, tree: boom.sha, parents: [ref.object.sha] })).sha;
      await gh('/git/refs/heads/main', 'PATCH', { sha: commit, force: false });
    }
    // 4. Opruimen
    const { data: rest } = await db.storage.from(OPSLAG).list('', { limit: 1000 });
    if (rest?.length) await db.storage.from(OPSLAG).remove(rest.map((o) => o.name));
    return antwoord({ ok: true, commit, bestanden: bestanden.length, ongewijzigd: boom.sha === basis.tree.sha });
  } catch (e) {
    return antwoord({ fout: String(e instanceof Error ? e.message : e) }, 500);
  }
});
