-- 1. Pushmeldingen per soort kiezen (per apparaat). Beveiliging en toegangsaanvragen gaan altijd.
alter table public.push_abonnementen alter column soorten set default
  array['blaker_nieuw', 'inlossen', 'bezwaar', 'wijziging', 'verjaardag', 'koning', 'regels', 'overzicht', 'herinnering'];
update public.push_abonnementen
   set soorten = array['blaker_nieuw', 'inlossen', 'bezwaar', 'wijziging', 'verjaardag', 'koning', 'regels', 'overzicht', 'herinnering']
 where 'blakers' = any (soorten);

-- 2. Een blaker helemaal verwijderen: alleen via deze functie, met het woord VERWIJDEREN als bevestiging.
--    Direct verwijderen (buiten de functie om) wordt geweigerd.
create or replace function intern.blaker_bewaking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or (select intern.via_functie()) then
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Verwijderen kan alleen met de verwijderknop in de app (typ VERWIJDEREN).';
  end if;
  if tg_op = 'INSERT' then
    new.status := 'open';
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.speler_id, new.reden, new.prijs, new.datum, new.regel_id, new.aangemaakt_op, new.gegeven_door, new.gegeven_door_id, new.foto_pad)
       is distinct from (old.speler_id, old.reden, old.prijs, old.datum, old.regel_id, old.aangemaakt_op, old.gegeven_door, old.gegeven_door_id, old.foto_pad) then
    raise exception 'Een gegeven blaker kan niet worden aangepast. Laat hem vervallen en geef zo nodig een nieuwe.';
  end if;
  return new;
end $$;

create or replace function public.verwijder_blaker(p_id uuid, p_bevestiging text) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.blakers; v_paden text[];
begin
  if not intern.is_blakercommissie() then raise exception 'Alleen de commissieleider kan blakers verwijderen'; end if;
  if coalesce(p_bevestiging, '') <> 'VERWIJDEREN' then raise exception 'Typ VERWIJDEREN (in hoofdletters) om te bevestigen'; end if;
  select * into b from public.blakers where id = p_id;
  if not found then raise exception 'Deze blaker bestaat niet (meer)'; end if;
  if b.speler_id = intern.mijn_speler_id() then raise exception 'Je eigen blaker kan alleen een andere commissieleider verwijderen'; end if;
  select array_agg(distinct x) filter (where x is not null) into v_paden from (
    select b.foto_pad x
    union all select foto_pad from public.blaker_indieningen where blaker_id = p_id
    union all select duim_pad from public.blaker_indieningen where blaker_id = p_id) p;
  perform set_config('ruinen1.via_functie', '1', true);
  delete from public.blakers where id = p_id;   -- indieningen, bezwaren en proosten gaan mee (cascade); het logboek legt het vast
  perform set_config('ruinen1.via_functie', '', true);
  perform intern.team_sein('🗑️ Blaker verwijderd', intern.speler_naam(b.speler_id) || ': ' || b.reden || ' (' || to_char(b.datum, 'DD-MM-YYYY') || ', ' || b.status
    || ') is verwijderd door ' || coalesce(intern.mijn_naam(), '?'));
  if v_paden is not null then perform intern.meldingen_sein(jsonb_build_object('actie', 'opruimen', 'paden', to_jsonb(v_paden))); end if;
end $$;
revoke all on function public.verwijder_blaker(uuid, text) from public, anon;
grant execute on function public.verwijder_blaker(uuid, text) to authenticated;
