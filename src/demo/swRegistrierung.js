// Registers the demo's service worker and reports a waiting update (65-04).
//
// Two deliberate restrictions:
//
// 1. Demo build only. In the office build a service worker would sit between the
//    app and its own Express backend and cache things that must not be cached;
//    in dev it fights Vite's HMR. Nothing good comes of it there.
// 2. No silent update. The bundle is large and split across many chunks — a
//    worker that takes over mid-session can leave the page half old and half
//    new. The new version waits until the user says so.
//
// In:  nothing (called once from main.jsx).
// Out: registers <basis>sw.js (/app/); calls `beiUpdate` when a new version is
//      waiting; plans the one warm-up message (swWarmlauf.js).

import { SERVERLOS } from '@core/lib/umgebung';
import { inHuelle } from '@/client/huelle.js';
import { meldeGeladenes } from './swNachmelden.js';
import { planeWarmlauf } from './swWarmlauf.js';

/**
 * @param {() => void} beiUpdate called when a new version is installed and waiting
 * @returns {Promise<ServiceWorkerRegistration|null>}
 */
export async function registriereSw(beiUpdate) {
  // The serverless PWA ships a worker (70-01). The desktop shell does NOT (70-02):
  // registration fails under http://tauri.localhost (tauri#12214, #13031), the
  // documented way out (tauri-plugin-localhost) carries a security warning, and
  // the shell does not need it — its assets are inside the binary, so it runs
  // offline anyway and updates come with a new installer, not a new worker.
  // Without a registration the 'new version' strip never shows in the shell.
  if (!SERVERLOS || inHuelle() || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;

  try {
    const basis = import.meta.env.BASE_URL || '/';
    meldeGeladenes({ sw: navigator.serviceWorker, basis });
    planeWarmlauf({ sw: navigator.serviceWorker });
    const reg = await navigator.serviceWorker.register(`${basis}sw.js`, { scope: basis });

    // Fall 1: beim Laden wartet bereits eine neue Fassung (anderer Tab hat sie
    // installiert, oder die Seite wurde zwischendurch nicht neu geladen).
    if (reg.waiting && navigator.serviceWorker.controller) beiUpdate?.();

    // Fall 2: eine neue Fassung wird jetzt installiert.
    reg.addEventListener('updatefound', () => {
      const neu = reg.installing;
      if (!neu) return;
      neu.addEventListener('statechange', () => {
        // controller !== null heißt: es lief schon eine Fassung. Beim allerersten
        // Besuch ist "installed" kein Update, sondern der Normalfall.
        if (neu.state === 'installed' && navigator.serviceWorker.controller) beiUpdate?.();
      });
    });

    return reg;
  } catch (fehler) {
    // Kein Grund, die App anzuhalten — sie läuft ohne Worker genauso, nur ohne
    // Offline-Betrieb. Aber sichtbar bleiben soll es (Klartext in der Konsole).
    console.error('Service Worker konnte nicht registriert werden:', fehler);
    return null;
  }
}

/**
 * Activates the waiting version and reloads once it has taken over.
 * @param {ServiceWorkerRegistration} reg
 */
export function uebernehmeUpdate(reg) {
  if (!reg?.waiting) {
    window.location.reload();
    return;
  }
  // controllerchange feuert, sobald der neue Worker das Ruder hat — erst DANN
  // neu laden, sonst holt die Seite noch einmal die alten Chunks.
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
    once: true,
  });
  reg.waiting.postMessage({ typ: 'skipWaiting' });
}
