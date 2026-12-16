import { parseHTML } from 'npm:linkedom@0.18.12';
// deno-lint-ignore no-explicit-any
export type Element = any;
// deno-lint-ignore no-explicit-any
const parse = (html: string): any => (parseHTML(html) as any).document;
export const ONS = 'Ruinen 1';
const MAANDEN: Record<string, number> = { jan: 1, feb: 2, mrt: 3, maa: 3, apr: 4, mei: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dec: 12 };
export type Melding = { onderdeel: string; tekst: string };
const tekst = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

// Een cel zoeken op Sportlink-veldnaam (class), dan op kolomkop, dan op positie.
export function cel(rij: Element, kop: string[], veld: string, positie?: number): string {
  const cellen = [...rij.querySelectorAll('td')] as Element[];
  const opKlasse = cellen.find((c) => (c.getAttribute('class') ?? '').split(/\s+/).includes(veld));
  if (opKlasse) return tekst(opKlasse);
  const i = kop.findIndex((k) => k.toLowerCase() === veld.toLowerCase());
  if (i >= 0 && cellen[i]) return tekst(cellen[i]);
  return positie !== undefined && cellen[positie] ? tekst(cellen[positie]) : '';
}

export function datum(dag: string, seizoenStart: number): string | null {
  const m = dag.toLowerCase().match(/(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s*(\d{4})?/);
  if (!m || !MAANDEN[m[2]]) return null;
  const maand = MAANDEN[m[2]];
  const jaar = m[3] ? Number(m[3]) : maand >= 7 ? seizoenStart : seizoenStart + 1;
  return `${jaar}-${String(maand).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export function teams(s: string): [string, string] | null {
  const delen = s.split(/\s+-\s+/);
  if (delen.length !== 2 || !delen.includes(ONS)) return null;
  return [delen[0].trim(), delen[1].trim()];
}

export function pouleNaam(ruw: string): string {
  const groep = ruw.match(/beker.*?groep\s+(\d+)/i);
  return groep ? `Beker poulefase groep ${groep[1]}` : ruw.trim();
}

export function leesTeampagina(html: string, seizoenStart: number, meldingen: Melding[]) {
  const doc = parse(html);
  const stand: Record<string, unknown>[] = [];
  const wedstrijden = new Map<string, Record<string, unknown>>();
  const tegenstanders = new Map<string, string | null>();
  const codes: string[] = [];

  // Poulenamen staan in de koppen van de widget, in dezelfde volgorde als de tabellen
  const widgetsMetStand = new Map<Element, string[]>();

  for (const tabel of [...doc.querySelectorAll('table')] as Element[]) {
    const kop = ([...tabel.querySelectorAll('th')] as Element[]).map(tekst);
    const rijen = ([...tabel.querySelectorAll('tr')] as Element[]).filter((r) => r.querySelector('td'));
    const klassen = ([...tabel.querySelectorAll('td')] as Element[]).map((c) => c.getAttribute('class') ?? '').join(' ');

    if (/\bpoulestand\b/.test(klassen) || kop.includes('PT')) {
      const widget = (tabel.closest('.nxs-widget') ?? tabel.parentElement) as Element;
      if (!widgetsMetStand.has(widget)) {
        widgetsMetStand.set(widget, [...tekst(widget).matchAll(/Poulestanden\s+Ruinen 1\s*\(\s*([^)]+?)\s*\)/g)].map((m) => m[1]));
      }
      const namen = widgetsMetStand.get(widget)!;
      const poule = pouleNaam(namen.shift() ?? `poule ${stand.length}`);
      for (const r of rijen) {
        const team = cel(r, kop, 'Team', 2);
        const getal = (v: string, p: number) => Number(cel(r, kop, v, p));
        stand.push({ poule, positie: getal('Positie', 0), team, gs: getal('GS', 3), gw: getal('GW', 4), gl: getal('GL', 5),
          vl: getal('VL', 6), dv: getal('V', 7), dt: getal('T', 8), pt: getal('PT', 10) });
        const logo = r.querySelector('img')?.getAttribute('src') ?? '';
        const clubcode = logo.match(/clubcode=([A-Z0-9]+)/)?.[1] ?? null;
        if (team !== ONS) tegenstanders.set(team, clubcode);
      }
    } else if (/\bprogramma\b/.test(klassen)) {
      for (const r of rijen) {
        const t = teams(cel(r, kop, 'Wedstrijd', 3));
        const d = datum(cel(r, kop, 'Datum', 0), seizoenStart);
        const tijd = cel(r, kop, 'Aanvangstijd', 1).match(/\d{1,2}:\d{2}/)?.[0] ?? null;
        if (!t || !d) continue;
        wedstrijden.set(`${d}|${t[0]}|${t[1]}`, { datum: d, tijd, thuisteam: t[0], uitteam: t[1], status: 'gepland' });
      }
    } else if (kop.some((k) => /uitslag/i.test(k))) {
      for (const r of rijen) {
        const code = r.querySelector('a[href*="wedstrijdcode="]')?.getAttribute('href')?.match(/wedstrijdcode=(\d+)/)?.[1];
        const t = teams(cel(r, kop, 'Wedstrijd', 2));
        const d = datum(cel(r, kop, 'Datum', 0), seizoenStart);
        const u = cel(r, kop, 'Uitslag', 4).match(/(\d+)\s*-\s*(\d+)/);
        if (!t || !d || !u) continue;
        if (code) codes.push(code);
        wedstrijden.set(`${d}|${t[0]}|${t[1]}`, { wedstrijdcode: code ?? null, datum: d, tijd: null, thuisteam: t[0], uitteam: t[1],
          goals_thuis: Number(u[1]), goals_uit: Number(u[2]), status: 'gespeeld' });
      }
    }
  }

  // Afgelastingen: elke rij met een Ruinen 1-wedstrijd in het afgelastingenblok
  const blok = ([...doc.querySelectorAll('.nxs-widget, div')] as Element[]).find((el) => /^\s*Afgelastingen/.test(tekst(el)) && el.querySelector('table'));
  if (blok) {
    for (const r of [...blok.querySelectorAll('tr')] as Element[]) {
      const regel = tekst(r);
      const t = regel.match(/([^|]+?\s-\s[^|]+?)(?:\s{2,}|$)/);
      const d = datum(regel, seizoenStart);
      const tt = t ? teams(t[1]) : null;
      if (tt && d) {
        const sleutel = `${d}|${tt[0]}|${tt[1]}`;
        wedstrijden.set(sleutel, { ...(wedstrijden.get(sleutel) ?? { datum: d, tijd: null, thuisteam: tt[0], uitteam: tt[1] }), status: 'afgelast' });
      }
    }
  }

  return { stand, wedstrijden: [...wedstrijden.values()], tegenstanders, codes };
}

export function leesWedstrijdpagina(html: string) {
  const doc = parse(html);
  const veld = new Map<string, string>();
  for (const r of [...doc.querySelectorAll('tr')] as Element[]) {
    const c = [...r.querySelectorAll('td')] as Element[];
    if (c.length === 2) veld.set(tekst(c[0]), tekst(c[1]));
  }
  const datumMetJaar = ([...doc.querySelectorAll('td')] as Element[]).map(tekst).find((t) => /^\d{1,2}\s+[a-z]{3}\.?\s+20\d{2}$/i.test(t)) ?? null;
  // Spelers: tabellen met kolommen Naam / Rol / Functie, in de volgorde uitteam, thuisteam
  const lijsten: { titel: string; spelers: { sportlink_naam: string; functie: string }[] }[] = [];
  for (const tabel of [...doc.querySelectorAll('table')] as Element[]) {
    const kop = ([...tabel.querySelectorAll('th')] as Element[]).map(tekst);
    if (!(kop.includes('Naam') && kop.includes('Rol'))) continue;
    const widget = (tabel.closest('.nxs-widget') ?? tabel.parentElement) as Element;
    const titel = tekst(widget).match(/Wedstrijd (uitteam|thuisteam)/i)?.[1]?.toLowerCase() ?? '';
    const spelers = ([...tabel.querySelectorAll('tr')] as Element[])
      .filter((r) => r.querySelector('td'))
      .map((r) => ({ naam: cel(r, kop, 'Naam', 0), rol: cel(r, kop, 'Rol', 1), functie: cel(r, kop, 'Functie', 2) }))
      .filter((s) => s.rol === 'Teamspeler' && s.naam.includes(','))
      .map((s) => ({ sportlink_naam: s.naam, functie: s.functie }));
    lijsten.push({ titel, spelers });
  }
  return {
    thuisteam: veld.get('Thuisteam') ?? null,
    sportpark: veld.get('Accommodatienaam') ?? null,
    adres: veld.get('Adres') ?? null,
    plaats: veld.get('Plaats') ?? null,
    datumMetJaar,
    lijsten,
  };
}

// "Jansen, Jan" -> "Jan Jansen"; "Berg, Piet van den" -> "Piet van den Berg"
export function weergavenaam(s: string) {
  const [achter, voor] = s.split(',').map((x) => x.trim());
  if (!voor) return s;
  const delen = voor.split(' ');
  const voornaam = delen.shift();
  return [voornaam, ...delen, achter].join(' ');
}

export function controleerStand(stand: Record<string, number | string>[], meldingen: Melding[]) {
  const perPoule = new Map<string, Record<string, number | string>[]>();
  for (const r of stand) perPoule.set(String(r.poule), [...(perPoule.get(String(r.poule)) ?? []), r]);
  const goed: Record<string, unknown>[] = [];
  for (const [poule, rijen] of perPoule) {
    const fouten: string[] = [];
    if (rijen.length < 4) fouten.push(`maar ${rijen.length} teams`);
    if (!rijen.some((r) => r.team === ONS)) fouten.push('Ruinen 1 ontbreekt');
    if (new Set(rijen.map((r) => r.positie)).size !== rijen.length) fouten.push('dubbele posities');
    for (const r of rijen) {
      const [gs, gw, gl, vl, pt] = [r.gs, r.gw, r.gl, r.vl, r.pt].map(Number);
      if ([gs, gw, gl, vl, pt].some((x) => !Number.isFinite(x))) fouten.push(`${r.team}: geen getallen`);
      else if (gs !== gw + gl + vl || pt > 3 * gw + gl || pt < 3 * gw + gl - 9) fouten.push(`${r.team}: telling klopt niet`);
    }
    if (fouten.length) meldingen.push({ onderdeel: `stand ${poule}`, tekst: `afgekeurd: ${fouten.slice(0, 3).join('; ')}` });
    else goed.push(...rijen);
  }
  return goed;
}

