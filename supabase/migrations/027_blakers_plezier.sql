-- Inloskoning, badges, Wrapped, fotomuur en regel van de week/maand.

-- 1. Wanneer is een blaker ingelost? (voor de inloskoning, 'snelle betaler' en Wrapped)
--    Wordt altijd door de database gezet; niemand kan het zelf invullen of aanpassen.
alter table public.blakers add column if not exists ingelost_op timestamptz;

create or replace function intern.blaker_ingelost_op() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.ingelost_op := case when new.status = 'ingelost' then now() end;
  elsif new.status is distinct from old.status then
    new.ingelost_op := case when new.status = 'ingelost' then now() end;
  else
    new.ingelost_op := old.ingelost_op;
  end if;
  return new;
end $$;
drop trigger if exists blaker_ingelost_op on public.blakers;
create trigger blaker_ingelost_op before insert or update on public.blakers for each row execute function intern.blaker_ingelost_op();

-- Bestaande ingeloste blakers: tijdstip van de goedgekeurde foto, anders onbekend (de app valt dan terug op de datum)
update public.blakers b set ingelost_op = i.op
  from (select blaker_id, max(beoordeeld_op) op from public.blaker_indieningen where status = 'goedgekeurd' group by 1) i
  where b.id = i.blaker_id and b.status = 'ingelost' and b.ingelost_op is null;

-- 2. Fotomuur: kleine versie (ca. 20 kB) van een goedgekeurde inlosfoto, gemaakt door de server.
--    De grote foto wordt na 60 dagen opgeruimd, de kleine blijft voor de muur.
alter table public.blaker_indieningen add column if not exists duim_pad text
  check (duim_pad is null or duim_pad ~ '^muur/[0-9a-f-]{36}\.jpg$');

create or replace function intern.indiening_geen_duim() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then new.duim_pad := null; else new.duim_pad := old.duim_pad; end if;
  end if;
  return new;
end $$;
drop trigger if exists indiening_geen_duim on public.blaker_indieningen;
create trigger indiening_geen_duim before insert or update on public.blaker_indieningen for each row execute function intern.indiening_geen_duim();

-- 3. Regel van de week/maand: instelbaar door beheerders ('uit', 'week' of 'maand')
insert into public.instellingen (sleutel, waarde) values ('regel_van', '"maand"'::jsonb) on conflict (sleutel) do nothing;
