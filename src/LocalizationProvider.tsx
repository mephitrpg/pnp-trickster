import { createContext, createElement, Fragment, useContext, useMemo, type ReactNode } from "react";
import { locales, translate, type Locale, type Route, type TranslationValues } from "./localization";

type LocalizedTranslator = ((key: string, values?: TranslationValues) => ReactNode) & {
  text: (key: string, values?: TranslationValues) => string;
};

type LocalizationContextValue = {
  locale: Locale;
  language: "en" | "it";
  route: Route;
  t: LocalizedTranslator;
};
const LocalizationContext = createContext<LocalizationContextValue | null>(null);

export function LocalizationProvider({ locale, route, children }: { locale: Locale; route: Route; children: ReactNode }) {
  const value = useMemo(() => {
    const text = (key: string, values?: TranslationValues) => translate(locale, route, key, values);
    const t = Object.assign((key: string, values?: TranslationValues): ReactNode => {
      const message = text(key, values);
      if (!/<\/?[a-z][^>]*>/i.test(message)) return message;
      const template = new DOMParser().parseFromString(message, "text/html");
      return <>{renderLocalizedNodes(template.body.childNodes)}</>;
    }, { text });
    return { locale, language: locales[locale], route, t };
  }, [locale, route]);
  return <LocalizationContext.Provider value={value}>{children}</LocalizationContext.Provider>;
}

export function useLocalization() {
  const context = useContext(LocalizationContext);
  if (!context) throw new Error("LocalizationProvider is missing");
  return context;
}

const inlineTags = new Set(["a", "b", "br", "code", "em", "i", "s", "small", "strong", "sub", "sup", "u"]);

function renderLocalizedNodes(nodes: NodeListOf<ChildNode>, prefix = "translation"): ReactNode[] {
  return Array.from(nodes, (node, index) => {
    const key = prefix + "-" + index;
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    const children = renderLocalizedNodes(element.childNodes, key);
    if (!inlineTags.has(tag)) return createElement(Fragment, { key }, ...children);
    if (tag === "br") return createElement("br", { key });
    if (tag === "a") {
      const href = element.getAttribute("href") ?? "";
      if (!/^(https?:|mailto:|\/(?!\/)|#)/i.test(href)) return createElement(Fragment, { key }, ...children);
      const target = element.getAttribute("target") === "_blank" ? "_blank" : undefined;
      return createElement("a", { key, href, target, rel: "noreferrer" }, ...children);
    }
    return createElement(tag, { key }, ...children);
  });
}
