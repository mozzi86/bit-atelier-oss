// projektdatei.mjs — command line for "one project = one file" (server/projektDateien.js), for tools and agent
// sessions on any computer: link a local project to its .bitproj in the project folder, open such a file into this
// computer's local server, list the links, or run a sync pass now.
//
//   node scripts/projektdatei.mjs liste
//   node scripts/projektdatei.mjs oeffnen    "<…/Musterhaus.bitproj>"
//   node scripts/projektdatei.mjs verknuepfen <projektId> "<…/Musterhaus.bitproj>"
//   node scripts/projektdatei.mjs trennen    <projektId>
//   node scripts/projektdatei.mjs abgleichen
//
// In: the local API (BIT_API, default http://localhost:3001/api) with its session token. Out: the API's JSON
// answer on stdout; exit code 1 with the plain-text error otherwise.

const API = process.env.BIT_API || 'http://localhost:3001/api';
const [befehl, a, b] = process.argv.slice(2);

/** @param {string} url @param {string} [methode] @param {any} [body] */
async function rufe(url, methode = 'GET', body) {
  const sitzung = await (await fetch(`${API}/sitzung`)).json();
  const r = await fetch(API + url, {
    method: methode,
    headers: { 'content-type': 'application/json', 'x-bit-session': sitzung.token },
    body: body ? JSON.stringify(body) : undefined,
  });
  const o = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(o.error || `HTTP ${r.status}`);
  return o;
}

const befehle = {
  liste: () => rufe('/projektdatei'),
  oeffnen: () => rufe('/projektdatei/oeffnen', 'POST', { pfad: a }),
  verknuepfen: () => rufe('/projektdatei/verknuepfen', 'POST', { projektId: a, pfad: b }),
  trennen: () => rufe('/projektdatei/trennen', 'POST', { projektId: a }),
  abgleichen: () => rufe('/projektdatei/abgleichen', 'POST', {}),
};

const fn = /** @type {any} */ (befehle)[befehl];
if (!fn) {
  console.error('Befehle: liste | oeffnen <pfad> | verknuepfen <projektId> <pfad> | trennen <projektId> | abgleichen');
  process.exit(1);
}
try {
  console.log(JSON.stringify(await fn(), null, 1));
} catch (e) {
  console.error(`Fehler: ${/** @type {Error} */ (e).message}`);
  process.exit(1);
}
