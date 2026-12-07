import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Home from "./pages/Home/Home";
import GamesCompendium from "./pages/GamesCompendium/GamesCompendium";
import Resources from "./pages/Resources/Resources";
import BoardGenerator from "./tricks/BoardGenerator/BoardGenerator";
import { LocalizationProvider, useLocalization } from "./LocalizationProvider";
import { locales, normalizeLocation, setActiveLocalization, type Locale, type Location, type Route } from "./localization";
import { subscribeTrickMessages } from "./trick-messages";

const PdfPrinter = lazy(() => import("./tricks/PdfPrinter/PdfPrinter"));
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
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 18H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2"/><rect x="8" y="6" width="13" height="16" rx="2"/><path d="m14.5 10 3 4-3 4-3-4Z" fill="currentColor" stroke="none"/></svg>;
}

function HomeIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10.5 8.5-7 8.5 7v9a1 1 0 0 1-1 1h-5.25v-6.25h-4.5v6.25H4.5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}

function BoardIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h4v4H4zm8 0h4v4h-4zM8 8h4v4H8zm8 0h4v4h-4zM4 12h4v4H4zm8 0h4v4h-4zM8 16h4v4H8zm8 0h4v4h-4z" fill="currentColor"/><rect x="4" y="4" width="16" height="16" rx=".5" fill="none" stroke="currentColor" strokeWidth="1.8"/></svg>;
}

function PreviewIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>;
}

function Workspace({ route, locale }: { route: Route; locale: Locale }) {
  const { t } = useLocalization();
  const [boardLoaded, setBoardLoaded] = useState(route === "board-generator");
  const [cardPrinterLoaded, setCardPrinterLoaded] = useState(route === "card-printer");
  useEffect(() => { if (route === "board-generator") setBoardLoaded(true); }, [route]);
  useEffect(() => { if (route === "card-printer") setCardPrinterLoaded(true); }, [route]);
  useEffect(() => subscribeTrickMessages("card-printer", () => setCardPrinterLoaded(true)), []);
  return <>
    <Suspense fallback={<div className="tool-page" role="status">{t("processing")}</div>}>
      {route === "pdf-booklet" ? <PdfPrinter /> : route === "mod-preview" ? <ModPreview /> : route === "home" ? <Home /> : route === "games-compendium" ? <GamesCompendium /> : route === "resources" ? <Resources /> : null}
      {cardPrinterLoaded && <div hidden={route !== "card-printer"}><CardPrinter key={locale} /></div>}
    </Suspense>
    {boardLoaded && <div className="board-generator-page" hidden={route !== "board-generator"}><BoardGenerator /></div>}
  </>;
}

function Shell({ location, onNavigate }: { location: Location; onNavigate: (route: Route, locale?: Locale) => void }) {
  const { locale, route, language, t } = useLocalization();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navScrollRef = useRef<HTMLDivElement>(null);
  const [navScroll, setNavScroll] = useState({ up: false, down: false });
  const navScrollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  function stopNavScroll() {
    if (navScrollTimer.current !== null) clearInterval(navScrollTimer.current);
    navScrollTimer.current = null;
  }
  function startNavScroll(direction: number) {
    stopNavScroll();
    navScrollTimer.current = setInterval(() => {
      const nav = navScrollRef.current;
      if (!nav || (direction < 0 ? nav.scrollTop <= 0 : nav.scrollTop >= nav.scrollHeight - nav.clientHeight - 1)) {
        stopNavScroll();
        return;
      }
      nav.scrollBy(0, direction * 3);
    }, 16);
  }
  useEffect(() => () => stopNavScroll(), []);
  useEffect(() => {
    const nav = navScrollRef.current;
    if (!nav) return;
    const update = () => setNavScroll({ up: nav.scrollTop > 0, down: nav.scrollTop < nav.scrollHeight - nav.clientHeight - 1 });
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    Array.from(nav.children).forEach(child => observer.observe(child));
    nav.addEventListener("scroll", update);
    update();
    return () => { observer.disconnect(); nav.removeEventListener("scroll", update); };
  }, []);
  const [collapsed, setCollapsed] = useState(() => {
    try { return window.localStorage.getItem(SIDEBAR_STATE_KEY) === "true"; }
    catch { return false; }
  });
  const [sidebarTooltip, setSidebarTooltip] = useState<{ text: string; left: number; top: number } | null>(null);
  function showSidebarTooltip(target: EventTarget | null) {
    const button = target instanceof Element ? target.closest<HTMLElement>("[data-tooltip]") : null;
    if (!button || !window.matchMedia("(min-width: 681px)").matches || (!collapsed && button.classList.contains("tool-link"))) {
      setSidebarTooltip(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    setSidebarTooltip({ text: button.dataset.tooltip!, left: rect.right + 12, top: rect.top + rect.height / 2 });
  }
  useEffect(() => {
    const hideTooltip = () => setSidebarTooltip(null);
    window.addEventListener("resize", hideTooltip);
    window.addEventListener("scroll", hideTooltip, true);
    return () => {
      window.removeEventListener("resize", hideTooltip);
      window.removeEventListener("scroll", hideTooltip, true);
    };
  }, []);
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
    <aside className="sidebar" aria-label={t.text("sidebarTools")}
      onPointerOver={event => { if (event.pointerType === "mouse") showSidebarTooltip(event.target); }}
      onPointerLeave={() => setSidebarTooltip(null)}
      onFocus={event => showSidebarTooltip(event.target)}
      onBlur={() => setSidebarTooltip(null)}
      onClick={() => setSidebarTooltip(null)}
      onKeyDown={event => { if (event.key === "Escape") setSidebarTooltip(null); }}>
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
        <button className="sidebar-scroll-button" type="button" disabled={!navScroll.up} aria-label={language === "it" ? "Scorri menu verso l'alto" : "Scroll menu up"} onPointerEnter={event => { if (event.pointerType === "mouse") startNavScroll(-1); }} onPointerLeave={stopNavScroll} onClick={() => navScrollRef.current?.scrollBy({ top: -150, behavior: "smooth" })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6" /></svg></button>
        <hr className="sidebar-divider" />
        <div className="tool-nav-scroll" ref={navScrollRef}>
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
          onClick={() => navigateFromMenu("board-generator")}><span className="tool-icon"><BoardIcon /></span><span>{t("boardGenerator")}</span></button>
        <button type="button" className={`tool-link${route === "mod-preview" ? " is-active" : ""}`}
          aria-label="Mod Preview" data-tooltip="Mod Preview"
          onClick={() => navigateFromMenu("mod-preview")}><span className="tool-icon"><PreviewIcon /></span><span>Mod Preview</span></button>
        </div>
        <hr className="sidebar-divider" />
        <button className="sidebar-scroll-button" type="button" disabled={!navScroll.down} aria-label={language === "it" ? "Scorri menu verso il basso" : "Scroll menu down"} onPointerEnter={event => { if (event.pointerType === "mouse") startNavScroll(1); }} onPointerLeave={stopNavScroll} onClick={() => navScrollRef.current?.scrollBy({ top: 150, behavior: "smooth" })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 10 6 6 6-6" /></svg></button>
      </nav>
    </aside>
    {sidebarTooltip && createPortal(<div className="sidebar-tooltip" role="tooltip"
      style={{ left: sidebarTooltip.left, top: sidebarTooltip.top }}>{sidebarTooltip.text}</div>, document.body)}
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
