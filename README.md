# Ruinen 1 teamsite

Teamsite van VV Ruinen 1 op **https://ruinen1.github.io**.

- `site/` — de site zelf (gewone HTML, CSS en JavaScript, geen build-stap). Elke wijziging op `main` wordt automatisch gepubliceerd.
- `supabase/` — database-opzet en de Edge Functions (`ophalen`, `beheer`, `agenda`). Draait in het Supabase-project *ruinen1-teamsite* (Frankfurt).
- `test/` — tests voor het uitlezen van vvruinen.nl en voor de site.
- `.github/workflows/` — publiceren en de dagelijkse waakhond.

## Hoe het werkt
- Programma, uitslagen, stand en spelerslijst komen automatisch van de Ruinen 1-pagina op vvruinen.nl (Supabase Cron, elk uur op wedstrijddagen, anders 3× per dag).
- Beheerders vullen opstelling, doelpunten, assists, kaarten en vlaggers in via **Beheer**.
- Zonder inloggen zie je alleen clubgegevens; spelersgegevens alleen na inloggen.

## Beveiliging
- In deze repository staan geen wachtwoorden, geheime sleutels of spelersnamen.
- De sleutel in `site/js/config.js` is de *publishable key*: die is bedoeld om openbaar te zijn. De rechten zitten in de database (Row Level Security).

## Bij een storing
1. Kijk of vvruinen.nl zelf werkt.
2. In Supabase, tabel `ophaalrondes`, staat per ronde wat er misging.
3. De site toont intussen de laatst bekende gegevens.
