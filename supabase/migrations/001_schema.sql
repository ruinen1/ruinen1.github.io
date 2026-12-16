-- Ruinen 1 teamsite: kernschema
-- Drie niveaus: openbaar (anon), teamlid, beheerder. Alles via RLS.

-- ---------- Rollen en toegang ----------
create table public.profielen (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  naam text,
  rol text not null default 'teamlid' check (rol in ('teamlid','beheerder')),
  status text not null default 'geblokkeerd' check (status in ('actief','geblokkeerd')),
  speler_id uuid,
  aangemaakt_op timestamptz not null default now()
);

create table public.uitnodigingen (
  email text primary key check (email = lower(email)),
  rol text not null default 'teamlid' check (rol in ('teamlid','beheerder')),
  uitgenodigd_door uuid references auth.users(id) on delete set null,
  uitgenodigd_op timestamptz not null default now()
);

create table public.toegangsaanvragen (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email)),
  naam text not null check (char_length(naam) between 2 and 80),
  status text not null default 'open' check (status in ('open','goedgekeurd','afgewezen')),
  aangevraagd_op timestamptz not null default now(),
  behandeld_door uuid references auth.users(id) on delete set null,
  behandeld_op timestamptz
);
create index on public.toegangsaanvragen (aangevraagd_op);

-- Hulpfuncties (security definer, zodat RLS niet recursief wordt)
create or replace function public.is_teamlid() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profielen p
                 where p.id = (select auth.uid()) and p.status = 'actief');
$$;

create or replace function public.is_beheerder() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profielen p
                 where p.id = (select auth.uid()) and p.status = 'actief' and p.rol = 'beheerder');
$$;

create or replace function public.mijn_speler_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.speler_id from public.profielen p
  where p.id = (select auth.uid()) and p.status = 'actief';
$$;

-- Nieuwe auth-gebruiker: alleen actief als er een uitnodiging voor dat adres is.
create or replace function public.nieuw_profiel() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u public.uitnodigingen;
begin
  select * into u from public.uitnodigingen where email = lower(new.email);
  insert into public.profielen (id, email, rol, status)
  values (new.id, lower(new.email), coalesce(u.rol, 'teamlid'),
          case when u.email is null then 'geblokkeerd' else 'actief' end);
  return new;
end $$;

create trigger bij_nieuwe_gebruiker after insert on auth.users
  for each row execute function public.nieuw_profiel();

-- De laatste actieve beheerder kan niet weg.
create or replace function public.bewaak_laatste_beheerder() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (old.rol = 'beheerder' and old.status = 'actief')
     and (tg_op = 'DELETE' or new.rol <> 'beheerder' or new.status <> 'actief')
     and (select count(*) from public.profielen
          where rol = 'beheerder' and status = 'actief' and id <> old.id) = 0 then
    raise exception 'Er moet minstens één beheerder overblijven';
  end if;
  return coalesce(new, old);
end $$;

create trigger laatste_beheerder before update or delete on public.profielen
  for each row execute function public.bewaak_laatste_beheerder();

-- ---------- Seizoen, teams, wedstrijden, stand (openbaar) ----------
create table public.seizoenen (
  id text primary key,               -- bijv. '2026-2027'
  start date not null,
  eind date not null,
  actief boolean not null default false
);

create table public.tegenstanders (
  naam text primary key,             -- zoals Sportlink hem schrijft, bijv. 'FC Zuidwolde 1'
  clubcode text,
  logo_pad text                      -- pad in Supabase Storage
);

