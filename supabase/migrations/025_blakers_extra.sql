-- Regelwijzigingen zichtbaar, foto bij een blaker, proosten op ingeloste blakers en het blakerseizoen afsluiten.

-- 1. Regels: vorige versie bewaren en het team een melding sturen
alter table public.statuten add column if not exists vorige_tekst text;
alter table public.statuten add column if not exists vorige_prijs numeric;
alter table public.statuten add column if not exists gewijzigd_op timestamptz;
alter table public.statuten add column if not exists gewijzigd_door text;

create or replace function intern.regel_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.tekst is distinct from old.tekst or new.prijs is distinct from old.prijs then
      new.vorige_tekst := old.tekst; new.vorige_prijs := old.prijs;
    elsif new.gearchiveerd is not distinct from old.gearchiveerd then
      return new;   -- alleen volgorde e.d.: geen melding
    end if;
  end if;
  new.gewijzigd_op := now();
  new.gewijzigd_door := (select intern.mijn_naam());
  return new;
end $$;
drop trigger if exists regel_gewijzigd on public.statuten;
create trigger regel_gewijzigd before insert or update on public.statuten for each row execute function intern.regel_gewijzigd();

create or replace function intern.regel_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and (tg_op = 'INSERT' or new.gewijzigd_op is distinct from old.gewijzigd_op) then
    perform intern.meldingen_sein(jsonb_build_object('actie', 'regel', 'id', new.id, 'soort', lower(tg_op)));
  end if;
  return new;
end $$;
drop trigger if exists regel_sein on public.statuten;
create trigger regel_sein after insert or update on public.statuten for each row execute function intern.regel_sein();

-- 2. Optionele foto bij het geven van een blaker (in de besloten opslag 'bewijzen')
alter table public.blakers add column if not exists foto_pad text
  check (foto_pad is null or foto_pad ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$');

-- 3. Proosten op een ingeloste blaker
create table if not exists public.blaker_proosten (
  blaker_id uuid not null references public.blakers(id) on delete cascade,
  profiel_id uuid not null default auth.uid() references public.profielen(id) on delete cascade,
  op timestamptz not null default now(),
  primary key (blaker_id, profiel_id)
);
alter table public.blaker_proosten enable row level security;
drop policy if exists "team leest" on public.blaker_proosten;
create policy "team leest" on public.blaker_proosten for select to authenticated using ((select intern.is_teamlid()));
drop policy if exists "eigen proost" on public.blaker_proosten;
create policy "eigen proost" on public.blaker_proosten for insert to authenticated
  with check ((select intern.is_teamlid()) and profiel_id = (select auth.uid())
    and exists (select 1 from public.blakers b where b.id = blaker_id and b.status = 'ingelost'));
drop policy if exists "eigen proost weg" on public.blaker_proosten;
create policy "eigen proost weg" on public.blaker_proosten for delete to authenticated using (profiel_id = (select auth.uid()));

-- 4. Blakerseizoen afsluiten: eindklassement bewaren, nieuw seizoen starten (openstaande blakers blijven open)
create table if not exists public.blaker_seizoenen (
  seizoen text primary key,
  afgesloten_op timestamptz not null default now(),
  afgesloten_door text,
  klassement jsonb not null default '[]'::jsonb,   -- [{speler_id, naam, aantal}]
  ingelost numeric not null default 0
);
alter table public.blaker_seizoenen enable row level security;
drop policy if exists "team leest" on public.blaker_seizoenen;
create policy "team leest" on public.blaker_seizoenen for select to authenticated using ((select intern.is_teamlid()));

create or replace function public.sluit_blakerseizoen(p_nieuw text, p_start date, p_eind date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_oud public.seizoenen; v_klas jsonb; v_ingelost numeric;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de commissieleider'; end if;
  if p_nieuw !~ '^\d{4}-\d{4}$' then raise exception 'Gebruik de vorm 2027-2028'; end if;
  if p_eind <= p_start then raise exception 'De einddatum moet na de begindatum liggen'; end if;
  select * into v_oud from public.seizoenen where actief limit 1;
  if v_oud.id is null then raise exception 'Er is geen actief seizoen'; end if;
  if v_oud.id = p_nieuw or exists (select 1 from public.seizoenen where id = p_nieuw) then raise exception 'Dat seizoen bestaat al'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('speler_id', k.speler_id, 'naam', k.naam, 'aantal', k.aantal) order by k.aantal desc, k.naam), '[]'::jsonb)
    into v_klas
    from (select b.speler_id, s.naam, sum(b.prijs) aantal from public.blakers b join public.spelers s on s.id = b.speler_id
          where b.status <> 'vervallen' and b.datum >= v_oud.start and b.datum <= greatest(v_oud.eind, current_date) group by 1, 2) k;
  select coalesce(sum(prijs), 0) into v_ingelost from public.blakers where status = 'ingelost' and datum >= v_oud.start;
  insert into public.blaker_seizoenen (seizoen, afgesloten_door, klassement, ingelost) values (v_oud.id, (select intern.mijn_naam()), v_klas, v_ingelost);
  update public.seizoenen set actief = false where id = v_oud.id;
  insert into public.seizoenen (id, start, eind, actief) values (p_nieuw, p_start, p_eind, true);
  perform intern.meldingen_sein(jsonb_build_object('actie', 'seizoen', 'id', v_oud.id));
  return jsonb_build_object('klassement', v_klas, 'ingelost', v_ingelost);
end $$;
revoke all on function public.sluit_blakerseizoen(text, date, date) from public, anon;
grant execute on function public.sluit_blakerseizoen(text, date, date) to authenticated;
