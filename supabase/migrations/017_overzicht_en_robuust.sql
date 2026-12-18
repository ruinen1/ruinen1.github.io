-- Overzicht en robuustheid: rol trainer, takenlijst, systeemstatus, mededelingen, berichtenlog,
-- automatisch trainingsrooster met rustperiodes, Mijn seizoen, seizoenswissel, back-ups.

-- ---------- Rol trainer (staf = beheerder of trainer) ----------
alter table public.profielen drop constraint if exists profielen_rol_check;
alter table public.profielen add constraint profielen_rol_check check (rol in ('teamlid', 'trainer', 'beheerder'));

create or replace function intern.is_staf() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profielen p
                 where p.id = (select auth.uid()) and p.status = 'actief' and p.rol in ('beheerder', 'trainer'));
$$;
grant execute on function intern.is_staf() to authenticated;

-- Extra schrijfrechten voor trainers (bovenop de bestaande beheerdersregels)
do $$
declare t text;
begin
  foreach t in array array['trainingsschema','trainingen','wedstrijdrollen','kratje','opstellingen','doelpunten','kaarten','afmeldingen','trainingsafmeldingen','trainingsredenen','afmeldredenen']
  loop
    execute format('create policy "staf schrijft" on public.%I for all to authenticated using ((select intern.is_staf())) with check ((select intern.is_staf()))', t);
  end loop;
end $$;
create policy "staf wijzigt uitslag" on public.wedstrijden for update to authenticated
  using ((select intern.is_staf())) with check ((select intern.is_staf()));

-- ---------- Berichten (meldingencentrum in de app) ----------
create table public.berichten (
  id bigint generated always as identity primary key,
  titel text not null check (char_length(titel) <= 120),
  tekst text not null check (char_length(tekst) <= 400),
  url text check (url ~ '^https://ruinen1\.github\.io/'),
  ontvangers uuid[],                       -- null = alle teamleden
  op timestamptz not null default now()
);
create index on public.berichten (op desc);
alter table public.berichten enable row level security;
create policy "eigen berichten lezen" on public.berichten for select to authenticated
  using ((select intern.is_teamlid()) and (ontvangers is null or (select auth.uid()) = any (ontvangers)));

-- ---------- Mededelingen (prikbord) ----------
create table public.mededelingen (
  id uuid primary key default gen_random_uuid(),
  tekst text not null check (char_length(tekst) between 1 and 300),
  door uuid references public.profielen(id) on delete set null default auth.uid(),
  geplaatst_op timestamptz not null default now(),
  tot date not null default (current_date + 7),
  push boolean not null default false
);
alter table public.mededelingen enable row level security;
create policy "teamlid leest" on public.mededelingen for select to authenticated using ((select intern.is_teamlid()));
create policy "staf schrijft" on public.mededelingen for all to authenticated using ((select intern.is_staf())) with check ((select intern.is_staf()));
create or replace function intern.mededeling_geplaatst() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.push then perform intern.meldingen_sein(jsonb_build_object('actie', 'mededeling', 'id', new.id)); end if;
  return new;
end $$;
create trigger mededeling_geplaatst after insert on public.mededelingen for each row execute function intern.mededeling_geplaatst();

-- Nieuwe soorten meldingen: mededelingen (iedereen) en beheer (alleen staf)
alter table public.push_abonnementen alter column soorten set default '{kratje,aanmelden,training,wedstrijd,mededeling,beheer}';
update public.push_abonnementen set soorten = array(select distinct unnest(soorten || '{mededeling,beheer}'::text[]));

-- ---------- Trainingsrooster: rustperiodes, koppeling aan schema, handmatige uitzonderingen ----------
create table public.trainingsrust (
  id uuid primary key default gen_random_uuid(),
  van date not null,
  tot date not null,
  omschrijving text not null check (char_length(omschrijving) between 1 and 80),
  check (tot >= van)
);
alter table public.trainingsrust enable row level security;
create policy "teamlid leest" on public.trainingsrust for select to authenticated using ((select intern.is_teamlid()));
create policy "beheerder schrijft" on public.trainingsrust for all to authenticated using ((select intern.is_beheerder())) with check ((select intern.is_beheerder()));

