-- Waterdicht: niets aan blakers kan ongemerkt gebeuren.
-- Elke wijziging die buiten de normale routes (indienen, bezwaar, verzoek) om gaat, krijgt het hele team te zien.

-- Melding aan het hele team (tekst wordt hier opgebouwd)
create or replace function intern.team_sein(p_titel text, p_tekst text) returns void
language sql security definer set search_path = '' as $$
  select intern.meldingen_sein(jsonb_build_object('actie', 'team', 'titel', left(p_titel, 80), 'tekst', left(p_tekst, 300)));
$$;
create or replace function intern.via_functie() returns boolean
language sql stable set search_path = '' as $$ select coalesce(current_setting('ruinen1.via_functie', true), '') = '1' $$;
create or replace function intern.speler_naam(p uuid) returns text
language sql stable security definer set search_path = '' as $$ select naam from public.spelers where id = p $$;

-- Logboek: naam van wie het deed, en zichtbaar voor het hele team (alleen blakerzaken)
alter table public.wijzigingen add column if not exists door_naam text;
create or replace function intern.log_wijziging() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.wijzigingen (tabel, actie, door, door_naam, oud, nieuw)
  values (tg_table_name, tg_op, (select auth.uid()), (select intern.mijn_naam()),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
drop policy if exists "team leest blakerzaken" on public.wijzigingen;
create policy "team leest blakerzaken" on public.wijzigingen for select to authenticated
  using ((select intern.is_teamlid()) and tabel in ('blakers', 'statuten', 'vrijstellingen', 'blaker_indieningen', 'blaker_bezwaren', 'verjaardag_verzoeken', 'seizoenen'));

-- 1. Blakers: nieuw altijd 'open'; vaste velden niet aanpassen; status wijzigen of weghalen = melding aan het team
create or replace function intern.blaker_bewaking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or (select intern.via_functie()) then
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'INSERT' then
    new.status := 'open';
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.speler_id, new.reden, new.prijs, new.datum, new.regel_id, new.aangemaakt_op, new.gegeven_door, new.gegeven_door_id, new.foto_pad)
       is distinct from (old.speler_id, old.reden, old.prijs, old.datum, old.regel_id, old.aangemaakt_op, old.gegeven_door, old.gegeven_door_id, old.foto_pad) then
    raise exception 'Een gegeven blaker kan niet worden aangepast. Laat hem vervallen en geef zo nodig een nieuwe.';
  end if;
  return new;
end $$;
drop trigger if exists blaker_bewaking on public.blakers;
create trigger blaker_bewaking before insert or update or delete on public.blakers for each row execute function intern.blaker_bewaking();

create or replace function intern.blaker_wijziging_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or (select intern.via_functie()) then return null; end if;
  if tg_op = 'DELETE' then
    perform intern.team_sein('🗑️ Blaker weggehaald', (select intern.speler_naam(old.speler_id)) || ': ' || old.reden || ' (weggehaald door ' || coalesce((select intern.mijn_naam()), '?') || ')');
  elsif new.status is distinct from old.status then
    perform intern.team_sein('✏️ Blaker ' || new.status, (select intern.speler_naam(new.speler_id)) || ': ' || new.reden || ' — van ' || old.status || ' naar ' || new.status || ' gezet door ' || coalesce((select intern.mijn_naam()), '?'));
  end if;
  return null;
end $$;
drop trigger if exists blaker_wijziging_sein on public.blakers;
create trigger blaker_wijziging_sein after update or delete on public.blakers for each row execute function intern.blaker_wijziging_sein();

-- 2. Regels niet weghalen (alleen schrappen = archiveren, dat blijft zichtbaar)
drop policy if exists "commissie schrijft" on public.statuten;
drop policy if exists "commissie voegt toe" on public.statuten;
drop policy if exists "commissie wijzigt" on public.statuten;
create policy "commissie voegt toe" on public.statuten for insert to authenticated with check ((select intern.is_blakercommissie()));
create policy "commissie wijzigt" on public.statuten for update to authenticated
  using ((select intern.is_blakercommissie())) with check ((select intern.is_blakercommissie()));

