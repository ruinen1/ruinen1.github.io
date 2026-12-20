-- Gebruikersstatistieken, alleen zichtbaar voor de eigenaar.
-- De app meldt bij openen kort "ik ben er" (alleen tijdstip en dag, niets anders). Teamleden kunnen dit niet van elkaar zien.

create table if not exists intern.laatst_gezien (profiel_id uuid primary key references public.profielen (id) on delete cascade, op timestamptz not null);
create table if not exists intern.activiteit (profiel_id uuid not null references public.profielen (id) on delete cascade, dag date not null, primary key (profiel_id, dag));

create or replace function public.ik_ben_er() returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid := (select auth.uid());
begin
  if v is null or not intern.is_teamlid() then return; end if;
  insert into intern.laatst_gezien (profiel_id, op) values (v, now())
    on conflict (profiel_id) do update set op = excluded.op where intern.laatst_gezien.op < now() - interval '2 minutes';
  insert into intern.activiteit (profiel_id, dag) values (v, (now() at time zone 'Europe/Amsterdam')::date) on conflict do nothing;
  delete from intern.activiteit where dag < (now() at time zone 'Europe/Amsterdam')::date - 400;
end $$;
revoke all on function public.ik_ben_er() from public, anon;
grant execute on function public.ik_ben_er() to authenticated;

create or replace function public.gebruikers_statistiek() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not intern.is_eigenaar() then raise exception 'Alleen voor de eigenaar'; end if;
  return jsonb_build_object(
    'gebruikers', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select p.id, p.naam, p.email, p.rol, p.status, p.eigenaar, p.blakercommissie, p.speler_id is not null as gekoppeld,
        u.created_at as aangemaakt, u.last_sign_in_at as laatste_inlog,
        greatest(g.op, (select max(greatest(s.refreshed_at at time zone 'UTC', s.created_at)) from auth.sessions s where s.user_id = u.id)) as laatst_actief,
        (select s.user_agent from auth.sessions s where s.user_id = u.id order by coalesce(s.refreshed_at at time zone 'UTC', s.created_at) desc limit 1) as apparaat,
        (select count(*) from auth.sessions s where s.user_id = u.id and coalesce(s.not_after, 'infinity') > now()) as sessies,
        (select c.authentication_method from auth.mfa_amr_claims c join auth.sessions s on s.id = c.session_id where s.user_id = u.id order by c.created_at desc limit 1) as methode,
        coalesce((u.raw_user_meta_data ->> 'wachtwoord')::boolean, false) as wachtwoord,
        (select count(*) from public.push_abonnementen a where a.profiel_id = p.id) as push,
        (select count(*) from intern.activiteit a where a.profiel_id = p.id and a.dag > (now() at time zone 'Europe/Amsterdam')::date - 30) as dagen30,
        (select count(*) from public.blaker_indieningen i where i.door = p.id) as indieningen,
        (select count(*) from public.blakers b where b.gegeven_door_id = p.id) as gegeven,
        (select count(*) from public.blaker_proosten r where r.profiel_id = p.id) as proosten
      from public.profielen p join auth.users u on u.id = p.id left join intern.laatst_gezien g on g.profiel_id = p.id) x), '[]'::jsonb),
    'per_dag', coalesce((select jsonb_agg(jsonb_build_object('dag', d::date, 'n', (select count(*) from intern.activiteit a where a.dag = d::date)) order by d)
      from generate_series((now() at time zone 'Europe/Amsterdam')::date - 29, (now() at time zone 'Europe/Amsterdam')::date, interval '1 day') d), '[]'::jsonb),
    'aanvragen_open', (select count(*) from public.toegangsaanvragen where status = 'open'),
    'verbruik', jsonb_build_object(
      'db_bytes', pg_database_size(current_database()),
      'opslag', coalesce((select jsonb_agg(jsonb_build_object('bucket', bucket_id, 'bytes', b, 'n', n) order by b desc)
        from (select bucket_id, sum(coalesce((metadata ->> 'size')::bigint, 0)) b, count(*) n from storage.objects group by 1) o), '[]'::jsonb),
      'rijen', jsonb_build_object('blakers', (select count(*) from public.blakers), 'indieningen', (select count(*) from public.blaker_indieningen),
        'berichten', (select count(*) from public.berichten), 'pushapparaten', (select count(*) from public.push_abonnementen)),
      'functies_6u', (select count(*) from net._http_response where created > now() - interval '6 hours'),
      'cron_24u', (select count(*) from cron.job_run_details where start_time > now() - interval '1 day'),
      'cron_fouten_24u', (select count(*) from cron.job_run_details where start_time > now() - interval '1 day' and status = 'failed')));
end $$;
revoke all on function public.gebruikers_statistiek() from public, anon;
grant execute on function public.gebruikers_statistiek() to authenticated;
