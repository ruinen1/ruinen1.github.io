-- RLS op elke tabel. Openbaar: seizoenen, tegenstanders, wedstrijden, stand.
-- Teamleden: lezen van spelersgegevens, eigen afmelding schrijven. Beheerders: al het andere.

do $$
declare t text;
begin
  foreach t in array array['profielen','uitnodigingen','toegangsaanvragen','seizoenen','tegenstanders','wedstrijden','stand',
    'spelers','opstellingen','doelpunten','kaarten','wedstrijdrollen','opvallend','afmeldingen','afmeldredenen',
    'statuten','vrijstellingen','blakers','instellingen','wijzigingen','ophaalrondes','agenda_sleutels']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Openbare tabellen: iedereen leest, beheerders schrijven
do $$
declare t text;
begin
  foreach t in array array['seizoenen','tegenstanders','wedstrijden','stand'] loop
    execute format('create policy "iedereen leest" on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy "beheerder schrijft" on public.%I for all to authenticated
                    using ((select public.is_beheerder())) with check ((select public.is_beheerder()))', t);
  end loop;
end $$;

-- Teamtabellen: teamleden lezen, beheerders schrijven
do $$
declare t text;
begin
  foreach t in array array['spelers','opstellingen','doelpunten','kaarten','wedstrijdrollen','opvallend',
                           'statuten','vrijstellingen','blakers','instellingen'] loop
    execute format('create policy "teamlid leest" on public.%I for select to authenticated using ((select public.is_teamlid()))', t);
    execute format('create policy "beheerder schrijft" on public.%I for all to authenticated
                    using ((select public.is_beheerder())) with check ((select public.is_beheerder()))', t);
  end loop;
end $$;

-- Afmeldingen: teamleden lezen; eigen antwoord of beheerder schrijft
create policy "teamlid leest" on public.afmeldingen for select to authenticated using ((select public.is_teamlid()));
create policy "eigen of beheerder schrijft" on public.afmeldingen for all to authenticated
  using ((select public.is_beheerder()) or (speler_id = (select public.mijn_speler_id())))
  with check ((select public.is_beheerder()) or (speler_id = (select public.mijn_speler_id())));

-- Reden van afmelden: alleen eigen of beheerder
create policy "eigen of beheerder" on public.afmeldredenen for all to authenticated
  using ((select public.is_beheerder()) or (speler_id = (select public.mijn_speler_id())))
  with check ((select public.is_beheerder()) or (speler_id = (select public.mijn_speler_id())));

-- Profielen: eigen profiel lezen; beheerder leest en wijzigt alles
create policy "eigen profiel" on public.profielen for select to authenticated
  using (id = (select auth.uid()) or (select public.is_beheerder()));
create policy "beheerder wijzigt" on public.profielen for update to authenticated
  using ((select public.is_beheerder())) with check ((select public.is_beheerder()));
create policy "beheerder verwijdert" on public.profielen for delete to authenticated
  using ((select public.is_beheerder()));

-- Uitnodigingen, aanvragen, wijzigingen, ophaalrondes: alleen beheerders
create policy "beheerder" on public.uitnodigingen for all to authenticated
  using ((select public.is_beheerder())) with check ((select public.is_beheerder()));
create policy "beheerder" on public.toegangsaanvragen for all to authenticated
  using ((select public.is_beheerder())) with check ((select public.is_beheerder()));
create policy "beheerder leest" on public.wijzigingen for select to authenticated using ((select public.is_beheerder()));
create policy "beheerder leest" on public.ophaalrondes for select to authenticated using ((select public.is_beheerder()));

-- Agenda-sleutel: alleen je eigen
create policy "eigen sleutel" on public.agenda_sleutels for all to authenticated
  using (profiel_id = (select auth.uid()) and (select public.is_teamlid()))
  with check (profiel_id = (select auth.uid()) and (select public.is_teamlid()));

-- Toegang aanvragen zonder inlog, met limiet
create or replace function public.vraag_toegang(p_email text, p_naam text) returns text
language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(p_email)); n text := trim(p_naam);
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 200 then
    raise exception 'Ongeldig e-mailadres';
  end if;
  if char_length(n) < 2 or char_length(n) > 80 then
    raise exception 'Vul je naam in';
  end if;
  if (select count(*) from public.toegangsaanvragen where aangevraagd_op > now() - interval '1 hour') >= 10 then
    raise exception 'Te veel aanvragen, probeer het later opnieuw';
  end if;
  if exists (select 1 from public.toegangsaanvragen where email = e and status = 'open') then
    return 'al aangevraagd';
  end if;
  insert into public.toegangsaanvragen (email, naam) values (e, n);
  return 'aangevraagd';
end $$;
revoke all on function public.vraag_toegang(text, text) from public;
grant execute on function public.vraag_toegang(text, text) to anon, authenticated;

-- Statistieken per speler (security invoker: RLS van de onderliggende tabellen geldt)
create or replace function public.speler_statistieken(p_soorten text[] default array['competitie','beker','oefen','overig'])
returns table (speler_id uuid, naam text, gast boolean, wedstrijden bigint, goals bigint, assists bigint,
               nul bigint, geel bigint, rood bigint)
language sql stable security invoker set search_path = '' as $$
  with seizoen as (select id from public.seizoenen where actief limit 1),
  vanaf as (select (waarde #>> '{}')::date as d from public.instellingen where sleutel = 'stats_vanaf'),
  w as (
    select wd.* from public.wedstrijden wd, seizoen s
    where wd.seizoen = s.id and wd.status = 'gespeeld' and wd.soort = any(p_soorten)
      and wd.aftrap::date >= coalesce((select d from vanaf), '1900-01-01')
  )
  select s.id, s.naam, s.gast,
    (select count(*) from public.opstellingen o join w on w.id = o.wedstrijd_id where o.speler_id = s.id),
    (select count(*) from public.doelpunten d join w on w.id = d.wedstrijd_id where d.scorer_id = s.id),
    (select count(*) from public.doelpunten d join w on w.id = d.wedstrijd_id where d.assist_id = s.id),
    (select count(*) from public.opstellingen o join w on w.id = o.wedstrijd_id
       where o.speler_id = s.id and o.keeper
         and (case when w.ruinen_thuis then w.goals_uit else w.goals_thuis end) = 0),
    (select count(*) from public.kaarten k join w on w.id = k.wedstrijd_id where k.speler_id = s.id and k.kleur = 'geel'),
    (select count(*) from public.kaarten k join w on w.id = k.wedstrijd_id where k.speler_id = s.id and k.kleur in ('rood','geel-rood'))
  from public.spelers s
  where s.actief;
$$;

-- Opslag voor logo's: openbaar leesbaar, alleen de ophaaltaak (service role) schrijft
insert into storage.buckets (id, name, public) values ('logos', 'logos', true)
  on conflict (id) do nothing;
