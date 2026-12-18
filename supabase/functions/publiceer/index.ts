// Publiceert bestanden als één commit naar GitHub (ruinen1/ruinen1.github.io, main).
// Grote bestanden komen in delen binnen (één deel per versie van deze functie) en worden eerst in de
// besloten opslag 'publiceer' bewaard. Zodra alle delen er zijn, volgt de commit en wordt de opslag opgeruimd.
// Alleen aan te roepen met het ophaalgeheim. Het GitHub-token staat als geheim GITHUB_TOKEN in Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { BERICHT, OVERZICHT, DELEN } from './deel.ts';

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
    // 3. Eén commit
    const ref = await gh('/git/ref/heads/main');
    const basis = await gh(`/git/commits/${ref.object.sha}`);
    const tree = [];
    for (const [pad, inhoud] of bestanden) {
      const blob = await gh('/git/blobs', 'POST', { content: inhoud, encoding: 'utf-8' });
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
