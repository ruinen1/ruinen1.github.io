-- Nieuwe toegangsaanvraag: pushmelding naar de beheerders (alleen de naam, geen e-mailadres)
create or replace function intern.aanvraag_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status is distinct from 'open' or old.aangevraagd_op is distinct from new.aangevraagd_op) then
    perform intern.meldingen_sein(jsonb_build_object('actie', 'aanvraag', 'id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists aanvraag_sein on public.toegangsaanvragen;
create trigger aanvraag_sein after insert or update on public.toegangsaanvragen for each row execute function intern.aanvraag_sein();
