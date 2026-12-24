import { bueroName, bueroTitel } from "@core/lib/bueroProfil.js";

import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import WeiterMit from "./components/WeiterMit";
const LernpfadLeiste = React.lazy(() => import("./components/lernpfad/Lernpfad.jsx").then((m) => ({ default: m.LernpfadLeiste })));
import Seitenwechsel from "./components/Seitenwechsel";
// 72-10 (N-05): separate lines on purpose — the import block further down
// (next to Befehlspalette) is edited in parallel (Hermes 69-12), and adding
// names to those lines would turn every merge into a conflict.
import { AlertTriangle, ShieldCheck, WifiOff } from "lucide-react";
import { useOnline, netzHinweis } from "@core/lib/useOnline";
import { huellenZustand, istPortfolioRoute, bueroAnzeige } from "./huellenZustand";
import { navFlach } from "./navigation";
// 80-01: own lines as well (see the note above) — personnel gate of the menu and
// the confirmation dialog provider.
import { navSichtbar, seitenBreite } from "./navigation";
import { personalZugang } from "./lib/people/zugang";
import { BestaetigungProvider } from "@core/lib/useBestaetigung";
import FeedbackDialog from "@core/components/common/FeedbackDialog";
import { REPO_URL } from "@core/lib/projektInfo";
import { createPageUrl } from "@core/utils";
import {
  Search,
  Building2,
  Settings,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen
} from
"lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  SidebarProvider,
  SidebarTrigger,
  useSidebar } from
"@core/components/ui/sidebar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@core/components/ui/select";
import { Badge } from "@core/components/ui/badge";
import { useProject } from "@core/lib/ProjectContext";
import { statusInfo } from "@core/lib/projectModel";
import ButtonHelp from "@core/components/common/ButtonHelp";
import ThemeToggle from "@core/components/theme/ThemeToggle";
import { I18nProvider, useI18n, LANGS } from "@core/lib/i18n";
import { useBriefkopf } from "@core/lib/useBriefkopf";
import AssistentButton from "./components/AssistentButton";
import { navGroups } from "./navigation";
// 105-28/105-14: palette and shortcut help load on first use — they carry the record search and the register help,
// and the entry chunk is near its size budget.
const Befehlspalette = React.lazy(() => import("./components/Befehlspalette"));
import KeinZugriff from "./components/KeinZugriff";
import NutzerUmschalter from "./components/NutzerUmschalter";
import { useZugriff } from "@core/lib/ZugriffContext.jsx";
import { useFaelligZaehler } from "@/lib/termine/useFaelligZaehler.js";
import { cloudGesperrt } from "@core/lib/rechte.js";
const KuerzelHilfe = React.lazy(() => import("./components/KuerzelHilfe"));
import { aktionenFuer, passtKuerzel, parseKuerzel, abonnieren, aktionenVersion } from "@core/lib/aktionen";
import { SERVERLOS, DATENQUELLE } from "@core/lib/umgebung";
// 112-01: storage status of the serverless edition, lazy and only there (pattern of ClientTor in main.jsx). The static import
// put demoDb, schnappschuesse and demoIdb into the entry chunk of every build; SERVERLOS is a compile-time constant, so the
// server and cloud builds drop the import entirely.
const SpeicherStatus = SERVERLOS ? React.lazy(() => import("./demo/SpeicherStatus")) : null;
// 112-01 review: the lazy shell parts (SpeicherStatus, AbgleichHinweise) sit outside the route boundary - each gets its own
// small boundary so a chunk that fails to load replaces only that part with a hint, not the whole shell.
import { TeilFehlergrenze } from "@core/components/ModulFehlergrenze";
import { useAuth } from "@core/lib/AuthContext";
// 92-01: self-update of the downloaded app.
import UpdateHinweis from "@/components/update/UpdateHinweis";
import BueroKennung from "@/components/buero/BueroKennung.jsx";
// 106-09 review: conflicts of the device sync that no mounted viewer shows (an editor layer, a studio conflict while the
// designer shows another tab) appear page-wide - the store is tiny, the card itself is loaded only when needed.
import { abgleichStand } from "@core/lib/abgleich/abgleichStand";
const AbgleichHinweise = React.lazy(() => import("@core/components/abgleich/AbgleichHinweise.jsx"));
// 72-07 / 72-20: own lines (see the note above) — recent projects and work focus.
import { SelectGroup, SelectLabel, SelectSeparator } from "@core/components/ui/select";
import { FOKUS, FOKUS_SCHLUESSEL, fokusAusUrl, fokusEintraege, fokusGueltig } from "@/lib/arbeitsfokus.js";
import { lies as liesZuletzt, merke as merkeZuletzt, zuletztSichtbar, ZULETZT_MAX } from "@/lib/zuletztProjekte.js";

// Navigationsliste: eine Quelle für Seitenleiste UND Befehlspalette (65-05).
// Siehe src/navigation.js.

/**
 * Cloud-only user badge in the header (57-02 Task 4): shows the signed-in
 * e-mail and a „Abmelden" button. Rendered ONLY when DATENQUELLE==='supabase'
 * — express/serverlos have a single dev user and no real logout, so nothing
 * changes there. The e-mail shows from 1800 px (below that it took the room of
 * the page name). Below 1800 px the expanded sidebar footer names it, and the
 * sign-out button carries it in its tooltip at every width — the collapsed
 * sidebar shows the office initials only. Sits beside SpeicherStatus/ThemeToggle on the header's right.
 */
