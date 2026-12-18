-- Blakers-omgeving: inlossen met een foto als bewijs, beoordeeld door de blakercommissie.
-- Blakercommissie = een vinkje naast de rol (teamlid/trainer/beheerder). Beheerders mogen altijd.

alter table public.profielen add column if not exists blakercommissie boolean not null default false;

create or replace function intern.is_blakercommissie() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profielen p
                 where p.id = (select auth.uid()) and p.status = 'actief' and (p.rol = 'beheerder' or p.blakercommissie));
$$;
revoke all on function intern.is_blakercommissie() from public, anon;
grant execute on function intern.is_blakercommissie() to authenticated;

-- Alleen beheerders mogen het vinkje zetten (de bestaande policy 'beheerder wijzigt' dekt profielen al),
-- maar een gewoon teamlid mag zijn eigen vinkje niet aanzetten: dat kan ook niet, want teamleden mogen
-- profielen niet wijzigen.

-- De commissie mag blakers en statuten bijhouden
drop policy if exists "commissie schrijft" on public.blakers;
create policy "commissie schrijft" on public.blakers for all to authenticated
  using ((select intern.is_blakercommissie())) with check ((select intern.is_blakercommissie()));
drop policy if exists "commissie schrijft" on public.statuten;
create policy "commissie schrijft" on public.statuten for all to authenticated
  using ((select intern.is_blakercommissie())) with check ((select intern.is_blakercommissie()));
drop policy if exists "commissie schrijft" on public.vrijstellingen;
create policy "commissie schrijft" on public.vrijstellingen for all to authenticated
  using ((select intern.is_blakercommissie())) with check ((select intern.is_blakercommissie()));

-- Indieningen
create table if not exists public.blaker_indieningen (
  id uuid primary key default gen_random_uuid(),
  blaker_id uuid not null references public.blakers(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  door uuid not null default auth.uid() references public.profielen(id) on delete cascade,
  foto_pad text check (foto_pad is null or foto_pad ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$'),
  opmerking text check (char_length(opmerking) <= 200),
  status text not null default 'ingediend' check (status in ('ingediend', 'goedgekeurd', 'afgekeurd')),
  reden text check (char_length(reden) <= 200),
  ingediend_op timestamptz not null default now(),
  beoordeeld_door uuid references public.profielen(id) on delete set null,
  beoordeeld_op timestamptz
);
create index if not exists blaker_indieningen_blaker on public.blaker_indieningen (blaker_id);
create unique index if not exists blaker_indieningen_een_open on public.blaker_indieningen (blaker_id) where status = 'ingediend';
alter table public.blaker_indieningen enable row level security;

drop policy if exists "eigen of commissie leest" on public.blaker_indieningen;
create policy "eigen of commissie leest" on public.blaker_indieningen for select to authenticated
  using ((select intern.is_teamlid()) and (speler_id = (select intern.mijn_speler_id()) or (select intern.is_blakercommissie())));
-- Indienen: alleen voor je eigen, openstaande blaker, met een foto in je eigen map
drop policy if exists "eigen blaker indienen" on public.blaker_indieningen;
create policy "eigen blaker indienen" on public.blaker_indieningen for insert to authenticated
  with check ((select intern.is_teamlid()) and status = 'ingediend' and door = (select auth.uid())
    and speler_id = (select intern.mijn_speler_id()) and beoordeeld_door is null and reden is null
    and foto_pad like (select auth.uid())::text || '/%'
    and exists (select 1 from public.blakers b where b.id = blaker_id and b.speler_id = (select intern.mijn_speler_id()) and b.status = 'open'));
-- Intrekken zolang nog niet beoordeeld
drop policy if exists "eigen indiening intrekken" on public.blaker_indieningen;
create policy "eigen indiening intrekken" on public.blaker_indieningen for delete to authenticated
  using (door = (select auth.uid()) and status = 'ingediend');
-- Beoordelen gaat via de functie hieronder (geen directe update)

create or replace function public.beoordeel_indiening(p_id uuid, p_goed boolean, p_reden text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.blaker_indieningen;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de blakercommissie'; end if;
  select * into v from public.blaker_indieningen where id = p_id for update;
  if v.id is null then raise exception 'Indiening niet gevonden'; end if;
  if v.status <> 'ingediend' then raise exception 'Deze indiening is al beoordeeld'; end if;
  if not p_goed and coalesce(trim(p_reden), '') = '' then raise exception 'Geef een reden bij afkeuren'; end if;
  update public.blaker_indieningen set status = case when p_goed then 'goedgekeurd' else 'afgekeurd' end,
    reden = nullif(trim(p_reden), ''), beoordeeld_door = (select auth.uid()), beoordeeld_op = now() where id = p_id;
  if p_goed then update public.blakers set status = 'ingelost' where id = v.blaker_id and status = 'open'; end if;
  perform intern.meldingen_sein(jsonb_build_object('actie', 'beoordeeld', 'id', p_id));
end $$;
revoke all on function public.beoordeel_indiening(uuid, boolean, text) from public, anon;
grant execute on function public.beoordeel_indiening(uuid, boolean, text) to authenticated;

-- Seintje aan de commissie bij een nieuwe indiening
create or replace function intern.indiening_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform intern.meldingen_sein(jsonb_build_object('actie', 'indiening', 'id', new.id));
  return new;
end $$;
drop trigger if exists indiening_sein on public.blaker_indieningen;
create trigger indiening_sein after insert on public.blaker_indieningen for each row execute function intern.indiening_sein();

-- Foto's: besloten opslag, max. 600 kB, alleen jpg/webp. Pad: <gebruiker-id>/<willekeurig-id>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bewijzen', 'bewijzen', false, 614400, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 614400, allowed_mime_types = array['image/jpeg', 'image/webp'];

drop policy if exists "bewijs uploaden" on storage.objects;
create policy "bewijs uploaden" on storage.objects for insert to authenticated
  with check (bucket_id = 'bewijzen' and (select intern.is_teamlid()) and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "bewijs bekijken" on storage.objects;
create policy "bewijs bekijken" on storage.objects for select to authenticated
  using (bucket_id = 'bewijzen' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select intern.is_blakercommissie())));
drop policy if exists "bewijs weghalen" on storage.objects;
create policy "bewijs weghalen" on storage.objects for delete to authenticated
  using (bucket_id = 'bewijzen' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select intern.is_blakercommissie())));

-- Meldingen over blakers (indiening en beoordeling) standaard aan
alter table public.push_abonnementen alter column soorten set default array['kratje', 'aanmelden', 'training', 'wedstrijd', 'mededeling', 'beheer', 'blakers'];
update public.push_abonnementen set soorten = soorten || array['blakers'] where not soorten @> array['blakers'];

-- Logboek
drop trigger if exists log_blaker_indieningen on public.blaker_indieningen;
create trigger log_blaker_indieningen after insert or update or delete on public.blaker_indieningen for each row execute function intern.log_wijziging();
