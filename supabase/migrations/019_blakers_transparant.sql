-- Blakers transparant en zonder belangenverstrengeling:
-- * alleen de commissieleider (vinkje) gaat over blakers, regels en beoordelen; beheerders niet
-- * niemand beoordeelt zijn eigen indiening
-- * iedereen in het team ziet alle indieningen, de foto's en wie wat besliste
-- * het hele team krijgt een melding bij een nieuwe indiening, een beoordeling en een gegeven blaker

create or replace function intern.is_blakercommissie() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profielen p where p.id = (select auth.uid()) and p.status = 'actief' and p.blakercommissie);
$$;

drop policy if exists "blakers beheerder schrijft" on public.blakers;
drop policy if exists "beheerder schrijft" on public.blakers;
drop policy if exists "statuten beheerder schrijft" on public.statuten;
drop policy if exists "beheerder schrijft" on public.statuten;
drop policy if exists "vrijstellingen beheerder schrijft" on public.vrijstellingen;
drop policy if exists "beheerder schrijft" on public.vrijstellingen;

-- Wie gaf de blaker, wie besliste over de indiening (naam vastgelegd, zichtbaar voor iedereen)
alter table public.blakers add column if not exists gegeven_door text;
alter table public.blaker_indieningen add column if not exists beoordeeld_door_naam text;

create or replace function intern.mijn_naam() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(s.naam, split_part(p.email, '@', 1)) from public.profielen p left join public.spelers s on s.id = p.speler_id
  where p.id = (select auth.uid());
$$;

create or replace function intern.blaker_gegeven() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    new.gegeven_door := (select intern.mijn_naam());
  end if;
  return new;
end $$;
drop trigger if exists blaker_gegeven on public.blakers;
create trigger blaker_gegeven before insert on public.blakers for each row execute function intern.blaker_gegeven();

create or replace function intern.blaker_gegeven_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    perform intern.meldingen_sein(jsonb_build_object('actie', 'blaker', 'id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists blaker_gegeven_sein on public.blakers;
create trigger blaker_gegeven_sein after insert on public.blakers for each row execute function intern.blaker_gegeven_sein();

-- Iedereen in het team ziet alle indieningen en foto's
drop policy if exists "eigen of commissie leest" on public.blaker_indieningen;
drop policy if exists "team leest" on public.blaker_indieningen;
create policy "team leest" on public.blaker_indieningen for select to authenticated using ((select intern.is_teamlid()));
drop policy if exists "bewijs bekijken" on storage.objects;
create policy "bewijs bekijken" on storage.objects for select to authenticated
  using (bucket_id = 'bewijzen' and (select intern.is_teamlid()));

-- Beoordelen: nooit je eigen indiening
create or replace function public.beoordeel_indiening(p_id uuid, p_goed boolean, p_reden text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.blaker_indieningen;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de commissieleider'; end if;
  select * into v from public.blaker_indieningen where id = p_id for update;
  if v.id is null then raise exception 'Indiening niet gevonden'; end if;
  if v.status <> 'ingediend' then raise exception 'Deze indiening is al beoordeeld'; end if;
  if v.door = (select auth.uid()) or v.speler_id = (select intern.mijn_speler_id()) then
    raise exception 'Je eigen indiening moet door een andere commissieleider worden beoordeeld';
  end if;
  if not p_goed and coalesce(trim(p_reden), '') = '' then raise exception 'Geef een reden bij afkeuren'; end if;
  update public.blaker_indieningen set status = case when p_goed then 'goedgekeurd' else 'afgekeurd' end,
    reden = nullif(trim(p_reden), ''), beoordeeld_door = (select auth.uid()), beoordeeld_door_naam = (select intern.mijn_naam()), beoordeeld_op = now()
  where id = p_id;
  if p_goed then update public.blakers set status = 'ingelost' where id = v.blaker_id and status = 'open'; end if;
  perform intern.meldingen_sein(jsonb_build_object('actie', 'beoordeeld', 'id', p_id));
end $$;

-- Gewone leden mogen hun eigen vinkje niet zetten: alleen een beheerder wijzigt profielen (bestaande policy).
-- Een commissieleider mag een blaker niet aan zichzelf 'ingelost' zetten buiten de indiening om:
create or replace function intern.blaker_eigen_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and old.speler_id = (select intern.mijn_speler_id()) then
    if tg_op = 'DELETE' then raise exception 'Je eigen blaker kan alleen een andere commissieleider weghalen'; end if;
    if new.status is distinct from old.status and old.status = 'open' then
      raise exception 'Je eigen blaker kun je alleen inlossen via een indiening met foto';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists blaker_eigen_status on public.blakers;
create trigger blaker_eigen_status before update or delete on public.blakers for each row execute function intern.blaker_eigen_status();
