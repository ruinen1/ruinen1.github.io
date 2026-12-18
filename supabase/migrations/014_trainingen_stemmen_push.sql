-- Trainingen met afmelden, man van de wedstrijd, pushmeldingen.

-- ---------- Trainingen ----------
-- Vast schema (bijv. dinsdag en donderdag 19:30-21:00). Losse trainingen worden hieruit aangemaakt
-- en zijn daarna per stuk aan te passen (afgelast, andere tijd, opmerking).
create table public.trainingsschema (
  id uuid primary key default gen_random_uuid(),
  weekdag int not null check (weekdag between 1 and 7),          -- 1 = maandag ... 7 = zondag
  begintijd time not null,
  eindtijd time not null,
  locatie text check (char_length(locatie) <= 120),
  check (eindtijd > begintijd)
);
create table public.trainingen (
  id uuid primary key default gen_random_uuid(),
  seizoen text not null references public.seizoenen(id),
  begin timestamptz not null unique,
  eind timestamptz not null,
  locatie text check (char_length(locatie) <= 120),
  status text not null default 'gepland' check (status in ('gepland','afgelast')),
  opmerking text check (char_length(opmerking) <= 200),
  bijgewerkt_op timestamptz not null default now(),
  check (eind > begin)
);
create index on public.trainingen (begin);
-- Wie er níet is (standaard is iedereen aanwezig). De reden staat apart: alleen zelf en beheerders.
create table public.trainingsafmeldingen (
  training_id uuid not null references public.trainingen(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  bijgewerkt_op timestamptz not null default now(),
  primary key (training_id, speler_id)
);
create index on public.trainingsafmeldingen (speler_id);
create table public.trainingsredenen (
  training_id uuid not null,
  speler_id uuid not null,
  reden text not null check (char_length(reden) <= 200),
  primary key (training_id, speler_id),
  foreign key (training_id, speler_id) references public.trainingsafmeldingen on delete cascade
);

alter table public.trainingsschema enable row level security;
alter table public.trainingen enable row level security;
alter table public.trainingsafmeldingen enable row level security;
alter table public.trainingsredenen enable row level security;
create policy "teamlid leest" on public.trainingsschema for select to authenticated using ((select intern.is_teamlid()));
create policy "beheerder schrijft" on public.trainingsschema for all to authenticated using ((select intern.is_beheerder())) with check ((select intern.is_beheerder()));
create policy "teamlid leest" on public.trainingen for select to authenticated using ((select intern.is_teamlid()));
create policy "beheerder schrijft" on public.trainingen for all to authenticated using ((select intern.is_beheerder())) with check ((select intern.is_beheerder()));
create policy "teamlid leest" on public.trainingsafmeldingen for select to authenticated using ((select intern.is_teamlid()));
create policy "eigen of beheerder schrijft" on public.trainingsafmeldingen for all to authenticated
  using ((select intern.is_beheerder()) or speler_id = (select intern.mijn_speler_id()))
  with check ((select intern.is_beheerder()) or speler_id = (select intern.mijn_speler_id()));
create policy "eigen of beheerder" on public.trainingsredenen for all to authenticated
  using ((select intern.is_beheerder()) or speler_id = (select intern.mijn_speler_id()))
  with check ((select intern.is_beheerder()) or speler_id = (select intern.mijn_speler_id()));

-- Trainingen aanmaken uit het schema, van vandaag t/m een einddatum. Bestaande blijven staan.
create or replace function public.maak_trainingen(p_tot date) returns int
language plpgsql security definer set search_path = '' as $$
declare v_seizoen text; v_dag date; s record; v_aantal int := 0; v_n int;
begin
  if not (select intern.is_beheerder()) then raise exception 'Alleen voor beheerders'; end if;
  if p_tot > current_date + 400 then raise exception 'Kies een einddatum binnen ruim een jaar'; end if;
  select id into v_seizoen from public.seizoenen where actief limit 1;
  if v_seizoen is null then raise exception 'Geen actief seizoen'; end if;
  v_dag := (now() at time zone 'Europe/Amsterdam')::date;
  while v_dag <= p_tot loop
    for s in select * from public.trainingsschema where weekdag = extract(isodow from v_dag) loop
      insert into public.trainingen (seizoen, begin, eind, locatie)
      values (v_seizoen, (v_dag + s.begintijd) at time zone 'Europe/Amsterdam', (v_dag + s.eindtijd) at time zone 'Europe/Amsterdam', s.locatie)
      on conflict (begin) do nothing;
      get diagnostics v_n = row_count; v_aantal := v_aantal + v_n;
    end loop;
    v_dag := v_dag + 1;
  end loop;
  return v_aantal;
end $$;
revoke execute on function public.maak_trainingen(date) from public, anon;
grant execute on function public.maak_trainingen(date) to authenticated;

-- ---------- Man van de wedstrijd ----------
-- Geheime stemming: je ziet alleen je eigen stem; de uitslag komt via een functie met alleen aantallen.
create table public.motm_stemmen (
  wedstrijd_id uuid not null references public.wedstrijden(id) on delete cascade,
  stemmer_id uuid not null references public.spelers(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  gestemd_op timestamptz not null default now(),
  primary key (wedstrijd_id, stemmer_id),
  check (stemmer_id <> speler_id)
);
create index on public.motm_stemmen (stemmer_id);
create index on public.motm_stemmen (speler_id);
alter table public.motm_stemmen enable row level security;
create policy "eigen stem lezen" on public.motm_stemmen for select to authenticated
  using (stemmer_id = (select intern.mijn_speler_id()));

-- Stemmen kan tot 7 dagen na de aftrap, op iemand die meedeed (als de opstelling is ingevuld).
create or replace function public.stem_motm(p_wedstrijd uuid, p_speler uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ik uuid := (select intern.mijn_speler_id()); v_w record;
begin
  if not (select intern.is_teamlid()) or v_ik is null then raise exception 'Koppel eerst je account aan je spelersnaam'; end if;
  select * into v_w from public.wedstrijden where id = p_wedstrijd;
  if v_w is null or v_w.status <> 'gespeeld' then raise exception 'Deze wedstrijd is nog niet gespeeld'; end if;
  if now() > v_w.aftrap + interval '7 days' then raise exception 'Stemmen kan tot een week na de wedstrijd'; end if;
  if p_speler = v_ik then raise exception 'Op jezelf stemmen kan niet'; end if;
  if not exists (select 1 from public.spelers where id = p_speler and actief) then raise exception 'Onbekende speler'; end if;
  if exists (select 1 from public.opstellingen where wedstrijd_id = p_wedstrijd)
     and not exists (select 1 from public.opstellingen where wedstrijd_id = p_wedstrijd and speler_id = p_speler) then
    raise exception 'Deze speler stond niet in de opstelling';
  end if;
  insert into public.motm_stemmen (wedstrijd_id, stemmer_id, speler_id) values (p_wedstrijd, v_ik, p_speler)
  on conflict (wedstrijd_id, stemmer_id) do update set speler_id = excluded.speler_id, gestemd_op = now();
end $$;
revoke execute on function public.stem_motm(uuid, uuid) from public, anon;
grant execute on function public.stem_motm(uuid, uuid) to authenticated;

-- Aantallen per wedstrijd en speler (geen namen van stemmers)
create or replace function public.motm_uitslag() returns table (wedstrijd_id uuid, speler_id uuid, stemmen int, totaal int)
language sql stable security definer set search_path = '' as $$
  select m.wedstrijd_id, m.speler_id, count(*)::int,
         (sum(count(*)) over (partition by m.wedstrijd_id))::int
  from public.motm_stemmen m
  where (select intern.is_teamlid())
  group by m.wedstrijd_id, m.speler_id
$$;
revoke execute on function public.motm_uitslag() from public, anon;
grant execute on function public.motm_uitslag() to authenticated;

-- ---------- Pushmeldingen ----------
create table public.push_abonnementen (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  profiel_id uuid not null references public.profielen(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  soorten text[] not null default '{kratje,aanmelden,training,wedstrijd}',
  aangemaakt_op timestamptz not null default now()
);
create index on public.push_abonnementen (profiel_id);
alter table public.push_abonnementen enable row level security;
create policy "eigen abonnement" on public.push_abonnementen for all to authenticated
  using (profiel_id = (select auth.uid())) with check (profiel_id = (select auth.uid()) and (select intern.is_teamlid()));

-- Welke herinneringen al verstuurd zijn (nooit dubbel)
create table intern.verstuurd (
  sleutel text primary key,
  op timestamptz not null default now()
);

-- Seintje naar de functie 'meldingen' (met het geheim uit de kluis)
create or replace function intern.meldingen_sein(p_body jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_geheim text; v_id bigint;
begin
  select decrypted_secret into v_geheim from vault.decrypted_secrets where name = 'ophaal_geheim';
  select net.http_post(
    url := 'https://fjflshepxnizrcrhxgqs.supabase.co/functions/v1/meldingen',
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ophaal-geheim', v_geheim),
    timeout_milliseconds := 20000) into v_id;
  return v_id;
end $$;
revoke execute on function intern.meldingen_sein(jsonb) from public, anon, authenticated;

-- Training afgelast of verplaatst: meteen een melding
create or replace function intern.training_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.begin > now() and (new.status is distinct from old.status or new.begin is distinct from old.begin) then
    perform intern.meldingen_sein(jsonb_build_object('actie', 'training', 'id', new.id));
  end if;
  new.bijgewerkt_op := now();
  return new;
end $$;
create trigger training_gewijzigd before update on public.trainingen
  for each row execute function intern.training_gewijzigd();

-- Wedstrijd afgelast of aftrap verschoven (binnen 10 dagen): meteen een melding
create or replace function intern.wedstrijd_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.aftrap > now() and new.aftrap < now() + interval '10 days'
     and ((new.status = 'afgelast' and old.status <> 'afgelast') or (new.tijd_bekend and old.tijd_bekend and new.aftrap <> old.aftrap)) then
    perform intern.meldingen_sein(jsonb_build_object('actie', 'wedstrijd', 'id', new.id));
  end if;
  return new;
end $$;
create trigger wedstrijd_gewijzigd after update on public.wedstrijden
  for each row execute function intern.wedstrijd_gewijzigd();

-- Elk uur: herinneringen (kratje/hapjes de avond ervoor, aanmelden twee dagen ervoor)
select cron.schedule('ruinen1-meldingen', '12 * * * *', $$select intern.meldingen_sein('{"actie":"ronde"}'::jsonb)$$);

-- Logboek ook voor de nieuwe tabellen
do $$
declare t text;
begin
  foreach t in array array['trainingsschema','trainingen']
  loop
    execute format('create trigger log_%1$s after insert or update or delete on public.%1$I
                    for each row execute function intern.log_wijziging()', t);
  end loop;
end $$;
