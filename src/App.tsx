import { lazy, Suspense, useEffect, useState } from "react";
import Home from "./pages/Home/Home";
import GamesCompendium from "./pages/GamesCompendium/GamesCompendium";
import Resources from "./pages/Resources/Resources";
import BoardGenerator from "./tricks/BoardGenerator/BoardGenerator";
import { LocalizationProvider, useLocalization } from "./LocalizationProvider";
import { locales, normalizeLocation, setActiveLocalization, type Locale, type Location, type Route } from "./localization";

const PdfBooklet = lazy(() => import("./tricks/PdfBooklet/PdfBooklet"));
const CardPrinter = lazy(() => import("./tricks/CardPrinter/CardPrinter"));
const ModPreview = lazy(() => import("./tricks/ModPreview/ModPreview"));

const asset = (name: string) => `${import.meta.env.BASE_URL}assets/${name}`;
const SIDEBAR_STATE_KEY = "pnp-trickster-sidebar-collapsed";
function readLocation() {
  const location = normalizeLocation(window.location.hash);
  const canonical = `#${location.locale}/${location.route}`;
  if (window.location.hash !== canonical) window.history.replaceState(null, "", canonical);
  return location;
}

function CardIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.8"/></svg>;
}

function HomeIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10.5 8.5-7 8.5 7v9a1 1 0 0 1-1 1h-5.25v-6.25h-4.5v6.25H4.5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}

function Workspace({ route, locale }: { route: Route; locale: Locale }) {
  const { t } = useLocalization();
  const [boardLoaded, setBoardLoaded] = useState(route === "board-generator");
  useEffect(() => { if (route === "board-generator") setBoardLoaded(true); }, [route]);
  return <>
    <Suspense fallback={<div className="tool-page" role="status">{t("processing")}</div>}>
      {route === "pdf-booklet" ? <PdfBooklet /> : route === "card-printer" ? <CardPrinter key={locale} /> : route === "mod-preview" ? <ModPreview /> : route === "home" ? <Home /> : route === "games-compendium" ? <GamesCompendium /> : route === "resources" ? <Resources /> : null}
    </Suspense>
    {boardLoaded && <div className="board-generator-page" hidden={route !== "board-generator"}><BoardGenerator /></div>}
  </>;
}

