/// <reference types="vite/client" />
// Public print identity of THIS installation. Never include a seal or signature here.
export const bueroName = import.meta.env?.VITE_BUERO_NAME?.trim() || "";
export const bueroTitel = import.meta.env?.VITE_BUERO_TITEL?.trim() || "";
export const bueroZeile = bueroName ? [bueroName, bueroTitel].filter(Boolean).join(" – ") : "";
