-- Eenvoudiger inloggen: eerst het e-mailadres, dan weet de app of je kunt inloggen of toegang moet aanvragen.
-- Geeft alleen terug of er een actief account is (en of er een wachtwoord is ingesteld), nooit namen of andere gegevens.
-- Begrensd per IP-adres zodat niemand een hele lijst adressen kan proberen.

create table if not exists intern.inlog_checks (ip text not null, op timestamptz not null default now());
create index if not exists inlog_checks_ip on intern.inlog_checks (ip, op);

create or replace function public.inlog_check(p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e text := lower(trim(p_email));
  v_ip text := coalesce(split_part(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', ',', 1), 'onbekend');
  v_ww boolean;
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 200 then raise exception 'Vul een geldig e-mailadres in'; end if;
  delete from intern.inlog_checks where op < now() - interval '1 day';
  if (select count(*) from intern.inlog_checks where ip = v_ip and op > now() - interval '15 minutes') >= 15 then
    raise exception 'Te vaak geprobeerd. Wacht een kwartier en probeer het opnieuw.';
  end if;
  insert into intern.inlog_checks (ip) values (v_ip);
  select coalesce((u.raw_user_meta_data ->> 'wachtwoord')::boolean, false) into v_ww
    from auth.users u join public.profielen p on p.id = u.id
    where lower(u.email) = e and p.status = 'actief' limit 1;
  if found then return jsonb_build_object('status', 'account', 'wachtwoord', v_ww); end if;
  if exists (select 1 from public.toegangsaanvragen where email = e and status = 'open') then
    return jsonb_build_object('status', 'aangevraagd');
  end if;
  return jsonb_build_object('status', 'onbekend');
end $$;
revoke all on function public.inlog_check(text) from public;
grant execute on function public.inlog_check(text) to anon, authenticated;
