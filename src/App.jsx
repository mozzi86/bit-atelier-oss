import React from 'react';
import { MotionConfig } from 'framer-motion';
import { Toaster } from "@core/components/ui/toaster"
import UpdateHinweis from './demo/UpdateHinweis.jsx';
// 93-10: a double-clicked .bitproj — the local edition arrives with ?import=<token>, the desktop client
// asks its shell. Lazy: the preview dialog pulls the import/export dialogs, which the first paint never needs.
const DateiOeffnenEmpfang = React.lazy(() => import('./components/dateiOeffnen/DateiOeffnenEmpfang.jsx'));
// Captured once at page load: the route "/" redirects to /Dashboard and drops the query string before the
// lazy receiver has mounted.
const START_SUCHE = typeof window !== 'undefined' ? window.location.search : '';
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@core/lib/query-client'
import { BrowserRouter, HashRouter, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import { SERVERLOS, DATENQUELLE } from '@core/lib/umgebung';
import { istOeffentlicherWeg } from '@core/lib/oeffentlicheWege';

// Hash routing wherever there is no server to route (the client build lokal,
// served from a sub-path such as /app/ and inside the Tauri shell): a static
// host has no SPA fallback for sub-paths, deep links would otherwise be 404.
const Router = SERVERLOS ? HashRouter : BrowserRouter;
import PageNotFound from '@core/lib/PageNotFound';
import { ModulFehlergrenze, TeilFehlergrenze } from '@core/components/ModulFehlergrenze';
import Layout from '@/Layout';
import { AuthProvider, useAuth } from '@core/lib/AuthContext';
import { ProjectProvider } from '@core/lib/ProjectContext';
import { ZugriffProvider, useZugriff } from '@core/lib/ZugriffContext.jsx';
import { ladeZugriffsdaten, verborgeneExportBereiche } from '@/lib/zugriffLader.js';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import Seitenwechsel from '@/components/Seitenwechsel';
import { useI18n } from '@core/lib/i18n';
import BueroTor from '@/components/buero/BueroTor.jsx';

// Route-level code splitting (Phase 65-01). Every page is a lazy chunk so the
// first paint only carries the shell: React, the router, the layout and the
// active page. Before this, one static import graph pulled maplibre (285 KB
// gz), three (131 KB), recharts (115 KB) and the web-ifc schema tables into the
// entry chunk — ~2,1 MB gz before anything was visible.
// Layout and PageNotFound stay static: they are needed on every route, so
// lazy-loading them would only add a second round trip.
const Dashboard = React.lazy(() => import('./pages/Dashboard'));
const Projects = React.lazy(() => import('./pages/Projects'));
const BitAegis = React.lazy(() => import('@pdf/pages/BitAegis'));
const AddressBook = React.lazy(() => import('./pages/AddressBook'));
const Finance = React.lazy(() => import('./pages/Finance'));
const ComplexDesigner = React.lazy(() => import('@designer/pages/ComplexDesigner'));
const BimViewer = React.lazy(() => import('@ifc/pages/BimViewer'));
// 72-01 A-13: EnergyAnalysis (Platzhalterseite) ist nicht mehr routbar —
// /EnergyAnalysis leitet auf /ComplexDesigner?tab=energie um.
const InvestmentPlatform = React.lazy(() => import('./pages/InvestmentPlatform'));
const AIDashboard = React.lazy(() => import('./pages/AIDashboard'));
const KiTool = React.lazy(() => import('./pages/KiTool'));
const RealEstateFeasibility = React.lazy(() => import('./pages/RealEstateFeasibility'));
const AtelierDeveloper = React.lazy(() => import('./pages/AtelierDeveloper'));
const SiteControl = React.lazy(() => import('./pages/SiteControl'));
const AVA = React.lazy(() => import('@ava/pages/AVA'));
const Reports = React.lazy(() => import('./pages/Reports'));
// Phase 88: detailed design & site (plan list, openings, sampling, H&S).
const Werkplanung = React.lazy(() => import('./pages/Werkplanung'));
// 23.12.2026: all plans of the project with their formats.
const Plaene = React.lazy(() => import('./pages/Plaene'));
// NAV-PLAN 2026-10-13: site diary page split off Werkplanung (station 8).
const Baustelle = React.lazy(() => import('./pages/Baustelle'));
const ModelVersions = React.lazy(() => import('@ifc/pages/ModelVersions'));
// 106-10: review workplace (change log, release, command library) - a lazy chunk like every page.
const Modellfreigabe = React.lazy(() => import('./pages/Modellfreigabe'));
const ModelCheck = React.lazy(() => import('@ifc/pages/ModelCheck'));
const IfcViewer = React.lazy(() => import('@ifc/pages/IfcViewer'));
const PlanSketchStudio = React.lazy(() => import('@designer/pages/PlanSketchStudio'));
// Phase 79: office books (menu group "Büro").
const Accounting = React.lazy(() => import('./pages/Accounting'));
// Phase 80: personnel and the one settings page (menu group "Büro").
const People = React.lazy(() => import('./pages/People'));
const Settings = React.lazy(() => import('./pages/Settings'));
// Phase 81: time, fees and controlling (menu group "Zeit & Honorar").
const TimeTracking = React.lazy(() => import('./pages/TimeTracking'));
const Fees = React.lazy(() => import('./pages/Fees'));
const Controlling = React.lazy(() => import('./pages/Controlling'));
const Deadlines = React.lazy(() => import('./pages/Deadlines'));
const Absences = React.lazy(() => import('./pages/Absences'));
const Correspondence = React.lazy(() => import('./pages/Correspondence'));
// Login + password reset (57-02 Task 4) — @core pages, lazy like every route.
const Anmeldung = React.lazy(() => import('@core/pages/Anmeldung'));
const PasswortZuruecksetzen = React.lazy(() => import('@core/pages/PasswortZuruecksetzen'));
// 110-06: invitation by link (code → own e-mail + password or Google → access to one project).
const Einladung = React.lazy(() => import('@core/pages/Einladung'));
// Access request with manual approval (83-02) — public, like the login.
const Registrieren = React.lazy(() => import('@core/pages/Registrieren'));
// Legal pages (57-06 Task 1). Public, sessionless, in every build mode.
const Impressum = React.lazy(() => import('@core/pages/Impressum'));
const Datenschutz = React.lazy(() => import('@core/pages/Datenschutz'));
const Nutzungsbedingungen = React.lazy(() => import('@core/pages/Nutzungsbedingungen'));
const Rueckerstattung = React.lazy(() => import('@core/pages/Rueckerstattung'));
const Cookies = React.lazy(() => import('@core/pages/Cookies'));
const Barrierefreiheit = React.lazy(() => import('@core/pages/Barrierefreiheit'));
// Bidder portal (74-01 Task 14): the whole app for external roles in the cloud build.
const BieterPortal = React.lazy(() => import('./pages/BieterPortal'));
// Client portal (110-02): the whole app for the role bauherr in the cloud build.
const BauherrPortal = React.lazy(() => import('./pages/BauherrPortal'));
// Office side of the client portal (110-03): releases, preview, invitation, feedback.
const Bauherrenzugang = React.lazy(() => import('./pages/Bauherrenzugang'));

// Routes that render outside the auth gate: the list lives in @core so a unit
// test can check that every entry also has a <Route> below (57-06 Task 8).
// Add page imports here

/**
 * Redirect that keeps the query string (E-01: German route aliases such as
 * /Buchhaltung → /Accounting). A plain <Navigate to="/Accounting"> would drop
 * ?tab=… and ?neu=…, so a German deep link would land on the default tab.
 * Phases 80–82 reuse it for their aliases.
 * @param {{ to: string }} props target path without query
 */
function UmleitungMitSuche({ to }) {
  const location = useLocation();
  return <Navigate to={to + location.search} replace />;
}

/**
 * Loading spinner, one visual for a slow login and a slow network.
 * `bereich="seite"` (default) covers the viewport: auth is resolving or a
 * legal page loads, and there is no shell yet. `bereich="inhalt"` is the
 * Suspense fallback inside the Layout (72-12, N-09): it sits in the content
 * area, so sidebar and header stay usable while a route chunk is on the wire.
 * A fixed overlay there used to block them.
 * The spinner avoids border-slate-200: index.css remaps that class to
 * #1e293b under .dark for all four sides, which hid the spinning top edge.
 * @param {{ bereich?: "seite" | "inhalt" }} props
 */
function Ladeanzeige({ bereich = "seite" }) {
  // Outside the Layout there is no I18nProvider yet; useI18n() then falls back
  // to the German key, inside it the text follows the chosen language.
  const { t } = useI18n();
  const lage = bereich === "inhalt" ? "min-h-[50vh]" : "fixed inset-0";
  return (
    <div role="status" aria-live="polite" className={`${lage} flex items-center justify-center`}>
      <div aria-hidden="true" className="w-8 h-8 border-4 border-black/10 border-t-slate-800 dark:border-white/15 dark:border-t-slate-100 rounded-full animate-spin"></div>
      <span className="sr-only">{t("Wird geladen …")}</span>
    </div>
  );
}

/**
 * The protected app (sidebar + routes). Split out of AuthenticatedApp so the
 * supabase gate can render the login routes as SIBLINGS of it — outside the
 * gate — while express/serverlos keep rendering everything unconditionally.
 */
const HauptApp = () => {
  const location = useLocation();
  return (
  <Layout>
    {/* 70-07 (register no. 76): one boundary per route, INSIDE the layout so the
        sidebar survives a crashed page; keyed by path so navigating resets it.
        It also catches a chunk that no longer exists after a deploy (lazy import). */}
    <ModulFehlergrenze key={location.pathname} pfad={location.pathname} sichern={SERVERLOS ? projektSichern : null}>
    <React.Suspense fallback={<Ladeanzeige bereich="inhalt" />}>
    <Routes>
    {/* 72-10 (N-06): the index route redirects instead of rendering the
        overview a second time, so the menu entry is marked current and the
        tab title names the page. Pattern of /EnergyAnalysis below. */}
    <Route path="/" element={<Navigate to="/Dashboard" replace />} />
    <Route path="/Dashboard" element={<Dashboard />} />
    <Route path="/Projects" element={<Projects />} />
    <Route path="/BitAegis" element={<BitAegis />} />
    <Route path="/AddressBook" element={<AddressBook />} />
    <Route path="/Finance" element={<Finance />} />
    <Route path="/ComplexDesigner" element={<ComplexDesigner />} />
    <Route path="/BimViewer" element={<BimViewer />} />
    {/* 72-01 A-13 (Befund N-08): /EnergyAnalysis bleibt erreichbar, leitet
        aber auf den echten Rechner um — den Designer-Reiter „Energie".
        Die Platzhalterseite (rechnet nicht) ist nicht mehr navigierbar. */}
    <Route path="/EnergyAnalysis" element={<Navigate to="/ComplexDesigner?tab=energie" replace />} />
    <Route path="/InvestmentPlatform" element={<InvestmentPlatform />} />
    <Route path="/AIDashboard" element={<AIDashboard />} />
    <Route path="/KiTool" element={<KiTool />} />
    <Route path="/RealEstateFeasibility" element={<RealEstateFeasibility />} />
    <Route path="/AtelierDeveloper" element={<AtelierDeveloper />} />
    <Route path="/SiteControl" element={<SiteControl />} />
    <Route path="/AVA" element={<AVA />} />
    <Route path="/Reports" element={<Reports />} />
    <Route path="/Plaene" element={<Plaene />} />
    <Route path="/Werkplanung" element={<Werkplanung />} />
    <Route path="/Baustelle" element={<Baustelle />} />
    <Route path="/ModelVersions" element={<ModelVersions />} />
    <Route path="/Modellfreigabe" element={<Modellfreigabe />} />
    <Route path="/Bauherrenzugang" element={<Bauherrenzugang />} />
    <Route path="/ModelCheck" element={<ModelCheck />} />
    <Route path="/IfcViewer" element={<IfcViewer />} />
    <Route path="/SketchStudio" element={<PlanSketchStudio />} />
    <Route path="/Accounting" element={<Accounting />} />
    <Route path="/Buchhaltung" element={<UmleitungMitSuche to="/Accounting" />} />
    {/* Phase 80 (E-01): English routes, German aliases keep ?tab — /Einstellungen?tab=regeln
        lands on /Settings?tab=regeln and useTabParam normalises it to ?tab=rules. */}
    <Route path="/People" element={<People />} />
    <Route path="/Personal" element={<UmleitungMitSuche to="/People" />} />
    <Route path="/Settings" element={<Settings />} />
    <Route path="/Einstellungen" element={<UmleitungMitSuche to="/Settings" />} />
    {/* Phase 81 (E-01): English routes, German aliases keep ?tab —
        /Zeiterfassung?tab=freigabe lands on /TimeTracking?tab=approval. */}
    <Route path="/TimeTracking" element={<TimeTracking />} />
    <Route path="/Fees" element={<Fees />} />
    <Route path="/Controlling" element={<Controlling />} />
    <Route path="/Zeiterfassung" element={<UmleitungMitSuche to="/TimeTracking" />} />
    <Route path="/Honorar" element={<UmleitungMitSuche to="/Fees" />} />
    <Route path="/Auftrag" element={<UmleitungMitSuche to="/Fees" />} />
    <Route path="/Projektcontrolling" element={<UmleitungMitSuche to="/Controlling" />} />
    {/* Phase 82 (E-01): English routes, German aliases keep ?tab —
        /Schriftverkehr?tab=postbuch lands on /Correspondence?tab=register. */}
    <Route path="/Deadlines" element={<Deadlines />} />
    <Route path="/Absences" element={<Absences />} />
    <Route path="/Correspondence" element={<Correspondence />} />
    <Route path="/Fristen" element={<UmleitungMitSuche to="/Deadlines" />} />
    <Route path="/Abwesenheiten" element={<UmleitungMitSuche to="/Absences" />} />
    <Route path="/Schriftverkehr" element={<UmleitungMitSuche to="/Correspondence" />} />
    {/* Add your page Route elements here */}
    <Route path="*" element={<PageNotFound />} />
    </Routes>
    </React.Suspense>
    </ModulFehlergrenze>
  </Layout>
  );
};

/**
 * 70-07: saves the browser-held project as .bitproj from the error card (serverless builds only).
 * 112-01: imported on click — a static import pulled projektDatei → demoDb → demoIdb into the entry chunk of every
 * build (also server and cloud, where the browser database is never used). Why the import resolves in practice even when
 * a chunk load is what crashed the page: in the serverless build SpeicherStatus (header, mounted with the layout) imports
 * projektDatei statically, so the module is already in memory; should the import fail anyway, Fehlerkarte catches it and
 * shows "Sichern fehlgeschlagen" (ModulFehlergrenze.jsx).
 * R-BUERO-2: an emergency backup ({notsicherung: true}) — still possible after a FAILED rights load
 * (exportSicht.js "ladefehler"); a loaded role keeps its restriction.
 * @returns {Promise<string>} the offered file name (exportProjekt)
 */
const projektSichern = async () => (await import('@core/api/projektDatei')).exportProjekt(undefined, { notsicherung: true });

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, isAuthenticated, user } = useAuth();
  const location = useLocation();
  const zugriff = useZugriff();

  // Login and password reset live OUTSIDE the gate (57-02, review correction
  // #1): the recovery session only exists once /passwort-zuruecksetzen has
  // loaded from the mail link — a gate in front of it would never see it.
  // Rendered for every data path so the routes always resolve; the pages
  // themselves show a plain-text note when they are not on the cloud path.
  // Signed in but still on the login route (live review 18.09.2026, R-2):
  // signInWithPassword succeeded, the session was stored, yet nothing left
  // /anmeldung — the user sat on the login form forever. Send them home.
  if (DATENQUELLE === 'supabase' && isAuthenticated && location.pathname === '/anmeldung') {
    return <Navigate to="/" replace />;
  }
  // Imprint and privacy notice join this branch (57-06 Task 1d). They sit
  // BEFORE the loading check below on purpose: a legal notice that waits for a
  // session to resolve is a legal notice that vanishes exactly when something
  // is wrong. Signed-in users therefore also see them without the <Layout>
  // shell — one code path instead of two, and the page carries its own way
  // back. /zugang does NOT join here; that is Task 3.
  if (istOeffentlicherWeg(location.pathname)) {
    return (
      <>
      <ModulFehlergrenze key={location.pathname} pfad={location.pathname}>
      <React.Suspense fallback={<Ladeanzeige />}>
        <Routes>
          <Route path="/anmeldung" element={<Anmeldung />} />
          <Route path="/registrieren" element={<Registrieren />} />
          <Route path="/passwort-zuruecksetzen" element={<PasswortZuruecksetzen />} />
          <Route path="/einladung" element={<Einladung />} />
          <Route path="/impressum" element={<Impressum />} />
          <Route path="/datenschutz" element={<Datenschutz />} />
          <Route path="/nutzungsbedingungen" element={<Nutzungsbedingungen />} />
          <Route path="/rueckerstattung" element={<Rueckerstattung />} />
          <Route path="/cookies" element={<Cookies />} />
          <Route path="/barrierefreiheit" element={<Barrierefreiheit />} />
        </Routes>
      </React.Suspense>
      </ModulFehlergrenze>
      {/* 72-10 (N-06): tab title and skip-link handling for these pages, which
          render without the shell. Outside the boundary, whose key changes
          with every route: a remount would reset the change detection. */}
      <Seitenwechsel />
      </>
    );
  }

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return <Ladeanzeige />;
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Supabase gate (57-02): not signed in → the login page. The routes above
  // stay reachable; everything else needs a session. On express/serverlos
  // isAuthenticated is set by the me() load and this never blocks.
  if (DATENQUELLE === 'supabase' && !isAuthenticated) {
    return <Navigate to="/anmeldung" replace />;
  }

  // External roles (bidder/investor/gast, 74-01) never get the office shell:
  // every non-public path renders the bidder portal. The database is the real
  // boundary (0011) — this keeps the office modules from even asking.
  // `user.extern` is true only for an EXISTING membership with an external
  // role (rollen.js). Before migration 0006 the live schema allows only
  // admin/mitglied, so the portal cannot appear there; a user without any
  // membership keeps the office shell and its "no office assigned" message.
  if (DATENQUELLE === 'supabase' && user?.extern === true) {
    // 110-02: the client of a project gets their own portal, every other
    // external role the bidder portal.
    const bauherr = user?.role === 'bauherr';
    return (
      <ModulFehlergrenze key={bauherr ? 'bauherrportal' : 'bieterportal'} pfad={location.pathname}>
        <React.Suspense fallback={<Ladeanzeige />}>
          {bauherr ? <BauherrPortal /> : <BieterPortal />}
        </React.Suspense>
      </ModulFehlergrenze>
    );
  }

  // 110-03 "Ansicht als … Bauherr (Vorschau)" (local data paths only): the office
  // sees the active project as its client will — the same portal, the released
  // projections only (fuerBauherrSichtbar), no office shell, no office module.
  // Initial local rights load can finish after the projects. Do not mount a
  // protected page under the temporary owner fallback while restoring a role.
  if (zugriff.laedt) return <Ladeanzeige />;

  if (DATENQUELLE !== 'supabase' && zugriff.bauherrVorschau === true) {
    return (
      <ModulFehlergrenze key="bauherrvorschau" pfad={location.pathname}>
        <React.Suspense fallback={<Ladeanzeige />}>
          <BauherrPortal vorschau />
        </React.Suspense>
      </ModulFehlergrenze>
    );
  }

  return <HauptApp />;
};


