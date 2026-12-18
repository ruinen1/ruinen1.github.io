// Beheer van toegang: uitnodigen, aanvragen goedkeuren of afwijzen, toegang intrekken.
// Alleen voor ingelogde, actieve beheerders.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SITE = 'https://ruinen1.github.io/';
const TOEGESTANE_HERKOMST = ['https://ruinen1.github.io', 'http://localhost:8000'];

function cors(req: Request) {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': TOEGESTANE_HERKOMST.includes(o) ? o : TOEGESTANE_HERKOMST[0],
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

const geldigEmail = (e: unknown): e is string => typeof e === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 200;

const GEEN_EIGENAAR = 'Dit account is eigenaar en kan alleen door een eigenaar worden aangepast';

async function uitnodigen(email: string, rol: 'teamlid' | 'trainer' | 'beheerder', door: string, doorEigenaar: boolean) {
  email = email.trim().toLowerCase();
  const { data: bestaand } = await db.from('profielen').select('id,eigenaar,rol,status').eq('email', email).maybeSingle();
  if (bestaand?.eigenaar && !doorEigenaar && (bestaand.rol !== rol || bestaand.status !== 'actief')) throw new Error(GEEN_EIGENAAR);
  await db.from('uitnodigingen').upsert({ email, rol, uitgenodigd_door: door });
  if (bestaand) {
    // Bestaand account: weer actief maken met de gekozen rol
    const { error } = await db.from('profielen').update({ status: 'actief', rol }).eq('id', bestaand.id);
    if (error) throw new Error(error.message);
    return 'bestaand account geactiveerd';
  }
  const { error } = await db.auth.admin.inviteUserByEmail(email, { redirectTo: SITE });
  if (error) throw new Error(error.message);
  return 'uitnodiging verstuurd';
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: h });
  const antwoord = (body: unknown, status = 200) => Response.json(body, { status, headers: h });

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: gebruiker } = await db.auth.getUser(jwt);
  if (!gebruiker?.user) return antwoord({ fout: 'Niet ingelogd' }, 401);
  const { data: profiel } = await db.from('profielen').select('rol,status,eigenaar').eq('id', gebruiker.user.id).maybeSingle();
  if (profiel?.rol !== 'beheerder' || profiel?.status !== 'actief') return antwoord({ fout: 'Alleen voor beheerders' }, 403);
  const door = gebruiker.user.id;
  const doorEigenaar = profiel.eigenaar === true;

  try {
    const { actie, email, rol, id } = await req.json();
    if (actie === 'uitnodigen') {
      if (!geldigEmail(email)) return antwoord({ fout: 'Ongeldig e-mailadres' }, 400);
      return antwoord({ ok: await uitnodigen(email, rol === 'beheerder' || rol === 'trainer' ? rol : 'teamlid', door, doorEigenaar) });
    }
    if (actie === 'goedkeuren' || actie === 'afwijzen') {
      const { data: a } = await db.from('toegangsaanvragen').select('*').eq('id', id).eq('status', 'open').maybeSingle();
      if (!a) return antwoord({ fout: 'Aanvraag niet gevonden' }, 404);
      const melding = actie === 'goedkeuren' ? await uitnodigen(a.email, 'teamlid', door, doorEigenaar) : 'afgewezen';
      await db.from('toegangsaanvragen').update({
        status: actie === 'goedkeuren' ? 'goedgekeurd' : 'afgewezen', behandeld_door: door, behandeld_op: new Date().toISOString(),
      }).eq('id', id);
      return antwoord({ ok: melding });
    }
    if (actie === 'intrekken') {
      const { data: p } = await db.from('profielen').select('id,email,eigenaar').eq('id', id).maybeSingle();
      if (!p) return antwoord({ fout: 'Account niet gevonden' }, 404);
      if (p.eigenaar && !doorEigenaar) return antwoord({ fout: GEEN_EIGENAAR }, 403);
      const { error } = await db.from('profielen').update({ status: 'geblokkeerd' }).eq('id', p.id);
      if (error) return antwoord({ fout: error.message }, 400);   // bijv. laatste beheerder
      await db.from('uitnodigingen').delete().eq('email', p.email);
      await db.from('agenda_sleutels').delete().eq('profiel_id', p.id);
      await db.auth.admin.signOut(p.id).catch(() => {});
      return antwoord({ ok: 'toegang ingetrokken' });
    }
    return antwoord({ fout: 'Onbekende actie' }, 400);
  } catch (e) {
    return antwoord({ fout: String(e instanceof Error ? e.message : e) }, 500);
  }
});