-- Kerstvakantie: geen trainingen tot en met 4 januari (zoals afgesproken)
insert into public.trainingsrust (van, tot, omschrijving) values ('2026-12-19', '2027-01-04', 'Kerstvakantie');

alter table public.trainingen add column if not exists schema_id uuid references public.trainingsschema(id) on delete set null;
alter table public.trainingen add column if not exists handmatig boolean not null default false;
update public.trainingen t set schema_id = s.id
  from public.trainingsschema s
  where t.schema_id is null and extract(isodow from t.begin at time zone 'Europe/Amsterdam') = s.weekdag;

-- Handmatige wijziging van één training: die volgt het schema daarna niet meer
create or replace function intern.training_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('ruinen1.stil', true), '') <> '1' then
    if new."begin" is distinct from old."begin" or new.eind is distinct from old.eind
       or new.locatie is distinct from old.locatie or new.status is distinct from old.status then
      new.handmatig := true;
    end if;
    if new."begin" > now() and (new.status is distinct from old.status or new."begin" is distinct from old."begin") then
      perform intern.meldingen_sein(jsonb_build_object('actie', 'training', 'id', new.id));
    end if;
  end if;
  new.bijgewerkt_op := now();
  return new;
end $$;

-- Het rooster bijwerken: schema is leidend, 8 weken vooruit, nooit in rustperiodes of buiten het seizoen.
-- Handmatig aangepaste trainingen blijven staan. Geeft aantallen terug.
create or replace function intern.plan_trainingen() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tz text := 'Europe/Amsterdam';
  v_vandaag date := (now() at time zone 'Europe/Amsterdam')::date;
  v_einde date := v_vandaag + 56;
  v_seizoen record; t record; s record; v_dag date; v_begin timestamptz; v_eind timestamptz;
  v_nieuw int := 0; v_gewijzigd int := 0; v_weg int := 0; v_binnenkort int := 0; v_oud text;
begin
  v_oud := coalesce(current_setting('ruinen1.stil', true), '');
  perform set_config('ruinen1.stil', '1', true);
  select * into v_seizoen from public.seizoenen where actief limit 1;

  -- 1. Bestaande automatische trainingen nalopen
  for t in select * from public.trainingen where not handmatig and "begin" > now() loop
    v_dag := (t."begin" at time zone v_tz)::date;
    select * into s from public.trainingsschema where id = t.schema_id;
    if s.id is null or extract(isodow from v_dag) <> s.weekdag
       or exists (select 1 from public.trainingsrust r where v_dag between r.van and r.tot)
       or v_seizoen.id is null or v_dag not between v_seizoen.start and v_seizoen.eind then
      delete from public.trainingen where id = t.id;
      v_weg := v_weg + 1;
      if v_dag <= v_vandaag + 14 then v_binnenkort := v_binnenkort + 1; end if;
    else
      v_begin := (v_dag + s.begintijd) at time zone v_tz;
      v_eind := (v_dag + s.eindtijd) at time zone v_tz;
      if t."begin" <> v_begin or t.eind <> v_eind or t.locatie is distinct from s.locatie then
        update public.trainingen set "begin" = v_begin, eind = v_eind, locatie = s.locatie where id = t.id;
        v_gewijzigd := v_gewijzigd + 1;
        if v_dag <= v_vandaag + 14 then v_binnenkort := v_binnenkort + 1; end if;
      end if;
    end if;
  end loop;

  -- 2. Ontbrekende trainingen aanvullen
  if v_seizoen.id is not null then
    v_dag := v_vandaag;
    while v_dag <= least(v_einde, v_seizoen.eind) loop
      if v_dag >= v_seizoen.start and not exists (select 1 from public.trainingsrust r where v_dag between r.van and r.tot) then
        for s in select * from public.trainingsschema where weekdag = extract(isodow from v_dag) loop
          v_begin := (v_dag + s.begintijd) at time zone v_tz;
          if v_begin > now()
             and not exists (select 1 from public.trainingen x where x.schema_id = s.id and (x."begin" at time zone v_tz)::date = v_dag)
             and not exists (select 1 from public.trainingen x where x."begin" = v_begin) then
            insert into public.trainingen (seizoen, "begin", eind, locatie, schema_id)
            values (v_seizoen.id, v_begin, (v_dag + s.eindtijd) at time zone v_tz, s.locatie, s.id);
            v_nieuw := v_nieuw + 1;
          end if;
        end loop;
      end if;
      v_dag := v_dag + 1;
    end loop;
  end if;

  perform set_config('ruinen1.stil', v_oud, true);
  return jsonb_build_object('nieuw', v_nieuw, 'gewijzigd', v_gewijzigd, 'weg', v_weg, 'binnenkort', v_binnenkort);
