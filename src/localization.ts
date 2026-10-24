import homeEn from "./pages/Home/lang/en.ts";
import homeIt from "./pages/Home/lang/it.ts";
import gamesEn from "./pages/GamesCompendium/lang/en.ts";
import gamesIt from "./pages/GamesCompendium/lang/it.ts";
import resourcesEn from "./pages/Resources/lang/en.ts";
import resourcesIt from "./pages/Resources/lang/it.ts";
import bookletEn from "./tricks/PdfBooklet/lang/en.ts";
import bookletIt from "./tricks/PdfBooklet/lang/it.ts";
import cardsEn from "./tricks/CardPrinter/lang/en.ts";
import cardsIt from "./tricks/CardPrinter/lang/it.ts";
import boardEn from "./tricks/BoardGenerator/lang/en.ts";
import boardIt from "./tricks/BoardGenerator/lang/it.ts";
import modEn from "./tricks/ModPreview/lang/en.ts";
import modIt from "./tricks/ModPreview/lang/it.ts";

export const locales = { "en-GB": "en", "it-IT": "it" } as const;
export type Locale = keyof typeof locales;
export type Route = "home" | "games-compendium" | "resources" | "pdf-booklet" | "card-printer" | "board-generator" | "mod-preview";
export type Location = { locale: Locale; route: Route };
export type TranslationValues = Record<string, string | number>;
export type Translator = (key: string, values?: TranslationValues) => string;
export const routes: Route[] = ["home", "games-compendium", "resources", "pdf-booklet", "card-printer", "board-generator", "mod-preview"];

const shared: Record<"en" | "it", Record<string, string>> = {
  en: {
    home: "Home", tools: "Tools", pages: "Pages", tricks: "Tricks",
    reset: "Reset tool", resetConfirm: "Delete the data saved for this tool?",
    sidebarTools: "Tools", sidebarLanguage: "Language",
    expandSidebar: "Expand sidebar", collapseSidebar: "Collapse sidebar", openMenu: "Open menu", closeMenu: "Close menu",
    processing: "Processing…", pdfBooklet: "PDF Booklet",
    cardPrinter: "Card Printer", boardGenerator: "Board Generator", gamesCompendium: "Good Games Compendium", resources: "Resources", brandHome: "Trickster home",
    previewPdf: "Preview PDF", pdfPreviewLabel: "PDF preview",
    pdfPreviewTitle: "Your printable sheet", pdfPreviewClose: "Close preview",
    pdfPreviewPrint: "Print", pdfPreviewDownload: "Download PDF",
    pdfPreviewPage: "Page", pdfPreviewError: "The PDF preview could not be created. Please try again."
  },
  it: {
    home: "Home", tools: "Strumenti", pages: "Pagine", tricks: "Trucchi",
    reset: "Reinizializza strumento", resetConfirm: "Vuoi eliminare i dati salvati per questo strumento?",
    sidebarTools: "Strumenti", sidebarLanguage: "Lingua",
    expandSidebar: "Espandi", collapseSidebar: "Comprimi", openMenu: "Apri menu", closeMenu: "Chiudi menu",
    processing: "Elaborazione in corso…", pdfBooklet: "PDF Booklet",
    cardPrinter: "Stampa carte", boardGenerator: "Generatore di Tavoliere", gamesCompendium: "Giochi Belli Riuniti", resources: "Risorse", brandHome: "Pagina iniziale di PnPTrickster",
    previewPdf: "Anteprima PDF", pdfPreviewLabel: "Anteprima PDF",
    pdfPreviewTitle: "Il tuo foglio stampabile", pdfPreviewClose: "Chiudi anteprima",
    pdfPreviewPrint: "Stampa", pdfPreviewDownload: "Scarica PDF",
    pdfPreviewPage: "Pagina", pdfPreviewError: "Non è stato possibile creare l’anteprima PDF. Riprova."
  }
};

const dictionaries: Record<Route, Record<"en" | "it", Record<string, string>>> = {
  home: { en: homeEn, it: homeIt },
  "games-compendium": { en: gamesEn, it: gamesIt },
  resources: { en: resourcesEn, it: resourcesIt },
  "pdf-booklet": { en: bookletEn, it: bookletIt },
  "card-printer": { en: cardsEn, it: cardsIt },
  "board-generator": { en: boardEn, it: boardIt },
  "mod-preview": { en: modEn, it: modIt }
};

export function normalizeLocation(hash: string): Location {
  const [locale, route] = hash.replace(/^#/, "").split("/");
  return {
    locale: locale in locales ? locale as Locale : "en-GB",
    route: routes.includes(route as Route) ? route as Route : "home"
  };
}

export function translate(locale: Locale, route: Route, key: string, values: TranslationValues = {}): string {
  const language = locales[locale] || "en";
  const message = dictionaries[route]?.[language]?.[key]
    ?? shared[language]?.[key]
    ?? dictionaries[route]?.en?.[key]
    ?? shared.en[key]
    ?? key;
  return String(message).replace(/\{(\w+)\}/g, (match, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : match);
}

let active: Location = { locale: "en-GB", route: "home" };
export function setActiveLocalization(location: Location) { active = location; }
export function tr(key: string, values?: TranslationValues) { return translate(active.locale, active.route, key, values); }
