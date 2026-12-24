// jspdfOptional.js — stands in for two optional parts of jsPDF that the app never calls (Plan 2030 D4, size budget): `canvg` (only
// doc.addSvgAsImage) and `dompurify` (only doc.html). jsPDF loads them on demand; without this shim 65 KB gzip lie in every build and in
// the offline cache for nothing.
//
// In:  nothing. Out: a default export that fails in plain text, should somebody use those two functions one day.

const fehlt = () => { throw new Error("doc.html und doc.addSvgAsImage von jsPDF sind in diesem Build nicht enthalten (vite.config.js, jspdfOptional.js)."); };

/** Every access throws the message above. */
export default new Proxy(fehlt, { get: (_ziel, name) => (name === "then" ? undefined : fehlt()) });
