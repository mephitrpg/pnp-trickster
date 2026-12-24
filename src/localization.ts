import homeEn from "./pages/Home/lang/en.ts";
import homeIt from "./pages/Home/lang/it.ts";
import gamesEn from "./pages/GamesCompendium/lang/en.ts";
import gamesIt from "./pages/GamesCompendium/lang/it.ts";
import resourcesEn from "./pages/Resources/lang/en.ts";
import resourcesIt from "./pages/Resources/lang/it.ts";
import bookletEn from "./tricks/PdfPrinter/lang/en.ts";
import bookletIt from "./tricks/PdfPrinter/lang/it.ts";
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
    processing: "Processing…", pdfBooklet: "PDF Printer",
    cardPrinter: "Card Printer", boardGenerator: "Board Generator", gamesCompendium: "Good Games Compendium", resources: "Resources", brandHome: "Trickster home",
    previewPdf: "Preview PDF", pdfPreviewLabel: "PDF preview",
    pdfPreviewTitle: "Your printable sheet", pdfPreviewClose: "Close preview",
    pdfPreviewPrint: "Print", pdfPreviewDownload: "Download PDF", pdfPreviewDownloadAction: "Download", pdfPreviewFormat: "Download format", pdfPreviewDownloadFormat: "Download {format}", pdfPreviewLayeredError: "Could not create the layered file. The selected page format may be too large.",
    pdfPreviewPage: "Page", pdfPreviewPageCount: "Page {page} of {total}", pdfPreviewError: "The PDF preview could not be created. Please try again.",
    pdfPreviewOffsetTitle: "Front/back alignment",
    pdfPreviewOffsetHint: "Shift the backs (PDF pages 2, 4, 6…) to compensate for a constant printer offset. The correction applies only when printing. Offsets are remembered in this browser.",
    pdfPreviewOffsetX: "Horizontal offset (mm)", pdfPreviewOffsetY: "Vertical offset (mm)",
    pdfPreviewOffsetDirections: "Looking at an even page in the preview: positive = right / down; negative = left / up. Page sizes stay the same; content moved beyond the edges is clipped.",
    pdfPreviewOffsetPrintHint: "Measure a test front/back print, then enter the opposite shift in the back’s orientation. Keep the same duplex/flip settings and print at 100% (actual size), without fit to page. Does not correct rotation or differences between sheets.",
    pdfPreviewOffsetApply: "Save offsets", pdfPreviewOffsetReset: "Reset offsets",
    pdfPreviewOffsetError: "The PDF could not be prepared for printing with the selected offsets. Try again or reset the offsets."
  },
  it: {
    home: "Home", tools: "Strumenti", pages: "Pagine", tricks: "Trucchi",
    reset: "Reinizializza strumento", resetConfirm: "Vuoi eliminare i dati salvati per questo strumento?",
    sidebarTools: "Strumenti", sidebarLanguage: "Lingua",
    expandSidebar: "Espandi", collapseSidebar: "Comprimi", openMenu: "Apri menu", closeMenu: "Chiudi menu",
    processing: "Elaborazione in corso…", pdfBooklet: "Stampa PDF",
    cardPrinter: "Stampa Carte", boardGenerator: "Generatore di Tavoliere", gamesCompendium: "Giochi Belli Riuniti", resources: "Risorse", brandHome: "Pagina iniziale di PnPTrickster",
    previewPdf: "Anteprima PDF", pdfPreviewLabel: "Anteprima PDF",
    pdfPreviewTitle: "Il tuo foglio stampabile", pdfPreviewClose: "Chiudi anteprima",
    pdfPreviewPrint: "Stampa", pdfPreviewDownload: "Scarica PDF", pdfPreviewDownloadAction: "Scarica", pdfPreviewFormat: "Formato da scaricare", pdfPreviewDownloadFormat: "Scarica {format}", pdfPreviewLayeredError: "Impossibile creare il file a livelli. Il formato pagina selezionato potrebbe essere troppo grande.",
    pdfPreviewPage: "Pagina", pdfPreviewPageCount: "Pagina {page} di {total}", pdfPreviewError: "Non è stato possibile creare l’anteprima PDF. Riprova.",
    pdfPreviewOffsetTitle: "Allineamento fronte/retro",
    pdfPreviewOffsetHint: "Sposta i retri (pagine PDF 2, 4, 6…) per compensare un disallineamento costante della stampante. La correzione vale solo per la stampa. Gli offset vengono ricordati in questo browser.",
    pdfPreviewOffsetX: "Offset orizzontale (mm)", pdfPreviewOffsetY: "Offset verticale (mm)",
    pdfPreviewOffsetDirections: "Guardando una pagina pari nell’anteprima: positivo = destra / basso; negativo = sinistra / alto. Il formato resta invariato; il contenuto spostato oltre i bordi viene tagliato.",
    pdfPreviewOffsetPrintHint: "Misura una stampa di prova fronte/retro e inserisci lo spostamento opposto, nell’orientamento del retro. Mantieni le stesse impostazioni duplex/ribaltamento e stampa al 100% (dimensioni effettive), senza adattare alla pagina. Non corregge rotazioni o differenze fra fogli.",
    pdfPreviewOffsetApply: "Salva offset", pdfPreviewOffsetReset: "Azzera offset",
    pdfPreviewOffsetError: "Non è stato possibile preparare il PDF per la stampa con gli offset selezionati. Riprova o azzera gli offset."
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
