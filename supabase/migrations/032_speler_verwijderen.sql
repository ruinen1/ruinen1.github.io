-- Speler verwijderen: alleen via deze functie, met VERWIJDEREN als bevestiging, en alleen als er niets aan vastzit
-- (geen blakers, geen account, geen wedstrijdgegevens). Anders: op niet actief zetten.
create or replace function intern.speler_bewaking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.blakers where speler_id = old.id) then
      raise exception 'Deze speler heeft blakers en kan niet worden weggehaald. Zet hem op niet actief.';
    end if;
    if (select auth.uid()) is not null and not (select intern.via_functie()) then
      raise exception 'Verwijderen kan alleen met de verwijderknop in de app (typ VERWIJDEREN).';
    end if;
    return old;
  end if;
  if (select auth.uid()) is not null and (new.actief is distinct from old.actief or new.gast is distinct from old.gast) then
    perform intern.team_sein('👤 Speler aangepast', new.naam || ': ' || case when not new.actief then 'niet actief' when new.gast then 'gast' else 'actief' end || ' (door ' || coalesce((select intern.mijn_naam()), '?') || ')');
  end if;
  return new;
end $$;

create or replace function public.verwijder_speler(p_id uuid, p_bevestiging text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.spelers;
begin
  if not intern.is_beheerder() then raise exception 'Alleen beheerders kunnen spelers verwijderen'; end if;
  if coalesce(p_bevestiging, '') <> 'VERWIJDEREN' then raise exception 'Typ VERWIJDEREN (in hoofdletters) om te bevestigen'; end if;
  select * into s from public.spelers where id = p_id;
  if not found then raise exception 'Deze speler bestaat niet (meer)'; end if;
  if exists (select 1 from public.blakers where speler_id = p_id) then raise exception 'Deze speler heeft blakers. Zet hem op niet actief.'; end if;
  if exists (select 1 from public.profielen where speler_id = p_id) then raise exception 'Aan deze speler is een account gekoppeld. Zet hem op niet actief.'; end if;
  if exists (select 1 from public.opstellingen where speler_id = p_id) or exists (select 1 from public.kaarten where speler_id = p_id)
     or exists (select 1 from public.wedstrijdrollen where speler_id = p_id) or exists (select 1 from public.doelpunten where scorer_id = p_id or assist_id = p_id) then
    raise exception 'Deze speler heeft wedstrijdgegevens (oude teamsite). Zet hem op niet actief.';
  end if;
  perform set_config('ruinen1.via_functie', '1', true);
  delete from public.spelers where id = p_id;
  perform set_config('ruinen1.via_functie', '', true);
  perform intern.team_sein('👤 Speler verwijderd', s.naam || ' is uit de spelerslijst verwijderd door ' || coalesce(intern.mijn_naam(), '?'));
end $$;
revoke all on function public.verwijder_speler(uuid, text) from public, anon;
grant execute on function public.verwijder_speler(uuid, text) to authenticated;