end $$;
revoke execute on function intern.plan_trainingen() from public, anon, authenticated;

-- Schema of rustperiode wijzigen via één functie: met voorbeeld (er verandert dan niets) of echt.
create or replace function public.wijzig_rooster(
  p_wat text, p_actie text, p_id uuid default null,
  p_weekdag int default null, p_begintijd time default null, p_eindtijd time default null, p_locatie text default null,
  p_van date default null, p_tot date default null, p_omschrijving text default null,
  p_voorbeeld boolean default true)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_res jsonb; v_tekst text;
begin
  if not (select intern.is_staf()) then raise exception 'Alleen voor beheerders en trainers'; end if;
  if p_wat not in ('schema', 'rust') or p_actie not in ('toevoegen', 'wijzigen', 'verwijderen') then raise exception 'Onbekende wijziging'; end if;
  begin
    if p_wat = 'schema' then
      if p_actie <> 'verwijderen' and (p_weekdag not between 1 and 7 or p_begintijd is null or p_eindtijd is null or p_eindtijd <= p_begintijd) then
        raise exception 'Kies een dag en een eindtijd na de begintijd';
      end if;
      if p_actie = 'toevoegen' then
        insert into public.trainingsschema (weekdag, begintijd, eindtijd, locatie) values (p_weekdag, p_begintijd, p_eindtijd, nullif(trim(p_locatie), ''));
      elsif p_actie = 'wijzigen' then
        update public.trainingsschema set weekdag = p_weekdag, begintijd = p_begintijd, eindtijd = p_eindtijd, locatie = nullif(trim(p_locatie), '') where id = p_id;
      else
        delete from public.trainingsschema where id = p_id;
      end if;
    else
      if p_actie <> 'verwijderen' and (p_van is null or p_tot is null or p_tot < p_van or coalesce(trim(p_omschrijving), '') = '') then
        raise exception 'Vul een omschrijving en een geldige periode in';
      end if;
      if p_actie = 'toevoegen' then
        insert into public.trainingsrust (van, tot, omschrijving) values (p_van, p_tot, trim(p_omschrijving));
      elsif p_actie = 'wijzigen' then
        update public.trainingsrust set van = p_van, tot = p_tot, omschrijving = trim(p_omschrijving) where id = p_id;
      else
        delete from public.trainingsrust where id = p_id;
      end if;
    end if;
    v_res := intern.plan_trainingen();
    if p_voorbeeld then
      raise exception using errcode = 'RUIN1', message = v_res::text;   -- alles terugdraaien
    end if;
  exception when sqlstate 'RUIN1' then
    return sqlerrm::jsonb || '{"voorbeeld": true}';
  end;
  -- Eén seintje als er de komende twee weken iets verandert
  if (v_res->>'binnenkort')::int > 0 then
    v_tekst := 'Het trainingsrooster is aangepast. Kijk even of je trainingen nog kloppen.';
    perform intern.meldingen_sein(jsonb_build_object('actie', 'rooster', 'tekst', v_tekst));
  end if;
  return v_res;
end $$;
revoke execute on function public.wijzig_rooster(text, text, uuid, int, time, time, text, date, date, text, boolean) from public, anon;
grant execute on function public.wijzig_rooster(text, text, uuid, int, time, time, text, date, date, text, boolean) to authenticated;

