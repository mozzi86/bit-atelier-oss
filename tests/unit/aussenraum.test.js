// Plan 2030 D4: noise, sun and wind on open areas against closed formulas and plain expectations.
import { it } from "node:test";
import assert from "node:assert/strict";
import { aussenraum, daempfung, emission, kennwerteAussen, klasse, raster, strassenQuellen, umfeld } from "@designer/lib/aussenraum";
import { erzeugeVarianten } from "@designer/lib/generativeVarianten";
import { paretoFront, RAUM_ZIELE, variantenAussenraum, variantenRaster, ZIELE_AUSSEN } from "@designer/lib/variantenRaum";

const nah = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
const kasten = (x, z, b, t) => [{ x, z }, { x: x + b, z }, { x: x + b, z: z + t }, { x, z: z + t }];
const strasse = [{ kind: "primary", pts: [{ x: -300, z: 0 }, { x: 300, z: 0 }] }];
const pegel = (p, nachbarn = [], koerper = []) => aussenraum(umfeld({ punkte: [p], nachbarn, quellen: strassenQuellen(strasse, { mitte: { x: 0, z: 20 } }) }), koerper)[0].laerm;

it("emission: hand calculation, ten times the traffic = +10 dB, night quieter, unknown class null", () => {
  // cars only: living_street 200/d · 0.0575 = 11.5/h, 30 km/h: 88 + 10 lg(1 + 1.5^3.06) + 10 lg 11.5 − 10 lg 30 − 30
  nah(emission("living_street", null), 88 + 10 * Math.log10(1 + 1.5 ** 3.06) + 10 * Math.log10(11.5) - 10 * Math.log10(30) - 30, 1e-9);
  nah(emission("primary", 10000) - emission("primary", 1000), 10, 1e-9);
  assert.ok(emission("primary", null, "nacht") < emission("primary", null) - 5);
  assert.equal(emission("footway", null), null); assert.equal(emission("primary", 0), null);
});

it("propagation: the published BASt test task (DAGA 2021, free propagation, both receivers)", () => {
  nah(daempfung(106.301, 15.5), 49.04, 0.01); nah(daempfung(111.915, 3), 53.26, 0.01);
});

it("noise: falls with distance, a building shields, neighbour and own body count the same", () => {
  const frei = pegel({ x: 0, z: 40 }), haus = { fp: kasten(-40, 15, 80, 10), h: 12 };
  assert.ok(pegel({ x: 0, z: 10 }) > frei + 4);
  const hinter = pegel({ x: 0, z: 40 }, [haus]);
  assert.ok(hinter < frei - 5, `${frei} → ${hinter}`);
  nah(hinter, pegel({ x: 0, z: 40 }, [], [haus]), 1e-9);
  nah(pegel({ x: 0, z: 40 }, [{ ...haus, h: 0.3 }]), frei, 1e-9);
  assert.equal(aussenraum(umfeld({ punkte: [{ x: 0, z: 9 }], nachbarn: [] }), [])[0].laerm, null, "no roads: no value, not 0");
});

it("noise: the pieces of the road are fine enough (half the size changes less than 0.3 dB)", () => {
  const teil = [{ kind: "primary", pts: Array.from({ length: 241 }, (_, i) => ({ x: -300 + i * 2.5, z: 0 })) }];
  const fein = aussenraum(umfeld({ punkte: [{ x: 0, z: 20 }], quellen: strassenQuellen(teil, { mitte: { x: 0, z: 20 } }) }), [])[0].laerm;
  nah(pegel({ x: 0, z: 20 }), fein, 0.3);
});

it("sun on 21 March: open about 11 h, north of a slab less, plan turned by 180° swaps the sides", () => {
  const haus = [{ fp: kasten(-20, -5, 40, 10), h: 15 }], punkte = [{ x: 0, z: -12 }, { x: 0, z: 12 }, { x: 0, z: 0 }];
  const frei = aussenraum(umfeld({ punkte, lat: 50 }), [])[0].sonne;
  assert.ok(frei >= 10 && frei <= 12, String(frei));
  const [nord, sued, innen] = aussenraum(umfeld({ punkte, lat: 50 }), haus);
  assert.ok(nord.sonne < 3 && sued.sonne > 9, `${nord.sonne} / ${sued.sonne}`); assert.equal(innen, null);
  const gedreht = aussenraum(umfeld({ punkte, lat: 50, nordwinkel: 180 }), haus);
  nah(gedreht[0].sonne, sued.sonne, 0.5); nah(gedreht[1].sonne, nord.sonne, 0.5);
});

it("wind from the west: shelter behind, speed-up at the corner, undisturbed far away; a gap is windier than one corner", () => {
  const haus = { fp: kasten(0, -10, 10, 20), h: 20 }, w = (p, k = [haus]) => aussenraum(umfeld({ punkte: [p] }), k, { windAus_grad: 270 })[0].wind;
  assert.ok(w({ x: 12, z: 0 }) < 0.5); assert.ok(w({ x: 5, z: 12 }) > 1.2); assert.equal(w({ x: -80, z: 0 }), 1); assert.equal(w({ x: 300, z: 0 }), 1);
  assert.ok(w({ x: 5, z: 13 }, [haus, { fp: kasten(0, 16, 10, 20), h: 20 }]) > w({ x: 5, z: 13 }));
});

it("shares, classes and raster", () => {
  assert.deepEqual(kennwerteAussen([{ laerm: 50, sonne: 1, wind: 0.5 }, { laerm: 60, sonne: 3, wind: 1.3 }, null]), { laermAnteil: 50, sonneAnteil: 50, windAnteil: 50 });
  assert.deepEqual([klasse("laerm", 49.9), klasse("laerm", 55), klasse("laerm", 80), klasse("wind", 1)], [0, 2, 4, 2]);
  const r = raster(kasten(0, 0, 64, 32)); assert.equal(r.zelle, 2); assert.equal(r.punkte.length, 32 * 16);
});

it("variant space: outdoor targets join the front, without roads only the sun counts; quick enough", () => {
  const p = { siteArea: 6000, residentialNUF: 4500, efficiency: 0.8, parkKey: 1, gfzLimit: 1.2, grzLimit: 0.4, maxFloors: 8 };
  const r = variantenRaster(erzeugeVarianten(p), { ...p, storeyHeight_m: 3 });
  const nachbarn = Array.from({ length: 60 }, (_, i) => ({ fp: kasten(-200 + (i % 10) * 40, 60 + Math.floor(i / 10) * 30, 15, 12), h: 9 }));
  const strassen = [{ kind: "primary", pts: [{ x: -300, z: -50 }, { x: 300, z: -50 }] }];
  const t0 = performance.now(), v = variantenAussenraum(r, { siteArea: 6000, storeyHeight_m: 3, lat: 50, nachbarn, strassen });
  assert.ok(performance.now() - t0 < 4000, `${performance.now() - t0} ms`);
  const front = paretoFront(v, [...RAUM_ZIELE, ...ZIELE_AUSSEN]);
  assert.ok(front.length >= paretoFront(r).length && front.length < v.length);
  assert.ok(v.every((x) => x.werte.laermAnteil !== null && x.werte.sonneAnteil !== null));
  assert.ok(variantenAussenraum(r, { siteArea: 6000, storeyHeight_m: 3, lat: 50 }).every((x) => x.werte.laermAnteil === null && x.werte.sonneAnteil > 0));
});