create table public.wedstrijden (
  id uuid primary key default gen_random_uuid(),
  wedstrijdcode text unique,         -- Sportlink-code; leeg bij handmatige wedstrijden
  seizoen text not null references public.seizoenen(id),
  soort text not null default 'competitie' check (soort in ('competitie','beker','oefen','overig')),
  aftrap timestamptz not null,
  thuisteam text not null,
  uitteam text not null,
  ruinen_thuis boolean not null,
  tegenstander text not null,
  sportpark text,
  adres text,
  plaats text,
  goals_thuis int check (goals_thuis >= 0),
  goals_uit int check (goals_uit >= 0),
  status text not null default 'gepland' check (status in ('gepland','gespeeld','afgelast')),
  verzameltijd timestamptz,          -- leeg = standaard uit instellingen
  bron text not null default 'vvruinen' check (bron in ('vvruinen','handmatig')),
  handmatige_velden text[] not null default '{}',  -- deze velden overschrijft de ophaaltaak nooit
  bijgewerkt_op timestamptz not null default now()
);
create index on public.wedstrijden (seizoen, aftrap);
create unique index wedstrijd_zonder_code on public.wedstrijden (aftrap, thuisteam, uitteam) where wedstrijdcode is null;

create table public.stand (
  seizoen text not null references public.seizoenen(id),
  poule text not null,               -- bijv. '3e klasse F' of 'Beker groep 3'
  positie int not null,
  team text not null,
  gs int not null, gw int not null, gl int not null, vl int not null,
  dv int not null, dt int not null, pt int not null,
  bijgewerkt_op timestamptz not null default now(),
  primary key (seizoen, poule, team)
);

-- ---------- Spelers en wedstrijdgegevens (teamleden) ----------
create table public.spelers (
  id uuid primary key default gen_random_uuid(),
  naam text not null,                -- weergavenaam, bijv. 'Jan Jansen'
  sportlink_naam text unique,        -- zoals op de wedstrijdpagina, bijv. 'Jansen, Jan'
  functie text,                      -- Keeper, Verdediger, ...
  gast boolean not null default false,
  actief boolean not null default true,
  kan_rijden boolean not null default false,
  aangemaakt_door text not null default 'beheerder' check (aangemaakt_door in ('beheerder','ophaaltaak'))
);
alter table public.profielen add constraint profiel_speler
  foreign key (speler_id) references public.spelers(id) on delete set null;