-- Meerdere trainingen tegelijk aanpassen: nu ook voor trainers; zonder schema-aanpassing worden het uitzonderingen
create or replace function public.pas_trainingen_aan(
  p_vanaf date, p_tot date, p_weekdag int default null, p_nieuwe_weekdag int default null,
  p_begintijd time default null, p_eindtijd time default null, p_locatie text default null,
  p_schema boolean default true)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  t record; v_dag date; v_nieuw date; v_begin timestamptz; v_eind timestamptz; v_n int := 0;
  v_dagen text[] := array['maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag','zondag'];
  v_tekst text; v_eerste date;
begin
  if not (select intern.is_staf()) then raise exception 'Alleen voor beheerders en trainers'; end if;
  if p_vanaf is null or p_tot is null or p_tot < p_vanaf then raise exception 'Kies een geldige periode'; end if;
  if p_weekdag is not null and p_weekdag not between 1 and 7 then raise exception 'Onbekende dag'; end if;
  if p_nieuwe_weekdag is not null and (p_weekdag is null or p_nieuwe_weekdag not between 1 and 7) then
    raise exception 'Kies eerst welke trainingsdag je wilt verzetten';
  end if;
  if char_length(p_locatie) > 120 then raise exception 'Locatie is te lang'; end if;
  if p_begintijd is null and p_eindtijd is null and p_locatie is null and (p_nieuwe_weekdag is null or p_nieuwe_weekdag = p_weekdag) then
    raise exception 'Er is niets om aan te passen';
  end if;
  perform set_config('ruinen1.stil', '1', true);
  -- Wordt het schema aangepast? Dan bevriezen we de trainingen vóór de periode, zodat die niet meeschuiven.
  if p_schema and p_weekdag is not null then
    update public.trainingen set handmatig = true
    where not handmatig and "begin" > now() and (("begin" at time zone 'Europe/Amsterdam')::date < p_vanaf)
      and extract(isodow from "begin" at time zone 'Europe/Amsterdam') = p_weekdag;
  end if;
  for t in
    select * from public.trainingen
    where "begin" > now()
      and ("begin" at time zone 'Europe/Amsterdam')::date between p_vanaf and p_tot
      and (p_weekdag is null or extract(isodow from "begin" at time zone 'Europe/Amsterdam') = p_weekdag)
    order by "begin"
  loop
    v_dag := (t."begin" at time zone 'Europe/Amsterdam')::date;
    v_nieuw := v_dag + coalesce(p_nieuwe_weekdag - p_weekdag, 0);
    v_begin := (v_nieuw + coalesce(p_begintijd, (t."begin" at time zone 'Europe/Amsterdam')::time)) at time zone 'Europe/Amsterdam';
    v_eind := (v_nieuw + coalesce(p_eindtijd, (t.eind at time zone 'Europe/Amsterdam')::time)) at time zone 'Europe/Amsterdam';
    if v_eind <= v_begin then raise exception 'De eindtijd moet na de begintijd liggen'; end if;
    begin
      update public.trainingen set "begin" = v_begin, eind = v_eind,
        locatie = case when p_locatie is null then locatie else nullif(trim(p_locatie), '') end,
        handmatig = handmatig or not (p_schema and p_weekdag is not null)
      where id = t.id;
    exception when unique_violation then
      raise exception 'Op % staat al een training op dat tijdstip', to_char(v_nieuw, 'DD-MM-YYYY');
    end;
    v_n := v_n + 1;
    v_eerste := least(coalesce(v_eerste, v_nieuw), v_nieuw);
  end loop;
  if p_schema and p_weekdag is not null then
    update public.trainingsschema set
      weekdag = coalesce(p_nieuwe_weekdag, weekdag),
      begintijd = coalesce(p_begintijd, begintijd),
      eindtijd = coalesce(p_eindtijd, eindtijd),
      locatie = case when p_locatie is null then locatie else nullif(trim(p_locatie), '') end
    where weekdag = p_weekdag;
    perform intern.plan_trainingen();
  end if;
  perform set_config('ruinen1.stil', '', true);
  if v_n > 0 then
    v_tekst := format('Vanaf %s %s: %s training%s.',
      v_dagen[extract(isodow from v_eerste)::int], to_char(v_eerste, 'FMDD-FMMM'),
      v_n, case when v_n = 1 then '' else 'en' end)
      || case when p_nieuwe_weekdag is not null and p_nieuwe_weekdag <> p_weekdag then ' Nieuwe dag: ' || v_dagen[p_nieuwe_weekdag] || '.' else '' end
      || case when p_begintijd is not null or p_eindtijd is not null then ' Tijd: '
           || coalesce(to_char(p_begintijd, 'HH24:MI'), 'zelfde begintijd') || '–' || coalesce(to_char(p_eindtijd, 'HH24:MI'), 'zelfde eindtijd') || '.' else '' end
      || case when p_locatie is not null then ' Locatie: ' || coalesce(nullif(trim(p_locatie), ''), 'geen') || '.' else '' end;
    perform intern.meldingen_sein(jsonb_build_object('actie', 'rooster', 'tekst', left(v_tekst, 300)));
  end if;
  return v_n;
