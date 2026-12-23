-- Ook toegangsaanvragen (beheerders) en inlogmeldingen (iedereen, over jezelf) zijn nu per apparaat aan/uit te zetten.
alter table public.push_abonnementen alter column soorten set default
  array['blaker_nieuw', 'inlossen', 'bezwaar', 'wijziging', 'verjaardag', 'koning', 'regels', 'overzicht', 'herinnering', 'beveiliging', 'toegang'];
update public.push_abonnementen set soorten = soorten || array['beveiliging', 'toegang']
 where not ('beveiliging' = any (soorten));
