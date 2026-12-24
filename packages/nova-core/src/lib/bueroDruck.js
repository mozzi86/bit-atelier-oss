/// <reference types="vite/client" />
import { bueroZeile } from "./bueroProfil.js";

// Vite supplies the original PNG, including for offline and blob previews.
export const bueroLogo = import.meta.env?.BIT_DRUCK_LOGO || "";

/** Final pass in mm on generated pages only, before serialization.
 * @param {any} pdf @param {string} [zeile] @param {string} [logo] */
export function bueroFuss(pdf, zeile = bueroZeile, logo = bueroLogo) {
  if (!zeile) return;
  const letzte = pdf.getCurrentPageInfo().pageNumber;
  for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
    pdf.setPage(i);
    const y = pdf.internal.pageSize.getHeight() - 6;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    if (logo) pdf.addImage(logo, "PNG", 12, y, 5, 5, "bit-buero");
    pdf.text(zeile, 19, y + 3.5, { maxWidth: pdf.internal.pageSize.getWidth() - 29 });
  }
  pdf.setPage(letzte);
}