end $$;

-- Elke nacht het rooster aanvullen
select cron.schedule('ruinen1-trainingen', '23 2 * * *', $$select intern.plan_trainingen()$$);

-- ---------- Takenlijst ----------
create or replace function intern.taken(p_beheerder boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb := '[]'::jsonb; r record; n int;
  v_ond jsonb := coalesce((select waarde from public.instellingen where sleutel = 'onderdelen'), '{}');
  v_vanaf date := coalesce((select (waarde #>> '{}')::date from public.instellingen where sleutel = 'stats_vanaf'), '2000-01-01');
  v_tz text := 'Europe/Amsterdam';
begin
  -- Uitslag ontbreekt
  for r in select * from public.wedstrijden where status = 'gepland' and aftrap < now() - interval '3 hours' and aftrap > now() - interval '30 days' order by aftrap loop
    v := v || jsonb_build_object('prio', 1, 'soort', 'uitslag', 'titel', 'Uitslag ontbreekt: ' || r.thuisteam || ' – ' || r.uitteam,
      'sub', to_char(r.aftrap at time zone v_tz, 'DD-MM'), 'link', '#/beheer/w/' || r.id);
  end loop;
  -- Opstelling/doelpunten nog niet ingevoerd
  for r in select w.* from public.wedstrijden w where w.status = 'gespeeld' and (w.aftrap at time zone v_tz)::date >= v_vanaf
            and w.aftrap > now() - interval '60 days'
            and not exists (select 1 from public.opstellingen o where o.wedstrijd_id = w.id) order by w.aftrap loop
    v := v || jsonb_build_object('prio', 2, 'soort', 'opstelling', 'titel', 'Opstelling en doelpunten invoeren',
      'sub', r.thuisteam || ' – ' || r.uitteam || ' (' || r.goals_thuis || '–' || r.goals_uit || ')', 'link', '#/beheer/w/' || r.id);
  end loop;
  -- Kratje bier / hapjes nog niet ingedeeld
  if (v_ond->>'koeljoppe')::boolean then
    for r in select w.* from public.wedstrijden w where w.status = 'gepland' and w.aftrap > now() and w.aftrap < now() + interval '7 days'
              and not exists (select 1 from public.wedstrijdrollen x where x.wedstrijd_id = w.id and x.rol = case when w.ruinen_thuis then 'koeljoppe' else 'hapjes' end) loop
      v := v || jsonb_build_object('prio', case when r.aftrap < now() + interval '3 days' then 1 else 2 end, 'soort', 'kratje',
        'titel', case when r.ruinen_thuis then 'Kratje bier indelen' else 'Hapjes indelen' end,
        'sub', case when r.ruinen_thuis then r.uitteam else r.thuisteam end || ', ' || to_char(r.aftrap at time zone v_tz, 'DD-MM'), 'link', '#/kratje');
    end loop;
    for r in select w.* from public.wedstrijden w where w.status = 'gespeeld' and w.ruinen_thuis and w.aftrap > now() - interval '21 days'
              and exists (select 1 from public.wedstrijdrollen x where x.wedstrijd_id = w.id and x.rol = 'koeljoppe')
              and not exists (select 1 from public.kratje k where k.wedstrijd_id = w.id) loop
      v := v || jsonb_build_object('prio', 2, 'soort', 'kratje', 'titel', 'Kratje afvinken: meegenomen of niet?', 'sub', r.uitteam, 'link', '#/kratje');
    end loop;
  end if;
  -- Trainingen: schema maar niets ingepland de komende twee weken
  if exists (select 1 from public.trainingsschema) and not exists (select 1 from public.trainingen where "begin" between now() and now() + interval '14 days')
     and not exists (select 1 from public.trainingsrust where current_date + 7 between van and tot) then
    v := v || jsonb_build_object('prio', 2, 'soort', 'training', 'titel', 'Geen trainingen ingepland', 'sub', 'Controleer het schema en de rustperiodes', 'link', '#/beheer/trainingen');
  end if;
  if p_beheerder then
    -- Toegangsaanvragen
    select count(*) into n from public.toegangsaanvragen where status = 'open';
    if n > 0 then v := v || jsonb_build_object('prio', 1, 'soort', 'toegang', 'titel', n || ' toegangsaanvra' || case when n = 1 then 'ag' else 'gen' end, 'sub', 'Goedkeuren of afwijzen', 'link', '#/beheer/toegang'); end if;
    -- Ophalen van uitslagen en stand
    select * into r from public.sitestatus limit 1;
    if r.storing is not null or r.laatst_gelukt is null or r.laatst_gelukt < now() - interval '36 hours' then
      v := v || jsonb_build_object('prio', 1, 'soort', 'systeem', 'titel', 'Uitslagen en stand worden niet bijgewerkt', 'sub', coalesce(r.storing, 'Laatst gelukt: ' || coalesce(to_char(r.laatst_gelukt at time zone v_tz, 'DD-MM HH24:MI'), 'nooit')), 'link', '#/beheer/status');
    end if;
    -- Seizoen
    select * into r from public.seizoenen where actief limit 1;
    if r.id is null then
      v := v || jsonb_build_object('prio', 1, 'soort', 'seizoen', 'titel', 'Er is geen actief seizoen', 'sub', 'Start een nieuw seizoen', 'link', '#/beheer/seizoen');
    elsif r.eind < current_date + 30 then
      v := v || jsonb_build_object('prio', 2, 'soort', 'seizoen', 'titel', 'Seizoen loopt af op ' || to_char(r.eind, 'DD-MM'), 'sub', 'Bereid het nieuwe seizoen voor', 'link', '#/beheer/seizoen');
    end if;
    -- Dubbele spelers of wedstrijden
    for r in select lower(trim(naam)) k, count(*) c from public.spelers where actief group by 1 having count(*) > 1 loop
      v := v || jsonb_build_object('prio', 2, 'soort', 'dubbel', 'titel', 'Speler staat er dubbel in', 'sub', r.k, 'link', '#/beheer/spelers');
    end loop;
    for r in select thuisteam, uitteam, (aftrap at time zone v_tz)::date d from public.wedstrijden group by 1, 2, 3 having count(*) > 1 loop
      v := v || jsonb_build_object('prio', 2, 'soort', 'dubbel', 'titel', 'Wedstrijd staat er dubbel in', 'sub', r.thuisteam || ' – ' || r.uitteam || ', ' || to_char(r.d, 'DD-MM'), 'link', '#/beheer/wedstrijden');
    end loop;
    -- Spelers zonder account
    select count(*) into n from public.spelers s where s.actief and not s.gast and not exists (select 1 from public.profielen p where p.speler_id = s.id);
    if n > 0 then v := v || jsonb_build_object('prio', 3, 'soort', 'account', 'titel', n || ' speler' || case when n = 1 then ' heeft' else 's hebben' end || ' nog geen account', 'sub', 'Nodig ze uit via Teamleden en toegang', 'link', '#/beheer/toegang'); end if;
  end if;
  return coalesce((select jsonb_agg(x order by (x->>'prio')::int) from jsonb_array_elements(v) x), '[]'::jsonb);
end $$;
revoke execute on function intern.taken(boolean) from public, anon, authenticated;

create or replace function public.beheer_taken() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select intern.is_staf()) then return '[]'::jsonb; end if;
  return intern.taken((select intern.is_beheerder()));
end $$;
revoke execute on function public.beheer_taken() from public, anon;
grant execute on function public.beheer_taken() to authenticated;

-- Voor de dagelijkse herinnering (alleen service-rol): dringende taken
create or replace function public.dringende_taken() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(intern.taken(true)) x where (x->>'prio')::int = 1
$$;
revoke execute on function public.dringende_taken() from public, anon, authenticated;
grant execute on function public.dringende_taken() to service_role;

-- ---------- Systeemstatus ----------
create or replace function public.systeemstatus() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not (select intern.is_beheerder()) then raise exception 'Alleen voor beheerders'; end if;
  select jsonb_build_object(
    'ophalen', (select to_jsonb(s) from public.sitestatus s limit 1),
    'taken', (select coalesce(jsonb_agg(jsonb_build_object('naam', j.jobname, 'schema', j.schedule,
        'laatst', (select jsonb_build_object('start', d.start_time, 'status', d.status, 'bericht', left(d.return_message, 200))
                   from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1),
        'fouten_24u', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed' and d.start_time > now() - interval '24 hours'))
        order by j.jobname), '[]') from cron.job j where j.jobname like 'ruinen1-%'),
    'push_telefoons', (select count(*) from public.push_abonnementen),
    'agenda_links', (select count(*) from public.agenda_sleutels),
    'laatste_bericht', (select max(op) from public.berichten),
    'trainingen_tot', (select max("begin") from public.trainingen),
    'back_ups', (select coalesce(jsonb_agg(jsonb_build_object('naam', o.name, 'op', o.created_at) order by o.created_at desc), '[]')
                 from (select * from storage.objects where bucket_id = 'backups' order by created_at desc limit 5) o),
    'aanroep_fouten_24u', (select count(*) from net._http_response r where r.created > now() - interval '24 hours' and (r.status_code >= 400 or r.error_msg is not null))
  ) into v;
  return v;
end $$;
revoke execute on function public.systeemstatus() from public, anon;
grant execute on function public.systeemstatus() to authenticated;

-- ---------- Mijn seizoen ----------
create or replace function public.mijn_seizoen() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_ik uuid := (select intern.mijn_speler_id()); v_s record; v_vanaf date;
begin
  if not (select intern.is_teamlid()) or v_ik is null then return null; end if;
  select * into v_s from public.seizoenen where actief limit 1;
  v_vanaf := greatest(coalesce(v_s.start, '2000-01-01'), coalesce((select (waarde #>> '{}')::date from public.instellingen where sleutel = 'stats_vanaf'), '2000-01-01'));
  return jsonb_build_object(
    'wedstrijden', (select count(*) from public.opstellingen o join public.wedstrijden w on w.id = o.wedstrijd_id
                    where o.speler_id = v_ik and w.status = 'gespeeld' and (w.aftrap at time zone 'Europe/Amsterdam')::date >= v_vanaf),
    'goals', (select count(*) from public.doelpunten d join public.wedstrijden w on w.id = d.wedstrijd_id
              where d.scorer_id = v_ik and (w.aftrap at time zone 'Europe/Amsterdam')::date >= v_vanaf),
    'assists', (select count(*) from public.doelpunten d join public.wedstrijden w on w.id = d.wedstrijd_id
                where d.assist_id = v_ik and (w.aftrap at time zone 'Europe/Amsterdam')::date >= v_vanaf),
    'trainingen', (select count(*) from public.trainingen t where t.status = 'gepland' and t."begin" < now() and t."begin" >= v_vanaf),
    'trainingen_afwezig', (select count(*) from public.trainingsafmeldingen a join public.trainingen t on t.id = a.training_id
                           where a.speler_id = v_ik and t.status = 'gepland' and t."begin" < now() and t."begin" >= v_vanaf),
    'taken', (select count(*) from public.wedstrijdrollen r join public.wedstrijden w on w.id = r.wedstrijd_id
              where r.speler_id = v_ik and r.rol in ('koeljoppe', 'hapjes') and w.aftrap >= v_vanaf),
    'blakers', (select count(*) from public.blakers b where b.speler_id = v_ik and b.datum >= v_vanaf),
    'motm', (select count(*) from (select m.wedstrijd_id from public.motm_stemmen m group by m.wedstrijd_id, m.speler_id
              having m.speler_id = v_ik and count(*) = (select max(c) from (select count(*) c from public.motm_stemmen x where x.wedstrijd_id = m.wedstrijd_id group by x.speler_id) y)) z)
  );
end $$;
revoke execute on function public.mijn_seizoen() from public, anon;
grant execute on function public.mijn_seizoen() to authenticated;

-- ---------- Seizoenswissel ----------
create or replace function public.nieuw_seizoen(p_id text, p_start date, p_eind date, p_stoppen uuid[] default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select intern.is_beheerder()) then raise exception 'Alleen voor beheerders'; end if;
  if p_id !~ '^\d{4}-\d{4}$' then raise exception 'Gebruik de vorm 2027-2028'; end if;
  if p_eind <= p_start then raise exception 'Het einde moet na het begin liggen'; end if;
  if exists (select 1 from public.seizoenen where id = p_id) then raise exception 'Dit seizoen bestaat al'; end if;
  update public.seizoenen set actief = false where actief;
  insert into public.seizoenen (id, start, eind, actief) values (p_id, p_start, p_eind, true);
  update public.spelers set actief = false where id = any (coalesce(p_stoppen, '{}'));
  perform intern.plan_trainingen();
end $$;
revoke execute on function public.nieuw_seizoen(text, date, date, uuid[]) from public, anon;
grant execute on function public.nieuw_seizoen(text, date, date, uuid[]) to authenticated;

-- ---------- Wekelijkse back-up (opslag, alleen beheerders kunnen lezen) ----------
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;
create policy "beheerder leest back-ups" on storage.objects for select to authenticated
  using (bucket_id = 'backups' and (select intern.is_beheerder()));

create or replace function intern.functie_sein(p_functie text, p_body jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_geheim text; v_id bigint;
begin
  select decrypted_secret into v_geheim from vault.decrypted_secrets where name = 'ophaal_geheim';
  select net.http_post(
    url := 'https://fjflshepxnizrcrhxgqs.supabase.co/functions/v1/' || p_functie,
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ophaal-geheim', v_geheim),
    timeout_milliseconds := 60000) into v_id;
  return v_id;
end $$;
revoke execute on function intern.functie_sein(text, jsonb) from public, anon, authenticated;
select cron.schedule('ruinen1-backup', '41 3 * * 1', $$select intern.functie_sein('backup', '{"actie":"maak"}'::jsonb)$$);

-- Oude berichten opruimen (ouder dan 60 dagen) samen met de verstuurd-administratie
create or replace function public.eerste_keer(p_sleutel text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  delete from intern.verstuurd where op < now() - interval '120 days';
  delete from public.berichten where op < now() - interval '60 days';
  insert into intern.verstuurd (sleutel) values (p_sleutel) on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Logboek ook voor de nieuwe tabellen
create trigger log_trainingsrust after insert or update or delete on public.trainingsrust for each row execute function intern.log_wijziging();
create trigger log_mededelingen after insert or update or delete on public.mededelingen for each row execute function intern.log_wijziging();

-- Uitnodigen als trainer
alter table public.uitnodigingen drop constraint if exists uitnodigingen_rol_check;
alter table public.uitnodigingen add constraint uitnodigingen_rol_check check (rol in ('teamlid', 'trainer', 'beheerder'));

-- Trainer/aanvoerder mag ook uitslagen opslaan en het kratje afhandelen
do $$
declare f text;
begin
  foreach f in array array['public.bewaar_wedstrijd', 'public.kratje_afhandelen'] loop
    execute replace(pg_get_functiondef(f::regproc), 'intern.is_beheerder()', 'intern.is_staf()');
  end loop;
end $$;
