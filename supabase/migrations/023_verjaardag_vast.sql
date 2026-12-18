-- Verjaardag staat vast zodra hij is ingevuld (geen ontsnappen aan "jarig = blaker").
-- Wijzigen kan alleen via een verzoek dat de commissieleider goedkeurt; het hele team ziet het.

create or replace function intern.verjaardag_vast() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.verjaardag_dag is not null
     and (new.verjaardag_dag is distinct from old.verjaardag_dag or new.verjaardag_maand is distinct from old.verjaardag_maand)
     and coalesce(current_setting('ruinen1.via_functie', true), '') <> '1' then
    raise exception 'De verjaardag staat vast. Wijzigen kan alleen via een verzoek aan de commissieleider.';
  end if;
  return new;
end $$;
drop trigger if exists verjaardag_vast on public.spelers;
create trigger verjaardag_vast before update on public.spelers for each row execute function intern.verjaardag_vast();

create table if not exists public.verjaardag_verzoeken (
  id uuid primary key default gen_random_uuid(),
  speler_id uuid not null references public.spelers(id) on delete cascade,
  door uuid not null default auth.uid() references public.profielen(id) on delete cascade,
  oud_dag int, oud_maand int,
  dag int not null check (dag between 1 and 31), maand int not null check (maand between 1 and 12),
  reden text not null check (char_length(reden) between 3 and 300),
  status text not null default 'open' check (status in ('open', 'goedgekeurd', 'afgewezen')),
  toelichting text check (char_length(toelichting) <= 300),
  ingediend_op timestamptz not null default now(),
  beslist_door uuid references public.profielen(id) on delete set null,
  beslist_door_naam text,
  beslist_op timestamptz
);
create unique index if not exists verjaardag_verzoeken_een_open on public.verjaardag_verzoeken (speler_id) where status = 'open';
alter table public.verjaardag_verzoeken enable row level security;
drop policy if exists "team leest" on public.verjaardag_verzoeken;
create policy "team leest" on public.verjaardag_verzoeken for select to authenticated using ((select intern.is_teamlid()));

create or replace function public.vraag_verjaardag_wijziging(p_dag int, p_maand int, p_reden text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.spelers; v_ik uuid := (select intern.mijn_speler_id());
begin
  if not (select intern.is_teamlid()) or v_ik is null then raise exception 'Je account is niet aan een speler gekoppeld'; end if;
  select * into s from public.spelers where id = v_ik;
  if s.verjaardag_dag is null then raise exception 'Je verjaardag staat nog niet vast: vul hem gewoon in'; end if;
  if p_dag = s.verjaardag_dag and p_maand = s.verjaardag_maand then raise exception 'Dat is dezelfde datum'; end if;
  if p_dag > (array[31,29,31,30,31,30,31,31,30,31,30,31])[p_maand] then raise exception 'Die datum bestaat niet'; end if;
  if coalesce(char_length(trim(p_reden)), 0) < 3 then raise exception 'Schrijf kort waarom het moet worden aangepast'; end if;
  if exists (select 1 from public.verjaardag_verzoeken where speler_id = v_ik and status = 'open') then raise exception 'Je hebt al een verzoek openstaan'; end if;
  insert into public.verjaardag_verzoeken (speler_id, oud_dag, oud_maand, dag, maand, reden)
  values (v_ik, s.verjaardag_dag, s.verjaardag_maand, p_dag, p_maand, left(trim(p_reden), 300));
end $$;
revoke all on function public.vraag_verjaardag_wijziging(int, int, text) from public, anon;
grant execute on function public.vraag_verjaardag_wijziging(int, int, text) to authenticated;

create or replace function public.beslis_verjaardag(p_id uuid, p_goed boolean, p_toelichting text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.verjaardag_verzoeken; v_eigen boolean;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de commissieleider'; end if;
  select * into v from public.verjaardag_verzoeken where id = p_id for update;
  if v.id is null then raise exception 'Verzoek niet gevonden'; end if;
  if v.status <> 'open' then raise exception 'Over dit verzoek is al beslist'; end if;
  v_eigen := v.speler_id = (select intern.mijn_speler_id());
  if v_eigen and (select intern.aantal_commissieleiders()) > 1 then raise exception 'Over je eigen verzoek beslist een andere commissieleider'; end if;
  if not p_goed and coalesce(trim(p_toelichting), '') = '' then raise exception 'Geef een toelichting bij afwijzen'; end if;
  perform set_config('ruinen1.via_functie', '1', true);
  update public.verjaardag_verzoeken set status = case when p_goed then 'goedgekeurd' else 'afgewezen' end,
    toelichting = nullif(trim(p_toelichting), ''), beslist_door = (select auth.uid()),
    beslist_door_naam = (select intern.mijn_naam()) || case when v_eigen then ' (eigen, enige commissieleider)' else '' end, beslist_op = now()
  where id = p_id;
  if p_goed then update public.spelers set verjaardag_dag = v.dag, verjaardag_maand = v.maand where id = v.speler_id; end if;
  perform set_config('ruinen1.via_functie', '', true);
  perform intern.meldingen_sein(jsonb_build_object('actie', 'verjaardag_beslist', 'id', p_id));
end $$;
revoke all on function public.beslis_verjaardag(uuid, boolean, text) from public, anon;
grant execute on function public.beslis_verjaardag(uuid, boolean, text) to authenticated;

create or replace function intern.verjaardag_verzoek_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform intern.meldingen_sein(jsonb_build_object('actie', 'verjaardag_verzoek', 'id', new.id));
  return new;
end $$;
drop trigger if exists verjaardag_verzoek_sein on public.verjaardag_verzoeken;
create trigger verjaardag_verzoek_sein after insert on public.verjaardag_verzoeken for each row execute function intern.verjaardag_verzoek_sein();
drop trigger if exists log_verjaardag_verzoeken on public.verjaardag_verzoeken;
create trigger log_verjaardag_verzoeken after insert or update or delete on public.verjaardag_verzoeken for each row execute function intern.log_wijziging();
