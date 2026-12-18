-- Eigenaar: een beheerder die alleen door een andere eigenaar kan worden aangepast of ingetrokken.
-- (Toegepast op 16-12-2026 via Supabase; zie migratie eigenaar_rol.)
alter table public.profielen add column if not exists eigenaar boolean not null default false;
update public.profielen set eigenaar = true where email = '<e-mailadres van de eigenaar>';  -- adres staat niet in de openbare repository
-- intern.is_eigenaar() en trigger bewaak_eigenaar: zie de live database (pg_get_functiondef).
