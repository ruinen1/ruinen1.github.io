-- Uitzondering: is er maar één commissieleider, dan mag die zijn eigen indiening en bezwaar zelf afhandelen.
-- Dat wordt zichtbaar vastgelegd ("eigen, enige commissieleider") en het hele team krijgt zoals altijd een melding.

create or replace function intern.aantal_commissieleiders() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.profielen where blakercommissie and status = 'actief';
$$;
create or replace function public.aantal_commissieleiders() returns int
language sql stable security definer set search_path = '' as $$
  select case when (select intern.is_teamlid()) then (select intern.aantal_commissieleiders()) else 0 end;
$$;
revoke all on function public.aantal_commissieleiders() from public, anon;
grant execute on function public.aantal_commissieleiders() to authenticated;

-- Eigen blaker wijzigen blijft verboden, behalve via beoordelen/bezwaar (die zetten deze vlag)
create or replace function intern.blaker_eigen_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('ruinen1.via_functie', true), '') = '1' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if (select auth.uid()) is not null and old.speler_id = (select intern.mijn_speler_id()) then
    if tg_op = 'DELETE' then raise exception 'Je eigen blaker kan alleen een andere commissieleider weghalen'; end if;
    if new.status is distinct from old.status and old.status = 'open' then
      raise exception 'Je eigen blaker kun je alleen inlossen via een indiening met foto';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function public.beoordeel_indiening(p_id uuid, p_goed boolean, p_reden text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.blaker_indieningen; v_eigen boolean;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de commissieleider'; end if;
  select * into v from public.blaker_indieningen where id = p_id for update;
  if v.id is null then raise exception 'Indiening niet gevonden'; end if;
  if v.status <> 'ingediend' then raise exception 'Deze indiening is al beoordeeld'; end if;
  v_eigen := v.door = (select auth.uid()) or v.speler_id = (select intern.mijn_speler_id());
  if v_eigen and (select intern.aantal_commissieleiders()) > 1 then
    raise exception 'Je eigen indiening moet door een andere commissieleider worden beoordeeld';
  end if;
  if not p_goed and coalesce(trim(p_reden), '') = '' then raise exception 'Geef een reden bij afkeuren'; end if;
  perform set_config('ruinen1.via_functie', '1', true);
  update public.blaker_indieningen set status = case when p_goed then 'goedgekeurd' else 'afgekeurd' end,
    reden = nullif(trim(p_reden), ''), beoordeeld_door = (select auth.uid()),
    beoordeeld_door_naam = (select intern.mijn_naam()) || case when v_eigen then ' (eigen, enige commissieleider)' else '' end, beoordeeld_op = now()
  where id = p_id;
  if p_goed then update public.blakers set status = 'ingelost' where id = v.blaker_id and status = 'open'; end if;
  perform set_config('ruinen1.via_functie', '', true);
  perform intern.meldingen_sein(jsonb_build_object('actie', 'beoordeeld', 'id', p_id));
end $$;

create or replace function public.beslis_bezwaar(p_id uuid, p_toekennen boolean, p_toelichting text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare z public.blaker_bezwaren; b public.blakers; v_eigen boolean;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de commissieleider'; end if;
  select * into z from public.blaker_bezwaren where id = p_id for update;
  if z.id is null then raise exception 'Bezwaar niet gevonden'; end if;
  if z.status <> 'open' then raise exception 'Over dit bezwaar is al beslist'; end if;
  select * into b from public.blakers where id = z.blaker_id;
  v_eigen := z.speler_id = (select intern.mijn_speler_id()) or b.gegeven_door_id = (select auth.uid());
  if v_eigen and (select intern.aantal_commissieleiders()) > 1 then
    raise exception 'Hier ben je zelf bij betrokken: een andere commissieleider beslist';
  end if;
  if not p_toekennen and coalesce(trim(p_toelichting), '') = '' then raise exception 'Geef een toelichting bij afwijzen'; end if;
  perform set_config('ruinen1.via_functie', '1', true);
  update public.blaker_bezwaren set status = case when p_toekennen then 'toegekend' else 'afgewezen' end,
    toelichting = nullif(trim(p_toelichting), ''), beslist_door = (select auth.uid()),
    beslist_door_naam = (select intern.mijn_naam()) || case when v_eigen then ' (zelf betrokken, enige commissieleider)' else '' end, beslist_op = now()
  where id = p_id;
  if p_toekennen then update public.blakers set status = 'vervallen' where id = z.blaker_id and status = 'open'; end if;
  perform set_config('ruinen1.via_functie', '', true);
  perform intern.meldingen_sein(jsonb_build_object('actie', 'bezwaar_beslist', 'id', p_id));
end $$;