function NutzerKopf() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  // data-help: ButtonHelp takes title off every button and shows this text instead
  const abmeldenTipp = user?.email ? `${t("Abmelden")} – ${user.email}` : t("Abmelden");
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {user?.email && (
        <span
          className="hidden min-[1800px]:inline max-w-[160px] truncate text-[11px] text-slate-400"
          title={user.email}
        >
          {user.email}
        </span>
      )}
      <button
        type="button"
        onClick={() => logout()}
        title={abmeldenTipp}
        data-help={abmeldenTipp}
        aria-label={t("Abmelden")}
        className="inline-flex items-center gap-1.5 rounded-md border border-input px-2 py-1 text-xs text-muted-foreground hover:bg-muted transition-colors"
      >
        <LogOut className="w-3 h-3" />
        <span className="hidden md:inline">{t("Abmelden")}</span>
      </button>
    </div>
  );
}

/**
 * Shell state 'laden' (72-10): the project list is on its way. Same spinner
 * as the route fallback in App.jsx, so a slow store looks like a slow chunk.
 * The page waits for the list, so it never renders on a project that is
 * about to be corrected.
 */
/**
 * 106-09 review: page-wide card for open sync conflicts whose source no mounted viewer shows (never an unseen lock).
 * @param {{t: (s: string) => string, darfAendern: boolean}} props
 */
function AbgleichSeitenkarte({ t, darfAendern }) {
  const s = React.useSyncExternalStore(abgleichStand.abonnieren, abgleichStand.stand);
  const quellen = [...new Set(s.konflikte.map((k) => k.quelle))].filter((q) => !abgleichStand.angezeigt(q));
  if (!quellen.length) return null;
  return (
    <TeilFehlergrenze teil="AbgleichHinweise" hinweis="Abgleich-Hinweise nicht verfügbar – neu laden" className="fixed bottom-4 right-4 z-50">
      <React.Suspense fallback={null}>
        <AbgleichHinweise t={t} darfAendern={darfAendern} quellen={quellen} nurKonflikte
          className="fixed bottom-4 right-4 z-50 w-[24rem] max-w-[calc(100vw-2rem)] max-h-[60vh] overflow-y-auto" />
      </React.Suspense>
    </TeilFehlergrenze>
  );
}

function HuelleLaedt() {
  const { t } = useI18n();
  return (
    <div role="status" className="h-full min-h-[40vh] flex items-center justify-center">
      <div aria-hidden="true" className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      <span className="sr-only">{t("Projekte werden geladen …")}</span>
    </div>
  );
}

/**
 * Shell state 'fehler' (72-10, STATES-01): the data store did not answer.
 * Says so in plain words, shows the raw message and offers a retry — instead
 * of pretending there were no projects.
 * @param {{ fehler: string, onErneut: () => void }} props fehler = message from ProjectContext
 */
function VerbindungsFehler({ fehler, onErneut }) {
  const { t } = useI18n();
  return (
    <div className="h-full flex items-center justify-center p-6">
      <div role="alert" className="max-w-md w-full rounded-lg border border-fehler-rand bg-card p-6 text-center shadow-sm">
        <AlertTriangle aria-hidden="true" className="mx-auto mb-3 w-8 h-8 text-rose-600 dark:text-rose-400" />
        <h2 className="text-xl font-semibold text-foreground mb-2">
          {t("Keine Verbindung zum Datenspeicher")}
        </h2>
        <p className="text-sm text-muted-foreground mb-3">
          {t("Die Projektliste konnte nicht geladen werden.")}
        </p>
        <p className="mb-3 rounded-md bg-muted px-3 py-2 text-left font-mono text-xs text-foreground break-words">
          {t("Meldung:")} {fehler}
        </p>
        {/* Only the local Express setup has a server the user can start. */}
        {DATENQUELLE === "express" && (
          <p className="text-xs text-muted-foreground mb-4">
            {t("Hinweis: „npm run dev“ startet App und Server gemeinsam.")}
          </p>
        )}
        <button
          type="button"
          onClick={onErneut}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-medium transition-colors"
        >
          {t("Erneut versuchen")}
        </button>
      </div>
    </div>
  );
}

/**
 * Shell state 'leer' (72-10): no project yet, on a module that needs one.
 * Main action creates the first project, the side action leads to the
 * project-free check suite with the sample model — a first success without
 * any data of one's own.
 */
