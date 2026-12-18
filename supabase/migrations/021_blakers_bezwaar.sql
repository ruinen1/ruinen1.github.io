-- Bezwaar tegen een blaker (binnen 48 uur), automatische verjaardagsblaker en meer.

-- Wanneer en door wie een blaker is gegeven (voor de bezwaartermijn en om belangenverstrengeling te voorkomen)
alter table public.blakers add column if not exists aangemaakt_op timestamptz not null default now();
alter table public.blakers add column if not exists gegeven_door_id uuid references public.profielen(id) on delete set null;
update public.blakers set aangemaakt_op = datum::timestamptz where datum < current_date - 2 or toelichting = 'Overgenomen uit de lijst van de commissie';

create or replace function intern.blaker_gegeven() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    new.gegeven_door := (select intern.mijn_naam());
    new.gegeven_door_id := (select auth.uid());
  end if;
  new.aangemaakt_op := now();
  return new;
end $$;

create table if not exists public.blaker_bezwaren (
  id uuid primary key default gen_random_uuid(),
  blaker_id uuid not null references public.blakers(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  door uuid not null default auth.uid() references public.profielen(id) on delete cascade,
  reden text not null check (char_length(reden) between 3 and 300),
  status text not null default 'open' check (status in ('open', 'toegekend', 'afgewezen')),
  toelichting text check (char_length(toelichting) <= 300),
  ingediend_op timestamptz not null default now(),
  beslist_door uuid references public.profielen(id) on delete set null,
  beslist_door_naam text,
  beslist_op timestamptz
);
create unique index if not exists blaker_bezwaren_een on public.blaker_bezwaren (blaker_id);
alter table public.blaker_bezwaren enable row level security;

drop policy if exists "team leest" on public.blaker_bezwaren;
create policy "team leest" on public.blaker_bezwaren for select to authenticated using ((select intern.is_teamlid()));
-- Indienen via de functie hieronder (controle op termijn en eigenaar)

create or replace function public.maak_bezwaar(p_blaker uuid, p_reden text) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.blakers; v_ik uuid := (select intern.mijn_speler_id());
begin
  if not (select intern.is_teamlid()) or v_ik is null then raise exception 'Je account is niet aan een speler gekoppeld'; end if;
  select * into b from public.blakers where id = p_blaker;
  if b.id is null or b.speler_id <> v_ik then raise exception 'Je kunt alleen bezwaar maken tegen je eigen blaker'; end if;
  if b.status <> 'open' then raise exception 'Deze blaker staat niet meer open'; end if;
  if b.aangemaakt_op < now() - interval '48 hours' then raise exception 'Bezwaar kan tot 48 uur nadat de blaker is gegeven'; end if;
  if coalesce(trim(p_reden), '') = '' or char_length(trim(p_reden)) < 3 then raise exception 'Schrijf kort waarom je bezwaar maakt'; end if;
  if exists (select 1 from public.blaker_bezwaren where blaker_id = p_blaker) then raise exception 'Tegen deze blaker is al bezwaar gemaakt'; end if;
  insert into public.blaker_bezwaren (blaker_id, speler_id, reden) values (p_blaker, v_ik, left(trim(p_reden), 300));
end $$;
revoke all on function public.maak_bezwaar(uuid, text) from public, anon;
grant execute on function public.maak_bezwaar(uuid, text) to authenticated;

-- Beslissen: een commissieleider die de blaker niet zelf gaf en niet de speler zelf is
create or replace function public.beslis_bezwaar(p_id uuid, p_toekennen boolean, p_toelichting text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare z public.blaker_bezwaren; b public.blakers;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de commissieleider'; end if;
  select * into z from public.blaker_bezwaren where id = p_id for update;
  if z.id is null then raise exception 'Bezwaar niet gevonden'; end if;
  if z.status <> 'open' then raise exception 'Over dit bezwaar is al beslist'; end if;
  select * into b from public.blakers where id = z.blaker_id;
  if z.speler_id = (select intern.mijn_speler_id()) then raise exception 'Over je eigen bezwaar beslist een andere commissieleider'; end if;
  if b.gegeven_door_id = (select auth.uid()) then raise exception 'Je gaf deze blaker zelf: een andere commissieleider beslist'; end if;
  if not p_toekennen and coalesce(trim(p_toelichting), '') = '' then raise exception 'Geef een toelichting bij afwijzen'; end if;
  update public.blaker_bezwaren set status = case when p_toekennen then 'toegekend' else 'afgewezen' end,
    toelichting = nullif(trim(p_toelichting), ''), beslist_door = (select auth.uid()), beslist_door_naam = (select intern.mijn_naam()), beslist_op = now()
  where id = p_id;
  if p_toekennen then update public.blakers set status = 'vervallen' where id = z.blaker_id and status = 'open'; end if;
  perform intern.meldingen_sein(jsonb_build_object('actie', 'bezwaar_beslist', 'id', p_id));
end $$;
revoke all on function public.beslis_bezwaar(uuid, boolean, text) from public, anon;
grant execute on function public.beslis_bezwaar(uuid, boolean, text) to authenticated;

create or replace function intern.bezwaar_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform intern.meldingen_sein(jsonb_build_object('actie', 'bezwaar', 'id', new.id));
  return new;
end $$;
drop trigger if exists bezwaar_sein on public.blaker_bezwaren;
create trigger bezwaar_sein after insert on public.blaker_bezwaren for each row execute function intern.bezwaar_sein();

drop trigger if exists log_blaker_bezwaren on public.blaker_bezwaren;
create trigger log_blaker_bezwaren after insert or update or delete on public.blaker_bezwaren for each row execute function intern.log_wijziging();