function Shell({ location, onNavigate }: { location: Location; onNavigate: (route: Route, locale?: Locale) => void }) {
  const { locale, route, language, t } = useLocalization();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return window.localStorage.getItem(SIDEBAR_STATE_KEY) === "true"; }
    catch { return false; }
  });
  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try { window.localStorage.setItem(SIDEBAR_STATE_KEY, String(next)); } catch { /* Browser storage may be unavailable. */ }
  }
  function navigateFromMenu(nextRoute: Route) {
    setMobileMenuOpen(false);
    onNavigate(nextRoute);
  }
  return <div className={`shell${collapsed ? " sidebar-is-collapsed" : ""}${route === "board-generator" ? " board-generator-shell" : ""}`}>
    <aside className="sidebar" aria-label={t.text("sidebarTools")}>
      <div className="sidebar-header">
        <a className="brand" href={`#${locale}/home`} aria-label={t.text("brandHome")}
          onClick={() => navigateFromMenu("home")}>
          <span className="brand-mark"><img src={asset("trickster-icon.png")} alt="" /></span>
          <span>PnP Trickster</span>
        </a>
        <div className="sidebar-actions">
          <button className="sidebar-toggle desktop-sidebar-toggle" type="button" onClick={toggleSidebar}
            aria-label={t.text(collapsed ? "expandSidebar" : "collapseSidebar")}
            aria-expanded={!collapsed}
            data-tooltip={t.text(collapsed ? "expandSidebar" : "collapseSidebar")}><span aria-hidden="true">{collapsed ? ">" : "<"}</span></button>
          <div className="language-switcher" aria-label={t.text("sidebarLanguage")}>
            <button type="button" className={language === "it" ? "is-active" : ""}
              aria-pressed={language === "it"} onClick={() => onNavigate(route, "it-IT")}>IT</button>
            <button type="button" className={language === "en" ? "is-active" : ""}
              aria-pressed={language === "en"} onClick={() => onNavigate(route, "en-GB")}>EN</button>
          </div>
          <button className="sidebar-toggle mobile-menu-toggle" type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label={t.text(mobileMenuOpen ? "closeMenu" : "openMenu")}
            aria-controls="mobile-tool-menu" aria-expanded={mobileMenuOpen}><span aria-hidden="true">☰</span></button>
        </div>
      </div>
      <nav id="mobile-tool-menu" className={`tool-nav${mobileMenuOpen ? " is-open" : ""}`} aria-label={t.text("sidebarTools")}>
        <hr className="sidebar-divider" />
        <p className="sidebar-label">{t("pages")}</p>
        <p className="mobile-menu-label">{t("pages")}</p>
        <button type="button" className={`tool-link${route === "home" ? " is-active" : ""}`}
          aria-label={t.text("home")} data-tooltip={t.text("home")}
          onClick={() => navigateFromMenu("home")}><span className="tool-icon"><HomeIcon /></span><span>{t("home")}</span></button>
        <button type="button" className={`tool-link${route === "games-compendium" ? " is-active" : ""}`}
          aria-label={t.text("gamesCompendium")} data-tooltip={t.text("gamesCompendium")}
          onClick={() => navigateFromMenu("games-compendium")}><span className="tool-icon" aria-hidden="true">▧</span><span>{t("gamesCompendium")}</span></button>
        <button type="button" className={`tool-link${route === "resources" ? " is-active" : ""}`}
          aria-label={t.text("resources")} data-tooltip={t.text("resources")}
          onClick={() => navigateFromMenu("resources")}><span className="tool-icon" aria-hidden="true">↗</span><span>{t("resources")}</span></button>
        <hr className="sidebar-divider" />
        <p className="sidebar-label">{t("tricks")}</p>
        <p className="mobile-menu-label">{t("tricks")}</p>
        <button type="button" className={`tool-link${route === "pdf-booklet" ? " is-active" : ""}`}
          aria-label={t.text("pdfBooklet")} data-tooltip={t.text("pdfBooklet")}
          onClick={() => navigateFromMenu("pdf-booklet")}><span className="tool-icon" aria-hidden="true">▤</span><span>{t("pdfBooklet")}</span></button>
        <button type="button" className={`tool-link${route === "card-printer" ? " is-active" : ""}`}
          aria-label={t.text("cardPrinter")} data-tooltip={t.text("cardPrinter")}
          onClick={() => navigateFromMenu("card-printer")}><span className="tool-icon"><CardIcon /></span><span>{t("cardPrinter")}</span></button>
        <button type="button" className={`tool-link${route === "board-generator" ? " is-active" : ""}`}
          aria-label={t.text("boardGenerator")} data-tooltip={t.text("boardGenerator")}
          onClick={() => navigateFromMenu("board-generator")}><span className="tool-icon" aria-hidden="true">▦</span><span>{t("boardGenerator")}</span></button>
        <button type="button" className={`tool-link${route === "mod-preview" ? " is-active" : ""}`}
          aria-label="Mod Preview" data-tooltip="Mod Preview"
          onClick={() => navigateFromMenu("mod-preview")}><span className="tool-icon" aria-hidden="true">⬡</span><span>Mod Preview</span></button>
      </nav>
    </aside>
    <main className="workspace"><Workspace route={location.route} locale={location.locale} /></main>
  </div>;
}

export default function App() {
  const [location, setLocation] = useState(readLocation);
  useEffect(() => {
    const onHashChange = () => setLocation(readLocation());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  setActiveLocalization(location);
  document.documentElement.lang = locales[location.locale];
  function navigate(route: Route, locale: Locale = location.locale) {
    const next = `#${locale}/${route}`;
    if (window.location.hash !== next) window.location.hash = next;
  }
  return <LocalizationProvider locale={location.locale} route={location.route}>
    <Shell location={location} onNavigate={navigate} />
  </LocalizationProvider>;
}
