// Plot area: one source of truth (fix/projekt-daten-sync, issue 1).
// Repro: a drawn plot whose corners were edited in the site planning (fractional canvas units, as
// SiteDesigner.parcelSetzen stores them) showed one area on the "Standort & Karte" tab and another one
// in Massing / Baufeld. The location tab rebuilt the parcel from the map ring with buildSiteParcel,
// which rounded every corner to a whole canvas unit (1.25 m) — and "Standort übernehmen" then stored
// that rounded copy over the edited plot.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { polygonAreaM2 } from "@core/lib/geo";
import { buildSiteParcel } from "@designer/lib/siteParcel";
import {
  parzelleAlsRing, standortParzellenVorschau, grundstuecksFlaeche, ringFuerUebernahme,
  grundstuecksFlaecheM2, massgeblicheFlaeche, massgeblicheFlaecheAusEingabe,
} from "@designer/lib/grundstuecksFlaeche";

const ORT = { lat: 49.45, lng: 11.05, address: "Test-EFH" };
// Synthetic quadrilateral plot (about 25 x 28 m), corners edited by hand -> fractional canvas units.
const PARZELLE = {
  id: "site_parcel_main", type: "site_boundary", assumed: false, source: "gezeichnet", m_per_px: 1.25,
  points: [{ x: 589.37, y: 388.81 }, { x: 613.71, y: 392.44 }, { x: 611.28, y: 412.66 }, { x: 590.52, y: 410.23 }],
};

describe("plot area of the location tab", () => {
  it("the old path (ring -> buildSiteParcel) changed the area of an edited plot (repro)", () => {
    const gespeichert = polygonAreaM2(PARZELLE.points, PARZELLE);
    const ring = parzelleAlsRing(PARZELLE, ORT);
    const alt = buildSiteParcel(ring, ORT.lat, ORT.lng);
    const altGerundet = alt.points.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    assert.notEqual(polygonAreaM2(altGerundet, alt), gespeichert, "rounding to whole canvas units moves the area");
  });

  it("the unchanged saved plot shows exactly the stored area", () => {
    const ring = parzelleAlsRing(PARZELLE, ORT);
    const v = standortParzellenVorschau({ ring, ringGespeichert: true, parcel: PARZELLE, ort: ORT });
    assert.equal(v.m2, polygonAreaM2(PARZELLE.points, PARZELLE));
    assert.equal(v.abweichungM2, 0);
  });

  it("a newly drawn ring is shown next to the stored area (the user chooses)", () => {
    const ring = parzelleAlsRing({ ...PARZELLE, points: PARZELLE.points.map((p, i) => (i === 1 ? { x: p.x + 2, y: p.y } : p)) }, ORT);
    const v = standortParzellenVorschau({ ring, ringGespeichert: false, parcel: PARZELLE, ort: ORT });
    assert.equal(v.gespeichertM2, polygonAreaM2(PARZELLE.points, PARZELLE));
    assert.ok(v.m2 > v.gespeichertM2);
    assert.equal(v.abweichungM2, v.m2 - v.gespeichertM2);
  });

  it("'Standort übernehmen' keeps the stored plot when the ring was not redrawn", () => {
    const ring = parzelleAlsRing(PARZELLE, ORT);
    assert.equal(ringFuerUebernahme(ring, true), null);
    assert.equal(ringFuerUebernahme(ring, false), ring);
    assert.equal(ringFuerUebernahme([], false), null);
  });

  it("buildSiteParcel no longer snaps a drawn ring to whole canvas units", () => {
    const ring = parzelleAlsRing(PARZELLE, ORT);
    const p = buildSiteParcel(ring, ORT.lat, ORT.lng);
    assert.ok(Math.abs(polygonAreaM2(p.points, p) - polygonAreaM2(PARZELLE.points, PARZELLE)) <= 1);
  });
});