function KeinProjekt() {
  const { t } = useI18n();
  return (
    <div className="h-full flex items-center justify-center p-6">
      <div className="text-center max-w-md">
        <div className="mx-auto mb-5 w-16 h-16 rounded-lg bg-muted border border-border flex items-center justify-center">
          <Building2 aria-hidden="true" className="w-8 h-8 text-muted-foreground" />
        </div>
        <h2 className="text-xl font-semibold text-foreground mb-2">
          {t("Noch kein Projekt vorhanden")}
        </h2>
        <p className="text-sm text-muted-foreground mb-6">
          {t("Legen Sie Ihr erstes Projekt an – alle Module arbeiten auf dem gewählten Projekt.")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to={`${createPageUrl("Projects")}?neu=1`}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-medium transition-colors"
          >
            <Building2 aria-hidden="true" className="w-4 h-4" />
            {t("Neues Projekt anlegen")}
          </Link>
          <Link
            to={`${createPageUrl("ModelCheck")}?beispiel=1`}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-input text-foreground text-sm font-medium hover:bg-muted transition-colors"
          >
            <ShieldCheck aria-hidden="true" className="w-4 h-4" />
            {t("Musterprojekt prüfen")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function LayoutInner({ children }) {
  const online = useOnline(); // 70-06: marks modules that need the internet while offline
  const location = useLocation();
  const navigate = useNavigate();
  const { collapsed, toggle } = useSidebar();
  const { projects, projectId, setProjectId, project, loading, fehler, erneutLaden } = useProject();
  const { lang, setLang, t } = useI18n();
  const { user } = useAuth();
  // 80-01 (DS-12, E-03): the personnel entry only with personnel access; a group
  // left without entries disappears. navFlach stays unfiltered (titles, shell states).
  // 82-02: the access of the session (role, "Ansicht als") decides the menu and the
  // central gate — one place for sidebar, direct URL, palette and "Weiter mit".
  const zugriff = useZugriff();
  // 82-06: due counter at "Fristen & Termine" (overdue + today, same function as the page).
  const faellig = useFaelligZaehler();
  const zugang = personalZugang({ datenquelle: DATENQUELLE, rolle: user?.role, zugriff });
  const sichtbareGruppen = React.useMemo(
    () => navGroups
      .map((g) => ({ ...g, items: g.items.filter((i) => navSichtbar(i, { personalZugang: zugang, zugriff })) }))
      .filter((g) => g.items.length > 0),
    [zugang, zugriff],
  );

  // 72-20: work focus "Wofür sind Sie hier?" — 5–6 entries on top, every other module
  // under "Alle Module". Not a permission: fokusEintraege takes the groups already
  // filtered by navSichtbar. ?rolle=<fokus> in a link sets and remembers it.
  const [fokus, setFokus] = React.useState(() => {
    try { return fokusGueltig(localStorage.getItem(FOKUS_SCHLUESSEL)); } catch { return "alle"; }
  });
  const fokusWaehlen = React.useCallback((/** @type {string} */ wert) => {
    const f = fokusGueltig(wert);
    setFokus(f);
    try { localStorage.setItem(FOKUS_SCHLUESSEL, f); } catch { /* blocked storage: the focus lasts this session */ }
  }, []);
  React.useEffect(() => {
    const f = fokusAusUrl(location.search);
    if (f !== null) fokusWaehlen(f);
  }, [location.search, fokusWaehlen]);
  const fokusListe = collapsed ? null : fokusEintraege(sichtbareGruppen, fokus);
  // The drawer opens by itself when the page shown is a module outside the focus
  // (same rule as the Labor drawer: it never closes by itself).
  const alleModuleKlappe = React.useRef(/** @type {HTMLDetailsElement|null} */ (null));
  const ausserhalbFokus = !!fokusListe && !fokusListe.some((i) => i.url === location.pathname)
    && sichtbareGruppen.some((g) => !g.collapsible && g.items.some((i) => i.url === location.pathname));
  React.useEffect(() => {
    if (ausserhalbFokus && alleModuleKlappe.current) alleModuleKlappe.current.open = true;
  }, [ausserhalbFokus]);

  // 72-07: recently opened projects of this device, newest first — only those the
  // role still sees (81-06 and 82-02 decide through `projects`, not this list).
  // Grouped only when there are more projects than the list holds.
  const [zuletztIds, setZuletztIds] = React.useState(() => liesZuletzt());
  React.useEffect(() => {
    if (projectId) setZuletztIds(merkeZuletzt(projectId));
  }, [projectId]);
  const zuletzt = projects.length > ZULETZT_MAX ? zuletztSichtbar(zuletztIds, /** @type {Array<{id: string, name: string}>} */ (projects)) : [];
  const weitereProjekte = zuletzt.length ? projects.filter((p) => !zuletzt.some((z) => z.id === p.id)) : projects;

  // 72-10 (N-05): what <main> shows — the page, loading, a store error or
  // "no project yet" — is decided in src/huellenZustand.js. /Projects and the
  // project-free modules (check suite, IFC viewer, …) always get their page.
  const zustand = huellenZustand({
    loading, fehler, projektAnzahl: projects.length, pathname: location.pathname, eintraege: navFlach,
    darfModul: (m) => zugriff.darf(m, "lesen"),
  });
  const gesperrtModul = zustand === "gesperrt" ? navFlach.find((e) => e.url === location.pathname)?.modul : null;
  // Header hint next to the project select, also read out with it: on a
  // portfolio page the chosen project is not what the page shows. (The demo's
  // "Beispiel" chip for its sample projects went with the demo, 83-02.)
  const portfolio = istPortfolioRoute(location.pathname, navFlach);
  const projektHinweise = portfolio ? "projekt-umfang" : undefined;

  // 72-10 (N-06): the Labor drawer opens by itself when the page shown is a
  // Labor module, so the active entry is visible. It never closes by itself:
  // a drawer the user opened stays open.
  const laborAktiv = navGroups.find((g) => g.collapsible)?.items.some((i) => i.url === location.pathname) ?? false;
  // Element of the notice slot between header and main (callback ref → state,
  // so SpeicherStatus re-renders once the slot exists and can portal into it).
  const [hinweisZiel, setHinweisZiel] = React.useState(/** @type {HTMLDivElement|null} */ (null));
  const laborKlappe = React.useRef(/** @type {HTMLDetailsElement|null} */ (null));
  React.useEffect(() => {
    if (laborAktiv && laborKlappe.current) laborKlappe.current.open = true;
  }, [laborAktiv, collapsed]);

  // Sidebar footer office name: a live read of the ONE letterhead setting
  // (@core/lib/useBriefkopf, 80-03) — the sidebar gear only links to
  // /Settings?tab=office now (below), it no longer keeps its own copy of the
  // value or a save path (that lives in BriefkopfFormular.jsx alone, NA-10 d).
  const { briefkopf } = useBriefkopf();
  const buero = bueroAnzeige(briefkopf.office);
  // Footer, second line: who works here. Only the cloud has a real account.
  const nutzerZeile = DATENQUELLE === "supabase" && user?.email ? user.email : t("Lokaler Nutzer");

  // Command palette (Phase 65-05): Ctrl/⌘+K. The shortcut is NOT captured
  // while typing in a text field — users expect their browser default there.
  // 69-12: additionally „?" opens the shortcut help, and registered action
  // chords of the current view (aktionenFuer) run their action. Same rule:
  // never while typing in input/textarea/contenteditable.
  const [paletteOffen, setPaletteOffen] = React.useState(false);
  const [hilfeOffen, setHilfeOffen] = React.useState(false);
  // Stable handlers for the help (it builds its global command register from them, 105-14).
  const hilfeSchliessen = React.useCallback(() => setHilfeOffen(false), []);
  const paletteAusHilfe = React.useCallback(() => { setHilfeOffen(false); setPaletteOffen(true); }, []);
  // Re-bind the global handler when the registry or the route changes so the
  // chord lookup below sees the actions of the CURRENT view.
  React.useSyncExternalStore(abonnieren, aktionenVersion);
  React.useEffect(() => {
    const beiTaste = (ev) => {
      const ziel = ev.target;
      const tag = ziel?.tagName?.toLowerCase();
      const tipptGerade = tag === "input" || tag === "textarea" || ziel?.isContentEditable;
      // No global shortcut while a modal dialog (core Radix dialog: FormModal,
      // settings, storage dialogs, alert dialogs) is open. Radix traps the focus
      // and sets pointer-events:none on <body>, so a palette opened on top could
      // be seen but neither typed into nor clicked, and Escape would close the
      // dialog underneath instead (HUELLE-04). The palette and the shortcut help
      // carry no data-state, so they do not block their own toggles. An open
      // Radix popover (also role=dialog) blocks them too — harmless, Escape
      // closes it first.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
      // Ctrl/⌘+K toggles the palette (unchanged from 65-05).
      if (ev.key?.toLowerCase() === "k" && (ev.ctrlKey || ev.metaKey)) {
        if (tipptGerade) return;
        ev.preventDefault();
        // One overlay at a time: the palette replaces an open shortcut help.
        setHilfeOffen(false);
        setPaletteOffen((o) => !o);
        return;
      }
      if (tipptGerade) return; // „?" stays a character inside text fields
      // „?" without modifiers opens the shortcut help. Shift+? produces key
      // "?" on every layout, so a bare key check is enough.
      if (ev.key === "?" && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        setPaletteOffen(false);
        setHilfeOffen((o) => !o);
        return;
      }
      // Registered action chords of the current view — exact modifier match
      // (passtKuerzel), so plain browser chords stay untouched.
      for (const a of aktionenFuer(location.pathname)) {
        if (a.kuerzel && passtKuerzel(ev, parseKuerzel(a.kuerzel))) {
          ev.preventDefault();
          a.ausfuehren();
          return;
        }
      }
    };
    window.addEventListener("keydown", beiTaste);
    return () => window.removeEventListener("keydown", beiTaste);
  }, [location.pathname]);

  // Breadcrumb of the top bar: group label and page title of the current route (navigation.js).
  const brotkrume = React.useMemo(() => {
    for (const grp of navGroups) {
      const treffer = grp.items.find((i) => i.url === location.pathname);
      if (treffer) return { gruppe: grp.label, seite: treffer.title };
    }
    return null;
  }, [location.pathname]);

  // One sidebar entry (72-20: shared by the focus list and the groups).
  const navEintrag = (/** @type {any} */ item) => (
                  <SidebarMenuItem key={item.title} className="group/menu-item relative">
                      <SidebarMenuButton
                      asChild
                      className={`group h-9 hover:bg-sidebar-accent transition-colors duration-200 rounded-md ${
                      location.pathname === item.url ? 'bg-sidebar-accent' : ''}`
                      }>

                        <Link to={item.url} title={collapsed ? t(item.title) : undefined}
                          aria-current={location.pathname === item.url ? "page" : undefined}
                          aria-label={collapsed ? t(item.title) : undefined}
                          className={`relative flex items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'}`}>
                          {/* Redesign 09.11.: the active entry carries a 3 px stripe in logo green at the left edge. */}
                          {location.pathname === item.url && <span aria-hidden="true" data-testid="nav-aktiv-streifen" className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-brand" />}
                          <item.icon className={`w-5 h-5 shrink-0 transition-colors ${
                        location.pathname === item.url ? 'text-white' : 'text-sidebar-foreground/70 group-hover:text-white'}`
                        } />
                          {!collapsed && (
                          <span className={`text-sm transition-colors ${
                        location.pathname === item.url ? 'font-medium text-white' : 'text-sidebar-foreground group-hover:text-white'}`
                        }>
                            {t(item.title)}
                          </span>
                          )}
                          {item.url === "/Deadlines" && faellig ? (
                            <span className={`${collapsed ? "absolute right-1 top-1" : "ml-auto"} min-w-5 rounded-full bg-rose-600 px-1.5 text-center text-[10px] font-semibold leading-5 text-white`}
                              aria-label={t("{n} fällig").replace("{n}", String(faellig))} data-testid="faellig-badge">{faellig}</span>
                          ) : null}
                          {/* 70-06: while offline, modules that need the internet say so (icon + tooltip + sr text). */}
                          {netzHinweis(item.netz, online) && (
                            <span className="ml-auto text-amber-300" title={t(netzHinweis(item.netz, online))} data-testid="nav-offline">
                              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span className="sr-only">{t(netzHinweis(item.netz, online))}</span>
                            </span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
  );

  return (
    <>
      <a href="#hauptinhalt" className="skip-link">{t("Zum Inhalt springen")}</a>
      {paletteOffen && (
        <React.Suspense fallback={null}>
          <Befehlspalette offen={paletteOffen} onSchliessen={() => setPaletteOffen(false)} />
        </React.Suspense>
      )}
      {hilfeOffen && (
        <React.Suspense fallback={null}>
          <KuerzelHilfe offen={hilfeOffen} onSchliessen={hilfeSchliessen} onPalette={paletteAusHilfe} />
        </React.Suspense>
      )}
      <div className="app-huelle h-dvh overflow-hidden flex w-full bg-background">
        {/* 72-10 (N-06): "dark" because the sidebar is dark in both themes. The
            light-mode contrast fix in index.css turns text-slate-400 into
            #64748b, only 3.8:1 on the flat #0f172a; inside
            .dark the existing override keeps #94a3b8 (7.0:1).
            Redesign 09.11.: flat navy, no gradient, no shadow. */}
        <Sidebar className="dark border-r-0 bg-sidebar">
          <SidebarHeader className={`border-b border-sidebar-border ${collapsed ? 'p-3' : 'px-4 py-3.5'}`}>
            <div className={`flex items-center ${collapsed ? 'flex-col gap-2' : 'justify-between'}`}>
              {/* 72-10 (N-06): logo and name lead to the overview, the usual way home. */}
              <Link to="/Dashboard" aria-label={t("Zur Projektübersicht")} className="flex items-center gap-3 min-w-0 rounded-md">
                {/* Quick 261109-l09: the real BIT-Atelier logo ("BIT" in a green frame on
                    #0f172a), the same image as the PWA icon and the Tauri app icon
                    (client/src-tauri/icons/icon.png, pixel-identical). Used as is — never
                    redrawn or recoloured (owner's instruction 2026-11-09). BASE_URL resolves
                    the public path for all three builds (office "/", PWA "/app/", Tauri "/").
                    alt="" because the surrounding link already carries the aria-label. */}
                <img
                  src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
                  alt=""
                  width={36}
                  height={36}
                  className="w-9 h-9 shrink-0 rounded-md"
                />
                {!collapsed && (
                  <div className="min-w-0">
                    <h2 className="text-white text-[15px] leading-5 font-semibold truncate">BIT-Atelier</h2>
                    <p className="text-xs text-sidebar-foreground/70 truncate">{bueroName || t("Bauprojekt-Plattform")}</p>{bueroName && <span className="block text-xs text-sidebar-foreground/90">{bueroTitel}</span>}
                  </div>
                )}
              </Link>
              {/* Desktop collapse toggle */}
              <button
                onClick={toggle}
                title={collapsed ? t("Sidebar ausklappen") : t("Sidebar einklappen")}
                aria-label={collapsed ? t("Sidebar ausklappen") : t("Sidebar einklappen")}
                className="hidden md:inline-flex shrink-0 p-2 rounded-md text-sidebar-foreground/70 hover:text-white hover:bg-sidebar-accent transition-colors"
              >
                {collapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
              </button>
            </div>
          </SidebarHeader>

          <SidebarContent className={collapsed ? 'p-2' : 'p-3'}>
            <nav aria-label={t("Hauptnavigation")}>
            {/* 72-20: work focus — a display choice, not a permission. */}
            {!collapsed && (
              <div className="px-3 pb-2">
                <label htmlFor="fokus-wahl" className="block px-1 pb-1 text-xs font-medium text-sidebar-foreground/70">{t("Wofür sind Sie hier?")}</label>
                <select id="fokus-wahl" data-testid="fokus-wahl" value={fokus} onChange={(e) => fokusWaehlen(e.target.value)}
                  className="h-9 w-full rounded-md border border-sidebar-border bg-sidebar-accent px-2 text-sm text-white">
                  {FOKUS.map((f) => <option key={f.key} value={f.key}>{t(f.label)}</option>)}
                </select>
              </div>
            )}
            {fokusListe && (
              <SidebarGroup data-testid="fokus-gruppe">
                <SidebarGroupContent>
                  <SidebarMenu className="space-y-1">
                    {fokusListe.map(navEintrag)}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
            {(() => {
            const gruppen = sichtbareGruppen.map((grp) => (
            // 72-01 A-13: Gruppe „Labor" zuklappbar, standardmäßig ZU —
            // Labor-Module (Vision/Dienst nötig) stehen nicht mehr
            // gleichrangig neben den Kernmodulen (Befunde N-08/N-18/N-19).
            grp.collapsible ? (
              <SidebarGroup key={grp.label} className={collapsed ? undefined : "hidden"}>
                {/* Eingeklappte Seitenleiste: Labor bleibt als Icon-Liste sichtbar
                    (Routen erreichbar); ausgeklappt übernimmt die Details-Klappe. */}
                <SidebarGroupContent>
                  <SidebarMenu className="space-y-1">
                    {grp.items.map((item) => (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton asChild className={`group h-9 hover:bg-sidebar-accent transition-colors duration-200 rounded-md ${location.pathname === item.url ? 'bg-sidebar-accent' : ''}`}>
                          <Link to={item.url} title={t(item.title)} aria-label={t(item.title)}
                            aria-current={location.pathname === item.url ? "page" : undefined}
                            className="flex items-center justify-center px-0">
                            <item.icon className={`w-5 h-5 shrink-0 transition-colors ${location.pathname === item.url ? 'text-white' : 'text-sidebar-foreground/70 group-hover:text-white'}`} />
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ) : (
            <SidebarGroup key={grp.label}>
              {!collapsed && (
                <SidebarGroupLabel className="text-xs font-medium text-sidebar-foreground/70 px-3 py-2">
                  {t(grp.label)}
                </SidebarGroupLabel>
              )}
              <SidebarGroupContent>
                <SidebarMenu className="space-y-1">
                  {grp.items.map(navEintrag)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            )
            ));
            // 72-20: with a focus the usual groups move into the drawer "Alle Module" (closed by default).
            return fokusListe ? (
              <details ref={alleModuleKlappe} data-testid="alle-module" className="py-1">
                <summary className="cursor-pointer select-none text-xs font-medium text-sidebar-foreground/70 px-6 py-2 hover:text-white list-none flex items-center justify-between">
                  {t("Alle Module")}
                  <span className="text-sidebar-foreground/70 text-[10px]" aria-hidden="true">▸</span>
                </summary>
                {gruppen}
              </details>
            ) : gruppen;
            })()}
            {/* 72-01 A-13: Labor-Klappe (ausgeklappte Seitenleiste) — Details-
                Element, Standard zu; die Routen bleiben über die Palette
                (Strg+K) und direkte URLs erreichbar. */}
            {!collapsed && (() => {
              // 82-02: the filtered groups — a role without the Labor modules gets no drawer.
              const labor = sichtbareGruppen.find((g) => g.collapsible);
              if (!labor) return null;
              return (
                <details ref={laborKlappe} className="px-3 py-1">
                  <summary className="cursor-pointer select-none text-xs font-medium text-sidebar-foreground/70 px-3 py-2 hover:text-white list-none flex items-center justify-between">
                    {t(labor.label)}
                    <span className="text-sidebar-foreground/70 text-[10px]" aria-hidden="true">▸</span>
                  </summary>
                  <SidebarMenu className="space-y-1 mt-1">
                    {labor.items.map((item) => (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton asChild className={`group h-9 hover:bg-sidebar-accent transition-colors duration-200 rounded-md ${location.pathname === item.url ? 'bg-sidebar-accent' : ''}`}>
                          <Link to={item.url} aria-current={location.pathname === item.url ? "page" : undefined} className="relative flex items-center gap-3 px-3">
                            {location.pathname === item.url && <span aria-hidden="true" className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-brand" />}
                            <item.icon className={`w-5 h-5 shrink-0 transition-colors ${location.pathname === item.url ? 'text-white' : 'text-sidebar-foreground/70 group-hover:text-white'}`} />
                            <span className={`text-sm transition-colors ${location.pathname === item.url ? 'font-medium text-white' : 'text-sidebar-foreground group-hover:text-white'}`}>{t(item.title)}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                  <p className="px-4 pt-2 pb-1 text-[11px] leading-snug text-sidebar-foreground/70">
                    {t("Experimentelle Module — zeigen Visionen oder brauchen Zusatzdienste. Nicht Teil des Kernprodukts.")}
                  </p>
                </details>
              );
            })()}
            </nav>

          </SidebarContent>

          {/* 72-10 (N-05): office name from the letterhead setting instead of the
              placeholders "NC" / "BIT-Atelier User" / "Project Manager"; the dead
              language button is gone (DE | EN sits in the header). The settings
              gear stays reachable in the collapsed sidebar as well. */}
          <SidebarFooter className="border-t border-sidebar-border p-4">
            {collapsed ? (
              <div className="flex flex-col items-center gap-2">
                <div role="img" aria-label={buero.name} title={buero.name} data-testid="buero-initialen" className="w-9 h-9 bg-sidebar-accent border border-sidebar-border rounded-full flex items-center justify-center text-white font-medium text-sm">
                  <span aria-hidden="true">{buero.initialen}</span>
                </div>
                <Link to="/Settings?tab=office" aria-label={t("Einstellungen")} title={t("Einstellungen")} className="p-2 rounded-md hover:bg-sidebar-accent text-sidebar-foreground/70 hover:text-white transition-colors">
                  <Settings className="w-5 h-5" />
                </Link>
              </div>
            ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div aria-hidden="true" data-testid="buero-initialen" className="w-9 h-9 shrink-0 bg-sidebar-accent border border-sidebar-border rounded-full flex items-center justify-center text-white font-medium text-sm">
                  {buero.initialen}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-white text-sm truncate" data-testid="buero-name" title={buero.name}>{buero.name}</p>
                  <p className="text-xs text-sidebar-foreground/70 truncate" title={nutzerZeile}>{nutzerZeile}</p>
                </div>
              </div>
              <Link to="/Settings?tab=office" aria-label={t("Einstellungen")} title={t("Einstellungen")} className="shrink-0 p-2 rounded-md hover:bg-sidebar-accent text-sidebar-foreground/70 hover:text-white transition-colors">
                <Settings className="w-5 h-5" />
              </Link>
            </div>
            )}
          </SidebarFooter>
        </Sidebar>

        <div className="flex-1 flex flex-col relative min-w-0 min-h-0">
          {/* Global, always-visible current-project bar */}
          {/* The bar wraps instead of running out of the window (the shell cuts overflow): on phones always after the menu
              button and the project select, elsewhere whenever its parts need more than the width — storage status, office
              or cloud markers, or just a long page name beside a long status badge (1280 px with "Ausführungsplanung").
              The page name is not shortened first: in a wrapping row an item is cut only once it has a row to itself.
              The client name never causes the second row (see there). Reading and tab order follow the rows. */}
          <header className="relative z-30 min-h-14 bg-card border-b border-border px-4 lg:px-6 py-2 flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-2">
            <SidebarTrigger aria-label={t("Navigation umschalten")} className="md:hidden hover:bg-slate-100 h-11 w-11 shrink-0 rounded-lg transition-colors" />
            {/* Header room (HUELLE-05, re-measured after the merge added the snapshot
                button to the storage group): the visible label only from 1800 px — the
                select carries the same text as its accessible name at every width;
                the select narrows step by step instead of being squeezed; badge
                and Strg-K hint never wrap into two lines. The expanded sidebar
                leaves the header ~510 px at md and ~770 px at lg: the Strg-K hint
                shows from lg (Ctrl+K itself always works), breadcrumb and
                status badge from xl, client name from 1440 px. */}
            {/* Redesign 09.11.: breadcrumb "group / page" from navigation.js; from xl only, the header has no
                room below that (see the width notes here). The page h1 says the same at every width.
                The group joins from 1920 px, and never beside the storage status of the serverless edition: where room
                is short both parts were cut to stubs ("B. / Abw…"), and the page name alone says where one is. */}
            {brotkrume && (
              <nav aria-label={t("Standort")} data-testid="brotkrume" className="hidden xl:flex min-w-0 items-center gap-1.5 text-sm whitespace-nowrap">
                {!SERVERLOS && <span className="hidden min-[1920px]:inline text-muted-foreground">{t(brotkrume.gruppe)} <span aria-hidden="true">/</span></span>}
                <span className="font-medium text-foreground truncate" title={t(brotkrume.seite)} aria-current="page">{t(brotkrume.seite)}</span>
              </nav>
            )}
            {/* [&>span]:block + truncate: the select's own line-clamp sets display -webkit-box, which cuts a
                nowrap line hard, without an ellipsis. A long name must not squeeze the arrow either.
                data-help: ButtonHelp takes title off every button, this is the text it shows (full project name).
                3.25rem = menu button (44 px) + gap (8 px), so both fill the first row on phones. */}
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger aria-label={t("Aktuelles Projekt")} aria-describedby={projektHinweise} data-help={project?.name} className="h-9 w-[calc(100%-3.25rem)] grow sm:w-[180px] lg:w-[240px] xl:w-[260px] xl:grow-0 2xl:w-[300px] font-medium [&>span]:block [&>span]:truncate [&>svg]:shrink-0">
                <SelectValue placeholder={t("Projekt wählen…")} />
              </SelectTrigger>
              <SelectContent>
                {projects.length === 0 && <div className="px-2 py-1.5 text-sm text-slate-400">{t("Keine Projekte")}</div>}
                {/* 72-07: recently opened first; every project appears once (unique Select values). */}
                {zuletzt.length > 0 ? (
                  <>
                    <SelectGroup data-testid="zuletzt-gruppe">
                      <SelectLabel>{t("Zuletzt geöffnet")}</SelectLabel>
                      {zuletzt.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectGroup>
                    <SelectSeparator />
                    <SelectGroup>
                      <SelectLabel>{t("Weitere Projekte")}</SelectLabel>
                      {weitereProjekte.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectGroup>
                  </>
                ) : projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* The status badge below shows from 1280 px only (at 1024 px it pushed the right group out of the window).
                72-10 had made it visible 640-767 px as well (sm:max-md), but that
                variant was dead from 101-05 until 112-01 (Tailwind dropped every max-* variant while the ws screen was an object).
                Reviving it overflowed the header at 700 px next to the extended user switcher (phase 110), so 112-01 removed it;
                portfolio-112-01.spec.js checks 700 px without overflow. */}
            {/* 72-10: a page that spans all projects says so next to the select —
                the select alone suggests every page works on the chosen project.
                Visible only from the width where the header still has room
                (≈120 px chip from 1440 px); below that the right group (Strg K,
                storage status, feedback, theme) is squeezed. Screen readers get
                the hint through aria-describedby at every width. */}
            {portfolio && (
              <span id="projekt-umfang" className="hidden min-[1440px]:inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-sky-300 bg-sky-50 px-1.5 text-[10px] leading-4 font-medium text-sky-800 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
                {t("Portfolio – alle Projekte")}
              </span>
            )}
            {/* Sprachumschalter DE | EN */}
            <div role="group" aria-label={t("Sprache")} className="flex items-center rounded-md border border-input overflow-hidden shrink-0 max-sm:mr-auto">
              {Object.keys(LANGS).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  aria-label={LANGS[code]}
                  aria-pressed={lang === code}
                  className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    lang === code
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
            {project && (
              <Badge data-projekt-status className={`${statusInfo(project.status).color} hidden xl:inline-flex shrink-0 whitespace-nowrap`}>
                {statusInfo(project.status).label}
              </Badge>
            )}
            {/* The client name takes what is left of the row and never costs a second one. Its holder adds nothing to the
                row (basis 0, and -ml-3 takes back the 12 px gap). Inside, the name needs 108 px (12 px inset + 96 px of
                text): with less room it wraps behind the empty first item onto a second line of the holder, which the
                fixed height (20 px = one line) cuts off — so there is no stub either. overflow-clip, not hidden: a
                hidden box can still be scrolled, and the browser's page search would scroll the cut line into view.
                Screen readers still get the name.
                A plain minimum width on the name itself made the whole bar two rows at 1440 and 1536 px as soon as the
                status badge was longer than "Planung", or with the office marker.
                Shown from 1440 px (serverless, beside the storage status: 1800 px). */}
            {project?.client && (
              <span className={`hidden ${SERVERLOS ? "min-[1800px]:flex" : "min-[1440px]:flex"} -ml-3 h-5 min-w-0 flex-1 flex-wrap overflow-clip text-sm text-slate-400`}>
                <span aria-hidden="true" className="h-5 w-0" />
                <span title={project.client} className="min-w-[6.75rem] flex-1 truncate pl-3">· {project.client}</span>
              </span>
            )}
            {/* max-sm:contents: on phones the parts wrap one by one, the group as a whole is wider than the window. */}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-1 max-sm:contents">
              {/* 93-03: office mode on (host) or which paired device this is — at every width. */}
              <BueroKennung />
              {/* Sichtbarer Hinweis auf das Kürzel — eine Palette, die niemand
                  kennt, hilft niemandem. */}
              <button
                type="button"
                onClick={() => { setHilfeOffen(false); setPaletteOffen(true); }}
                title={t("Suche und Befehle")}
                aria-label={t("Suche und Befehle")}
                className="hidden lg:inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md border border-input px-2 py-1 text-xs text-muted-foreground hover:bg-muted transition-colors"
              >
                <Search className="w-3 h-3" />
                <kbd className="font-sans">Strg K</kbd>
              </button>
              {/* Nur in der lokalen Fassung: dort ist der Browser die einzige
                  Ablage, also muss sichtbar sein, ob gespeichert wurde (65-02). */}
              {SpeicherStatus && (
                <TeilFehlergrenze teil="SpeicherStatus" hinweis="Speicherstatus nicht verfügbar – neu laden">
                  <React.Suspense fallback={null}>
                    <SpeicherStatus hinweisZiel={hinweisZiel} />
                  </React.Suspense>
                </TeilFehlergrenze>
              )}
              {/* Nur im Cloud-Betrieb (57-02 Task 4): wer angemeldet ist und wie
                  man herauskommt. express/serverlos haben keinen echten Login —
                  dort bleibt die Kopfzeile unverändert. */}
              {DATENQUELLE === "supabase" && <NutzerKopf />}
              {/* 82-02: "Ansicht als …" — no sign-in, orders what is shown. */}
              <NutzerUmschalter />
              {/* 83-02: feedback in every build — mail or GitHub, sent by the user. */}
              <FeedbackDialog seite={location.pathname} />
              <ThemeToggle />
            </div>
          </header>

          {/* Slot for full-width notices under the header (storage warning,
              backup nudge — SpeicherStatus portals them in). A row of its own in
              the column, so <main> gets shorter instead of being covered. */}
          <div ref={setHinweisZiel} className="shrink-0" data-testid="huellen-hinweise" />

          {/* tabIndex -1: focus target of the skip link and of every route
              change (Seitenwechsel), not a tab stop of its own. */}
          <main id="hauptinhalt" role="main" tabIndex={-1} data-breite={seitenBreite(location.pathname)} className="flex-1 min-w-0 overflow-auto bg-background focus:outline-none">
            {/* 72-10 (N-06): tab title, focus and announcement on route changes,
                skip-link handling — for every route and every shell state.
                First in <main>: the "Weiter mit" bar stays directly before the
                legal footer (72-09 contract). */}
            <Seitenwechsel />
            {/* 92-01: update banner of the local app (renders nothing in cloud/serverless builds). */}
            <UpdateHinweis />
            {/* plan 2030 E1: current step of a running learning path */}
            <React.Suspense fallback={null}><LernpfadLeiste /></React.Suspense>
            <AbgleichSeitenkarte t={t} darfAendern={zugriff.darf("modell", "voll")} />
            {zustand === "inhalt" && children}
            {zustand === "laden" && <HuelleLaedt />}
            {zustand === "fehler" && <VerbindungsFehler fehler={fehler} onErneut={erneutLaden} />}
            {zustand === "leer" && <KeinProjekt />}
            {zustand === "gesperrt" && <KeinZugriff grund={gesperrtModul && cloudGesperrt(gesperrtModul, DATENQUELLE) ? "cloud" : "rolle"} />}

            {/* 72-09 (N-03): "Weiter mit …" after the page content, so no module
                ends in a dead end — also the ones whose files belong to Hermes.
                Only under a page: the shell states offer their own way on. */}
            {zustand === "inhalt" && (
              <WeiterMit
                pathname={location.pathname}
                labor={laborAktiv}
              />
            )}

            {/* Mandatory notices, reachable from all 22 protected routes
                (57-06 Task 1f). Inside <main> and NOT in the SidebarFooter:
                that one shrinks to the office initials and the gear when the
                sidebar is collapsed, and a mandatory notice must not disappear
                through an ordinary UI action. Only the link labels follow the
                UI language; the legal texts behind them stay as written. */}
            <footer className="border-t border-slate-200/70 dark:border-slate-800 px-4 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
              <Link to="/impressum" className="underline hover:text-slate-700 dark:hover:text-slate-200">
                {t("Impressum")}
              </Link>
              <span aria-hidden="true"> · </span>
              <Link to="/datenschutz" className="underline hover:text-slate-700 dark:hover:text-slate-200">
                {t("Datenschutz")}
              </Link>
              <span aria-hidden="true"> · </span>
              <Link to="/nutzungsbedingungen" className="underline hover:text-slate-700 dark:hover:text-slate-200">
                {t("Nutzungsbedingungen")}
              </Link>
              <span aria-hidden="true"> · </span>
              <Link to="/cookies" className="underline hover:text-slate-700 dark:hover:text-slate-200">
                {t("Cookies")}
              </Link>
              <span aria-hidden="true"> · </span>
              <Link to="/barrierefreiheit" className="underline hover:text-slate-700 dark:hover:text-slate-200">
                {t("Barrierefreiheit")}
              </Link>
              <span aria-hidden="true"> · </span>
              {/* 83-02: open source under MIT — the source is one click away. */}
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-700 dark:hover:text-slate-200">
                {t("Quellcode (MIT)")}
              </a>
            </footer>
          </main>

          {/* AI assistant button (72-10): opens AI Hub › KI-Chat. Not the "KI Tool"
              module — that one needs a local Python service. Hidden on the AI Hub
              itself, where it would only point at the page already open. */}
          {location.pathname !== "/AIDashboard" && (
            <div className="absolute bottom-6 right-6">
              <AssistentButton label={t("KI-Assistent")} onClick={() => navigate("/AIDashboard?tab=chat")} />
            </div>
          )}
        </div>
      </div>
      <ButtonHelp />
    </>
  );
}

export default function Layout({ children }) {
  return (
    <I18nProvider>
      <BestaetigungProvider>
        <SidebarProvider>
          <LayoutInner>{children}</LayoutInner>
        </SidebarProvider>
      </BestaetigungProvider>
    </I18nProvider>
  );
}