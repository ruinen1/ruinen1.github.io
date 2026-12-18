-- Meerdere trainingen tegelijk aanpassen (dag, tijd, locatie) vanuit Beheer → Trainingen.
-- Eén seintje aan het team in plaats van een melding per training.

-- De trigger stuurt geen losse meldingen als de functie hieronder bezig is
create or replace function intern.training_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('ruinen1.stil', true), '') <> '1'
     and new."begin" > now() and (new.status is distinct from old.status or new."begin" is distinct from old."begin") then
    perform intern.meldingen_sein(jsonb_build_object('actie', 'training', 'id', new.id));
  end if;
  new.bijgewerkt_op := now();
  return new;
end $$;

-- p_weekdag: welke trainingen (1 = maandag ... 7 = zondag, null = alle)
-- p_nieuwe_weekdag, p_begintijd, p_eindtijd, p_locatie: null = ongewijzigd
-- Alleen trainingen die nog moeten komen. Met p_schema gaat het vaste schema voor die dag mee.
drop function if exists public.pas_trainingen_aan(date, date, int, int, time, time, text);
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
  if not (select intern.is_beheerder()) then raise exception 'Alleen voor beheerders'; end if;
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
  for t in
    select * from public.trainingen
    where begin > now()
      and (begin at time zone 'Europe/Amsterdam')::date between p_vanaf and p_tot
      and (p_weekdag is null or extract(isodow from begin at time zone 'Europe/Amsterdam') = p_weekdag)
    order by begin
  loop
    v_dag := (t."begin" at time zone 'Europe/Amsterdam')::date;
    v_nieuw := v_dag + coalesce(p_nieuwe_weekdag - p_weekdag, 0);
    v_begin := (v_nieuw + coalesce(p_begintijd, (t."begin" at time zone 'Europe/Amsterdam')::time)) at time zone 'Europe/Amsterdam';
    v_eind := (v_nieuw + coalesce(p_eindtijd, (t.eind at time zone 'Europe/Amsterdam')::time)) at time zone 'Europe/Amsterdam';
    if v_eind <= v_begin then raise exception 'De eindtijd moet na de begintijd liggen'; end if;
    begin
      update public.trainingen set begin = v_begin, eind = v_eind,
        locatie = case when p_locatie is null then locatie else nullif(trim(p_locatie), '') end
      where id = t.id;
    exception when unique_violation then
      raise exception 'Op % staat al een training op dat tijdstip', to_char(v_nieuw, 'DD-MM-YYYY');
    end;
    v_n := v_n + 1;
    v_eerste := least(coalesce(v_eerste, v_nieuw), v_nieuw);
  end loop;
  perform set_config('ruinen1.stil', '', true);

  -- Vast schema mee laten gaan
  if p_schema and p_weekdag is not null then
    update public.trainingsschema set
      weekdag = coalesce(p_nieuwe_weekdag, weekdag),
      begintijd = coalesce(p_begintijd, begintijd),
      eindtijd = coalesce(p_eindtijd, eindtijd),
      locatie = case when p_locatie is null then locatie else nullif(trim(p_locatie), '') end
    where weekdag = p_weekdag;
  end if;

  -- Eén seintje aan iedereen met trainingsmeldingen aan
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
revoke execute on function public.pas_trainingen_aan(date, date, int, int, time, time, text, boolean) from public, anon;
grant execute on function public.pas_trainingen_aan(date, date, int, int, time, time, text, boolean) to authenticated;