function App() {
  // The demo shell (terms gate, demo header strip, usage log, feedback button)
  // wrapped this tree until 83-02. Feedback now lives in the Layout header of
  // every build (FeedbackDialog).
  const inhalt = (
    // React Router 7: navigations inside startTransition and relative splat paths are the
    // default now; the v6 `future` switches for both are gone (useTabParam.js relies on the first).
    <Router>
      <AuthenticatedApp />
    </Router>
  );
  // 72-12 (N-09): framer-motion animates from JavaScript, so the
  // prefers-reduced-motion rule in index.css cannot stop it. reducedMotion
  // "user" follows the system setting: transform and layout animations (the
  // slide-in of every page header) jump to their end state, fades remain.
  // Static import, deliberately: it puts the "motion" chunk (vite.config.js,
  // about 38 KB gzip) on the first round. Nearly every start route needs it
  // anyway; a lazy wrapper around <Routes> would instead hold every first page
  // chunk back until motion has arrived, one extra round trip.
  return (
    <MotionConfig reducedMotion="user">
    {/* 93-03: office mode — an unpaired LAN device gets the pairing page instead of the app;
        host and paired devices get the app plus the header marker (express build only). */}
    <BueroTor>
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        {/* 82-02: access (roles, "Ansicht als") before the project list — the
            project view filters the projects (AuthProvider > ZugriffProvider > ProjectProvider). */}
        <ZugriffProvider lade={ladeZugriffsdaten} exportBereiche={verborgeneExportBereiche}>
        <ProjectProvider>
          {inhalt}
          {/* Registers the service worker and shows the update strip of the
              serverless build; it positions itself fixed, so it needs no layout
              slot (70-01). */}
          {SERVERLOS && <UpdateHinweis />}
          {(SERVERLOS || (DATENQUELLE === 'express' && /[?&]import=/.test(START_SUCHE))) && (
            // 112-01 review: own boundary - this lazy part sits outside the route boundary (see TeilFehlergrenze).
            <TeilFehlergrenze teil="DateiOeffnenEmpfang" hinweis="Datei-Empfang nicht verfügbar – neu laden" className="fixed bottom-4 left-4 z-50">
              <React.Suspense fallback={null}><DateiOeffnenEmpfang suche={START_SUCHE} /></React.Suspense>
            </TeilFehlergrenze>
          )}
        </ProjectProvider>
        </ZugriffProvider>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
    </BueroTor>
    </MotionConfig>
  )
}

export default App