create table public.opstellingen (
  wedstrijd_id uuid not null references public.wedstrijden(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  keeper boolean not null default false,
  primary key (wedstrijd_id, speler_id)
);

create table public.doelpunten (
  id uuid primary key default gen_random_uuid(),
  wedstrijd_id uuid not null references public.wedstrijden(id) on delete cascade,
  scorer_id uuid references public.spelers(id) on delete set null,
  assist_id uuid references public.spelers(id) on delete set null,
  eigen_goal_tegenstander boolean not null default false,
  volgorde int not null default 1,
  check (eigen_goal_tegenstander or scorer_id is not null),
  check (scorer_id is null or assist_id is null or scorer_id <> assist_id)
);
create index on public.doelpunten (wedstrijd_id);

create table public.kaarten (
  id uuid primary key default gen_random_uuid(),
  wedstrijd_id uuid not null references public.wedstrijden(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  kleur text not null check (kleur in ('geel','geel-rood','rood'))
);

-- Rollen per wedstrijd: vlagger, koeljoppe, rijder, kantine
create table public.wedstrijdrollen (
  wedstrijd_id uuid not null references public.wedstrijden(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  rol text not null check (rol in ('vlagger','koeljoppe','rijder','kantine')),
  primary key (wedstrijd_id, speler_id, rol)
);

create table public.opvallend (
  id uuid primary key default gen_random_uuid(),
  seizoen text not null references public.seizoenen(id),
  soort text not null check (soort in ('staf','opmerking')),
  onderwerp text not null check (char_length(onderwerp) <= 80),
  tekst text not null check (char_length(tekst) <= 200),
  volgorde int not null default 1
);

-- Afmelden: antwoord zien alle teamleden, de reden alleen beheerders en de speler zelf
create table public.afmeldingen (
  wedstrijd_id uuid not null references public.wedstrijden(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  antwoord text not null check (antwoord in ('ja','nee','misschien')),
  bijgewerkt_op timestamptz not null default now(),
  primary key (wedstrijd_id, speler_id)
);
create table public.afmeldredenen (
  wedstrijd_id uuid not null,
  speler_id uuid not null,
  reden text not null check (char_length(reden) <= 200),
  primary key (wedstrijd_id, speler_id),
  foreign key (wedstrijd_id, speler_id) references public.afmeldingen on delete cascade
);

-- ---------- Statuten en blakers ----------
create table public.statuten (
  id uuid primary key default gen_random_uuid(),
  tekst text not null check (char_length(tekst) <= 300),
  prijs numeric(5,2) not null check (prijs >= 0),
  volgorde int not null default 1,
  geldig_vanaf date not null default current_date,
  gearchiveerd boolean not null default false
);
create table public.vrijstellingen (
  regel_id uuid not null references public.statuten(id) on delete cascade,
  speler_id uuid not null references public.spelers(id) on delete cascade,
  toelichting text,
  primary key (regel_id, speler_id)
);
create table public.blakers (
  id uuid primary key default gen_random_uuid(),
  speler_id uuid not null references public.spelers(id) on delete cascade,
  regel_id uuid references public.statuten(id) on delete set null,
  reden text not null,               -- vastgelegd op het moment van geven
  prijs numeric(5,2) not null,       -- idem
  datum date not null default current_date,
  status text not null default 'open' check (status in ('open','ingelost','vervallen')),
  toelichting text
);

-- ---------- Instellingen, wijzigingen, ophaalrondes, agenda ----------
create table public.instellingen (
  sleutel text primary key,
  waarde jsonb not null
);
insert into public.instellingen (sleutel, waarde) values
  ('onderdelen', '{"agenda":true,"afmelden":false,"rijschema":false,"kantine":false,"koeljoppe":false,"blakers":false,"statuten":false}'),
  ('verzamelen_thuis_min', '60'),
  ('verzamelen_uit_min', '75'),
  ('autos_per_uitwedstrijd', '4'),
  ('min_wedstrijden_ranglijst', '3'),
  ('meest_effectief', '"goals_assists"'),
  ('blaker_waarde', '"1 blaker = 14 bier"'),
  ('stats_vanaf', '"2027-01-24"');

create table public.wijzigingen (
  id bigint generated always as identity primary key,
  tabel text not null,
  actie text not null,
  door uuid,
  op timestamptz not null default now(),
  oud jsonb,
  nieuw jsonb
);
create index on public.wijzigingen (op desc);

create table public.ophaalrondes (
  id bigint generated always as identity primary key,
  gestart_op timestamptz not null default now(),
  klaar_op timestamptz,
  status text not null default 'bezig' check (status in ('bezig','gelukt','afgekeurd','mislukt')),
  planner text,
  meldingen jsonb not null default '[]',
  momentopname jsonb
);
create index on public.ophaalrondes (gestart_op desc);

create table public.agenda_sleutels (
  profiel_id uuid primary key references public.profielen(id) on delete cascade,
  sleutel text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  aangemaakt_op timestamptz not null default now()
);

-- ---------- Wijzigingslog ----------
create or replace function public.log_wijziging() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.wijzigingen (tabel, actie, door, oud, nieuw)
  values (tg_table_name, tg_op, (select auth.uid()),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['instellingen','statuten','vrijstellingen','blakers','spelers','profielen','uitnodigingen','opvallend','wedstrijden']
  loop
    execute format('create trigger log_%1$s after insert or update or delete on public.%1$I
                    for each row execute function public.log_wijziging()', t);
  end loop;
end $$;

-- Handmatige wijzigingen aan wedstrijden onthouden, zodat de ophaaltaak ze niet overschrijft
create or replace function public.markeer_handmatig() returns trigger
language plpgsql set search_path = '' as $$
declare v text;
begin
  if (select auth.uid()) is not null then   -- alleen ingelogde beheerders, niet de ophaaltaak
    foreach v in array array['aftrap','thuisteam','uitteam','sportpark','adres','plaats','goals_thuis','goals_uit','status','soort']
    loop
      if to_jsonb(new) -> v is distinct from to_jsonb(old) -> v
         and not v = any(new.handmatige_velden) then
        new.handmatige_velden := new.handmatige_velden || v;
      end if;
    end loop;
  end if;
  new.bijgewerkt_op := now();
  return new;
end $$;
create trigger handmatig before update on public.wedstrijden
  for each row execute function public.markeer_handmatig();
