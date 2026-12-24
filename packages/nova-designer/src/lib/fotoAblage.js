// fotoAblage.js — a site photo into the project's documents: downscaled in the browser, stored by the storage rule (speicherOrt.js).
// In: image file, project, note. Out: id of the Document record. Used by the survey findings and the progress reports.
import { dokumentAblegen } from "@core/lib/ablage";
import { inhaltAblegen, blobIdNeu } from "@core/lib/speicherOrt";

/** Longest side of the stored photo in px [ASSUMED: enough to read a crack, ~150 kB as JPEG 0.8]. */
const FOTO_MAX_PX = 1280;

/** Downscale an image file to a JPEG data URL (browser canvas). @param {File} datei @returns {Promise<string>} */
async function fotoVerkleinern(datei) {
  const url = URL.createObjectURL(datei);
  try {
    const img = /** @type {HTMLImageElement} */ (await new Promise((ok, fehler) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fehler(new Error("Bild nicht lesbar")); i.src = url; }));
    const f = Math.min(1, FOTO_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } finally { URL.revokeObjectURL(url); }
}

/**
 * @param {{projektId: string, datei: File, typ: string, notiz: string}} e typ = Document.type, decides the folder
 * @returns {Promise<string|null>} id of the Document
 * @throws {Error} unreadable picture or refused filing
 */
export async function fotoAblegen({ projektId, datei, typ, notiz }) {
  const ablage = await inhaltAblegen(await fotoVerkleinern(datei), { blobId: blobIdNeu("foto"), art: "foto" });
  const r = await dokumentAblegen({ projectId: projektId, name: datei.name || "foto.jpg", typ, notiz, extra: { data_url: ablage.inline, data_blob: ablage.blob, mime: "image/jpeg" } });
  if (!r.ok) throw new Error(r.grund);
  return /** @type {any} */ (r.dokument)?.id || null;
}
