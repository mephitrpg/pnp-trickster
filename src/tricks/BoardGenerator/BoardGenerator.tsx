import { useEffect, useRef, useState } from "react";
import { useLocalization } from "../../LocalizationProvider.js";
import { translate, type Locale } from "../../localization.js";
import BoardMarkup from "./BoardMarkup.js";
import { initializeBoardGenerator } from "./runtime.js";
import jsPdfUrl from "./vendor/jspdf.umd.min.js?url";

const imageBaseUrl = `${import.meta.env.BASE_URL}board-generator/`;

export default function BoardGenerator() {
  const { locale, t } = useLocalization();
  const localeRef = useRef<Locale>(locale);
  localeRef.current = locale;
  const [error, setError] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        window.boardGeneratorTranslate = (key, values) => translate(localeRef.current, "board-generator", key, values);
        (window as Window & { boardGeneratorBaseUrl?: string }).boardGeneratorBaseUrl = new URL(imageBaseUrl, document.baseURI).href;
        await import(/* @vite-ignore */ jsPdfUrl);
        if (cancelled) return;
        initializeBoardGenerator();
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, []);

  return <div className="board-generator" role="region" aria-label={t.text("boardGenerator")}>
    <BoardMarkup />
    {error && <p role="alert">{error}</p>}
  </div>;
}
