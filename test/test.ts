import { leesTeampagina, leesWedstrijdpagina, controleerStand, weergavenaam, Melding } from '../supabase/functions/ophalen/parser.ts';
const m: Melding[] = [];
const t = leesTeampagina(Deno.readTextFileSync('fixture_team.html'), 2026, m);
console.log(JSON.stringify({ wedstrijden: t.wedstrijden, codes: t.codes, tegen: [...t.tegenstanders], stand: t.stand.length }, null, 1));
const ok = controleerStand(t.stand as any, m);
console.log('stand goedgekeurd', ok.length, 'meldingen', JSON.stringify(m));
const w = leesWedstrijdpagina(Deno.readTextFileSync('fixture_wedstrijd.html'));
console.log(JSON.stringify(w));
console.log(weergavenaam('Jansen, Piet van'), '|', weergavenaam('Visser, Henk'), '|', weergavenaam('Berg, Klaas van den'));