-- 3. Vrijstellingen: nooit voor jezelf (behalve als enige commissieleider) en altijd een melding
create or replace function intern.vrijstelling_bewaking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.vrijstellingen; v_regel text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if (select auth.uid()) is null then return r; end if;
  if tg_op <> 'DELETE' and r.speler_id = (select intern.mijn_speler_id()) and (select intern.aantal_commissieleiders()) > 1 then
    raise exception 'Je kunt jezelf geen vrijstelling geven';
  end if;
  select tekst into v_regel from public.statuten where id = r.regel_id;
  perform intern.team_sein(case when tg_op = 'DELETE' then '📋 Vrijstelling ingetrokken' else '📋 Vrijstelling gegeven' end,
    (select intern.speler_naam(r.speler_id)) || ' voor "' || coalesce(v_regel, 'regel') || '" (door ' || coalesce((select intern.mijn_naam()), '?') || ')');
  return r;
end $$;
drop trigger if exists vrijstelling_bewaking on public.vrijstellingen;
create trigger vrijstelling_bewaking before insert or update or delete on public.vrijstellingen for each row execute function intern.vrijstelling_bewaking();

-- 4. Bewijsfoto's: alleen je eigen foto's weghalen (de commissieleider kan geen bewijs wissen)
drop policy if exists "bewijs weghalen" on storage.objects;
create policy "bewijs weghalen" on storage.objects for delete to authenticated
  using (bucket_id = 'bewijzen' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 5. Commissieleider aangewezen/afgezet of account aan een andere speler gekoppeld: melding aan het team
create or replace function intern.profiel_sein() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_wie text := coalesce((select s.naam from public.spelers s where s.id = new.speler_id), split_part(new.email, '@', 1));
begin
  if (select auth.uid()) is null then return null; end if;
  if new.blakercommissie is distinct from old.blakercommissie then
    perform intern.team_sein(case when new.blakercommissie then '⚖️ Nieuwe commissieleider' else '⚖️ Geen commissieleider meer' end,
      v_wie || case when new.blakercommissie then ' is nu commissieleider' else ' is geen commissieleider meer' end || ' (door ' || coalesce((select intern.mijn_naam()), '?') || ')');
  end if;
  if new.speler_id is distinct from old.speler_id and new.speler_id is not null then
    perform intern.team_sein('🔗 Account gekoppeld', 'Een account is nu gekoppeld aan ' || coalesce((select intern.speler_naam(new.speler_id)), '?') || ' (door ' || coalesce((select intern.mijn_naam()), '?') || ')');
  end if;
  return null;
end $$;
drop trigger if exists profiel_sein on public.profielen;
create trigger profiel_sein after update on public.profielen for each row execute function intern.profiel_sein();

-- 6. Spelers: niet weghalen als er blakers zijn; actief/gast aanpassen = melding (telt mee voor de verjaardagsblaker)
create or replace function intern.speler_bewaking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.blakers where speler_id = old.id) then
      raise exception 'Deze speler heeft blakers en kan niet worden weggehaald. Zet hem op niet actief.';
    end if;
    return old;
  end if;
  if (select auth.uid()) is not null and (new.actief is distinct from old.actief or new.gast is distinct from old.gast) then
    perform intern.team_sein('👤 Speler aangepast', new.naam || ': ' || case when not new.actief then 'niet actief' when new.gast then 'gast' else 'actief' end || ' (door ' || coalesce((select intern.mijn_naam()), '?') || ')');
  end if;
  return new;
end $$;
drop trigger if exists speler_bewaking on public.spelers;
create trigger speler_bewaking before update or delete on public.spelers for each row execute function intern.speler_bewaking();

-- 7. Seizoenen alleen via 'Seizoen afsluiten' (begin- en einddatum bepalen het klassement)
create or replace function intern.seizoen_bewaking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not (select intern.via_functie()) then
    raise exception 'Seizoenen wijzigen kan alleen via "Seizoen afsluiten"';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists seizoen_bewaking on public.seizoenen;
