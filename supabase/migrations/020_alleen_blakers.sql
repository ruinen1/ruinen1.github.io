-- Alleen de blakers-omgeving in gebruik (december 2026). De teamonderdelen zijn verborgen, niet verwijderd:
-- alle gegevens blijven staan. Terugdraaien: alleen_blakers op false en beide taken weer actief maken.
insert into public.instellingen (sleutel, waarde) values ('alleen_blakers', 'true'::jsonb)
on conflict (sleutel) do update set waarde = excluded.waarde;
select cron.alter_job(jobid, active := false) from cron.job where jobname in ('ruinen1-ophalen', 'ruinen1-trainingen');
