-- Melding (push, berichtenlijst en e-mail) als iemand met een wachtwoord inlogt.
-- Elke minuut kijkt de database of er nieuwe wachtwoord-inlogs zijn; alleen dan wordt de meldingenfunctie aangeroepen.

create table if not exists intern.inlog_teller (id int primary key default 1 check (id = 1), tot timestamptz not null);
insert into intern.inlog_teller (id, tot) values (1, now()) on conflict (id) do nothing;

create or replace function intern.wachtwoord_inlog_scan() returns int
language plpgsql security definer set search_path = '' as $$
declare v_tot timestamptz; v_nieuw timestamptz; r record; n int := 0;
begin
  select tot into v_tot from intern.inlog_teller where id = 1 for update skip locked;
  if v_tot is null then return 0; end if;
  v_nieuw := v_tot;
  for r in
    select c.created_at, s.user_id, host(s.ip) ip, s.user_agent
      from auth.mfa_amr_claims c join auth.sessions s on s.id = c.session_id
     where c.authentication_method = 'password' and c.created_at > v_tot
     order by c.created_at limit 20
  loop
    perform intern.meldingen_sein(jsonb_build_object('actie', 'inlog', 'gebruiker', r.user_id, 'op', r.created_at,
      'apparaat', left(coalesce(r.user_agent, ''), 300), 'ip', r.ip));
    v_nieuw := greatest(v_nieuw, r.created_at); n := n + 1;
  end loop;
  if v_nieuw > v_tot then update intern.inlog_teller set tot = v_nieuw where id = 1; end if;
  return n;
end $$;
revoke all on function intern.wachtwoord_inlog_scan() from public, anon, authenticated;

select cron.unschedule('ruinen1-inlogcheck') where exists (select 1 from cron.job where jobname = 'ruinen1-inlogcheck');
select cron.schedule('ruinen1-inlogcheck', '* * * * *', 'select intern.wachtwoord_inlog_scan()');