create trigger seizoen_bewaking before insert or update or delete on public.seizoenen for each row execute function intern.seizoen_bewaking();
drop trigger if exists log_seizoenen on public.seizoenen;
create trigger log_seizoenen after insert or update or delete on public.seizoenen for each row execute function intern.log_wijziging();

create or replace function public.sluit_blakerseizoen(p_nieuw text, p_start date, p_eind date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_oud public.seizoenen; v_klas jsonb; v_ingelost numeric;
begin
  if not (select intern.is_blakercommissie()) then raise exception 'Alleen voor de commissieleider'; end if;
  if p_nieuw !~ '^\d{4}-\d{4}$' then raise exception 'Gebruik de vorm 2027-2028'; end if;
  if p_eind <= p_start then raise exception 'De einddatum moet na de begindatum liggen'; end if;
  select * into v_oud from public.seizoenen where actief limit 1;
  if v_oud.id is null then raise exception 'Er is geen actief seizoen'; end if;
  if v_oud.id = p_nieuw or exists (select 1 from public.seizoenen where id = p_nieuw) then raise exception 'Dat seizoen bestaat al'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('speler_id', k.speler_id, 'naam', k.naam, 'aantal', k.aantal) order by k.aantal desc, k.naam), '[]'::jsonb)
    into v_klas
    from (select b.speler_id, s.naam, sum(b.prijs) aantal from public.blakers b join public.spelers s on s.id = b.speler_id
          where b.status <> 'vervallen' and b.datum >= v_oud.start and b.datum <= greatest(v_oud.eind, current_date) group by 1, 2) k;
  select coalesce(sum(prijs), 0) into v_ingelost from public.blakers where status = 'ingelost' and datum >= v_oud.start;
  insert into public.blaker_seizoenen (seizoen, afgesloten_door, klassement, ingelost) values (v_oud.id, (select intern.mijn_naam()), v_klas, v_ingelost);
  perform set_config('ruinen1.via_functie', '1', true);
  update public.seizoenen set actief = false where id = v_oud.id;
  insert into public.seizoenen (id, start, eind, actief) values (p_nieuw, p_start, p_eind, true);
  perform set_config('ruinen1.via_functie', '', true);
  perform intern.meldingen_sein(jsonb_build_object('actie', 'seizoen', 'id', v_oud.id));
  return jsonb_build_object('klassement', v_klas, 'ingelost', v_ingelost);
end $$;

-- 8. Afgesloten seizoenen en ingediende/beoordeelde zaken kunnen niet worden aangepast (er zijn geen schrijfrechten);
--    beoordelen, bezwaar en verjaardag lopen alleen via de functies hierboven.

-- 9. Functies van de oude teamsite dichtzetten (o.a. kratje_afhandelen kon blakers geven buiten de commissieleider om)
revoke execute on function public.kratje_afhandelen(uuid, text) from authenticated, public;
revoke execute on function public.bewaar_wedstrijd(uuid, jsonb) from authenticated, public;
revoke execute on function public.maak_trainingen(date) from authenticated, public;
revoke execute on function public.nieuw_seizoen(text, date, date, uuid[]) from authenticated, public;
revoke execute on function public.pas_trainingen_aan(date, date, integer, integer, time, time, text, boolean) from authenticated, public;
revoke execute on function public.wijzig_rooster(text, text, uuid, integer, time, time, text, date, date, text, boolean) from authenticated, public;
revoke execute on function public.stem_motm(uuid, uuid) from authenticated, public;
revoke execute on function public.beheer_taken() from authenticated, public;
revoke execute on function public.systeemstatus() from authenticated, public;
revoke execute on function public.mijn_seizoen() from authenticated, public;
revoke execute on function public.motm_uitslag() from authenticated, public;
revoke execute on function public.rol_tellingen() from authenticated, public;
revoke execute on function public.speler_statistieken(text[]) from authenticated, public;