describe("grundstuecksFlaeche — one value, every other source listed", () => {
  it("the parcel polygon is the value; a stale stored site_area is reported, not used", () => {
    const m2 = polygonAreaM2(PARZELLE.points, PARZELLE);
    const g = grundstuecksFlaeche({ site_parcel: PARZELLE, site_area: m2 - 23 });
    assert.equal(g.m2, m2);
    assert.equal(g.quelle, "parzelle");
    assert.deepEqual(g.abweichungen.map((a) => [a.quelle, a.m2]), [["site_area", m2 - 23]]);
  });

  it("no parcel -> no value (null), never a tool default", () => {
    const g = grundstuecksFlaeche({ site_parcel: null, site_area: 0 });
    assert.equal(g.m2, null);
    assert.deepEqual(g.abweichungen, []);
  });

  it("an estimated parcel is marked as estimate", () => {
    const g = grundstuecksFlaeche({ site_parcel: buildSiteParcel(null, ORT.lat, ORT.lng, { building_area: 150 }), site_area: 0 });
    assert.equal(g.geschaetzt, true);
  });

  it("parcels (Flurstücke) with another area are listed as a deviation", () => {
    const flurstuecke = [{ id: "f1", nummer: "1/1", polygon: PARZELLE.points.map((p) => ({ x: p.x + 0.5, y: p.y })) }];
    const g = grundstuecksFlaeche({ site_parcel: PARZELLE, site_area: polygonAreaM2(PARZELLE.points, PARZELLE), grundstueck: { flurstuecke: [{ ...flurstuecke[0], polygon: [...flurstuecke[0].polygon.slice(0, 2), { x: 614, y: 415 }, flurstuecke[0].polygon[3]] }] } });
    assert.equal(g.abweichungen[0].quelle, "flurstuecke");
  });
});

describe("authoritative plot area (grundstueck_massgeblich)", () => {
  const poly = polygonAreaM2(PARZELLE.points, PARZELLE);
  const MASSGEBLICH = { m2: poly - 15, quelle: "B-Plan", dokument: "Plan.pdf", seite: "1" };

  it("wins over the drawn parcel and the cached site_area; the parcel stays visible as a deviation", () => {
    const g = grundstuecksFlaeche({ site_parcel: PARZELLE, site_area: poly, grundstueck_massgeblich: MASSGEBLICH });
    assert.equal(g.m2, poly - 15);
    assert.equal(g.quelle, "massgeblich");
    assert.equal(g.quelleText, "B-Plan · Plan.pdf S. 1");
    assert.equal(g.parzelleM2, poly);
    assert.deepEqual(g.abweichungen.map((a) => [a.quelle, a.m2]), [["parzelle", poly]]);
    assert.equal(g.geschaetzt, false);
  });
  it("works without a drawn parcel", () => {
    const g = grundstuecksFlaeche({ site_parcel: null, grundstueck_massgeblich: MASSGEBLICH });
    assert.equal(g.m2, poly - 15);
    assert.deepEqual(g.abweichungen, []);
    assert.equal(grundstuecksFlaecheM2({ grundstueck_massgeblich: MASSGEBLICH, site_area: 999 }), poly - 15);
  });
  it("needs a positive area AND a source note, otherwise it is ignored", () => {
    assert.equal(massgeblicheFlaeche({ grundstueck_massgeblich: { m2: 500, quelle: "" } }), null);
    assert.equal(massgeblicheFlaeche({ grundstueck_massgeblich: { m2: 0, quelle: "B-Plan" } }), null);
    assert.equal(massgeblicheFlaecheAusEingabe({ m2: "512,5".replace(",", "."), quelle: " B-Plan ", dokument: "", seite: null }).quelle, "B-Plan");
    const g = grundstuecksFlaeche({ site_parcel: PARZELLE, grundstueck_massgeblich: { m2: 500, quelle: "" } });
    assert.equal(g.quelle, "parzelle");
  });
  it("fallback chain for old panels: parcel, then site_area", () => {
    assert.equal(grundstuecksFlaecheM2({ site_parcel: null, site_area: 420 }), 420);
    assert.equal(grundstuecksFlaecheM2({ site_parcel: null, site_area: 0 }), null);
  });
});
