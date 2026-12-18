-- VAPID-sleutels voor pushmeldingen. De functie 'meldingen' maakt ze zelf aan en bewaart de
-- geheime helft in de kluis; alleen de service-rol kan ze lezen. De publieke helft staat ook in instellingen.
create or replace function public.vapid_sleutels() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'publiek', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_publiek'),
    'geheim', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_geheim'))
$$;
create or replace function public.zet_vapid(p_publiek text, p_geheim text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from vault.secrets where name = 'vapid_geheim') then return; end if;
  perform vault.create_secret(p_publiek, 'vapid_publiek');
  perform vault.create_secret(p_geheim, 'vapid_geheim');
  insert into public.instellingen (sleutel, waarde) values ('vapid_publiek', to_jsonb(p_publiek))
  on conflict (sleutel) do update set waarde = excluded.waarde;
end $$;
revoke execute on function public.vapid_sleutels() from public, anon, authenticated;
revoke execute on function public.zet_vapid(text, text) from public, anon, authenticated;
grant execute on function public.vapid_sleutels() to service_role;
grant execute on function public.zet_vapid(text, text) to service_role;

-- Een melding hooguit één keer versturen
create or replace function public.eerste_keer(p_sleutel text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  delete from intern.verstuurd where op < now() - interval '120 days';
  insert into intern.verstuurd (sleutel) values (p_sleutel) on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;
revoke execute on function public.eerste_keer(text) from public, anon, authenticated;
grant execute on function public.eerste_keer(text) to service_role;
