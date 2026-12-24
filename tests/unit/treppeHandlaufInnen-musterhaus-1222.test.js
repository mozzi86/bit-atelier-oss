// Musterhaus 22.12.2026: on the inner side of a two-flight stair (handlauf_wand "beide") the wall-handrail brackets pointed into the flight —
// they turned away from the centre of all edge points, which lies in the eye. Now they point away from the other edge of the flight:
// outer side to the outer wall, inner side to the middle wall at the eye. Placeholder stair, shaped like the Musterhaus one.
import { it } from "node:test";
import assert from "node:assert/strict";
import { treppeUBerechnen, TREPPE_U } from "@core/lib/bauteil/treppeU.js";
import { wandHandlaufLinien } from "@core/lib/bauteil/treppeGelaender.js";

const T = { _idx: 1, level: 0, art: TREPPE_U, start: { x: -0.75, z: -1.8 }, richtung_grad: 270, breite_m: 1, steigungen: 16, steigungen_lauf1: 8, auftritt_m: 0.267, auge_m: 0.3, podest_tiefe_m: 1.03, wende: "rechts", handlauf_wand: "beide" };

it("inner side: brackets of both flights point to the eye (middle wall), outer side to the outer wall", () => {
  const erg = treppeUBerechnen(T, 2.9);
  const [links, rechts] = wandHandlaufLinien(T, erg);
  assert.equal(links.seite, "links");
  // outer side of flight 1 (x = -1.20): west
  const aussen = links.halter.find((h) => Math.abs(h.x + 1.2) < 1e-6 && h.z > -3.6);
  assert.deepEqual([aussen?.nx, aussen?.nz], [-1, 0]);
  // inner side: the eye lies between the flights (x about -0.25 … 0.05); flight 1 inner edge west of it, flight 2 east of it
  const eyeMitte = (Math.min(...rechts.punkte.map((p) => p.x)) + Math.max(...rechts.punkte.map((p) => p.x))) / 2;
  const lauf1 = rechts.halter.filter((h) => h.x < eyeMitte - 0.05 && Math.abs(h.nz) < 1e-6);
  const lauf2 = rechts.halter.filter((h) => h.x > eyeMitte + 0.05 && Math.abs(h.nz) < 1e-6);
  assert.ok(lauf1.length >= 2 && lauf2.length >= 2, `brackets on both inner edges (${lauf1.length} / ${lauf2.length})`);
  assert.ok(lauf1.every((h) => h.nx === 1), "flight 1 inner brackets point east, to the eye");
  assert.ok(lauf2.every((h) => h.nx === -1), "flight 2 inner brackets point west, to the eye");
});

it("the bracket across the eye points to the eye for every landing depth, turn and direction (finding BIB-7)", () => {
  for (const wende of ["links", "rechts"]) for (const podest_tiefe_m of [1.0, 1.1, 1.2, 1.3, 1.5]) for (const richtung_grad of [0, 90, 200, 270]) {
    const t = { ...T, wende, podest_tiefe_m, richtung_grad }, erg = treppeUBerechnen(t, 2.9);
    const innen = wandHandlaufLinien(t, erg).find((w) => w.seite === wende);
    assert.ok(innen);
    // flight direction: from the landing back to the flights is the way the bracket across the eye must point
    const [a, b] = innen.punkte, l = Math.hypot(b.x - a.x, b.z - a.z), auf = { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
    const quer = innen.halter.filter((h) => Math.abs(h.nx * auf.x + h.nz * auf.z) > 0.9);
    assert.ok(quer.length >= 1, "a bracket on the piece across the eye");
    for (const h of quer) assert.ok(h.nx * auf.x + h.nz * auf.z < -0.9, `${wende}, landing ${podest_tiefe_m} m, ${richtung_grad}°: away from the landing`);
  }
});
