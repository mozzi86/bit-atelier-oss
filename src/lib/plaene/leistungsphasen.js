// Plan organisation only. Neither contract scope nor fees change with visibility.
export const PHASEN = [
  ["Grundlagenermittlung", "Bestandspläne, Grundstück"],
  ["Vorplanung", "Varianten, Vorentwürfe"],
  ["Entwurfsplanung", "Grundrisse, Schnitte, Ansichten"],
  ["Genehmigungsplanung", "Bauantragspläne"],
  ["Ausführungsplanung", "Werkpläne, Details"],
  ["Vorbereitung der Vergabe", "Ausschreibungspläne"],
  ["Mitwirkung bei der Vergabe", "Vergabeunterlagen"],
  ["Objektüberwachung", "Baustellen- und Revisionspläne"],
  ["Objektbetreuung", "Bestandsdokumentation"],
].map(([name, beispiele], i) => ({ nr: i + 1, name, beispiele }));

/** @param {unknown} wert */
function nummer(wert) {
  return Number(String(wert ?? "").trim().match(/^(?:LPH?\s*)?0?([1-9])$/i)?.[1] ?? 0);
}

/** @param {{titel:string, art:string, lph?:unknown}} plan */
export function planPhase({ titel, art, lph }) {
  if (String(lph ?? "").trim()) return nummer(lph);
  const marken = [...titel.matchAll(/\bLPH?\s*0?([1-9])\b/gi)];
  if (marken.length) return marken.length === 1 ? Number(marken[0][1]) : 0;
  if (/bestandsdokumentation|objektbetreuung|gewährleistung/i.test(titel)) return 9;
  if (/revision|baustellen|objektüberwachung/i.test(titel)) return 8;
  if (/ausschreibung|vorbereitung der vergabe/i.test(titel)) return 6;
  if (/vergabe/i.test(titel)) return 7;
  if (/bauantrag|genehmigung|eingabeplan/i.test(titel)) return 4;
  if (/werkplan|werkplän|ausführungsplan|detail|schalplan|bewehrung/i.test(titel)) return 5;
  if (/vorentw|variante|vorplanung/i.test(titel)) return 2;
  if (/bestand|grundstück|vermessung/i.test(titel)) return 1;
  if (art === "Bauteilzeichnungen") return 5;
  if (/grundriss|schnitt|ansicht|entwurf|isometrie|exposé/i.test(titel + " " + art)) return 3;
  return 0;
}

/** @param {import("./planUebersicht.js").PlanGruppe[]} gruppen @param {any[]} plaene */
export function nachPhasen(gruppen, plaene) {
  const gespeichert = new Map(plaene.map(p => [p.id, p.lph]));
  const zeilen = gruppen.flatMap(g => g.zeilen);
  const listen = Array.from({ length: 10 }, () => /** @type {typeof zeilen} */ ([]));
  for (const z of zeilen) {
    const nr = planPhase({ ...z, lph: z.planId ? gespeichert.get(z.planId) : undefined });
    listen[nr].push(z);
  }
  return listen;
}
