import { useState } from "react";
import ImagePreview from "../../components/ImagePreview/ImagePreview.tsx";
import { useLocalization } from "../../LocalizationProvider";
import "./styles.css";

const asset = (name: string) => import.meta.env.BASE_URL + "games-compendium/" + name;

function ReferenceImage({ name, alt, onOpen }: { name: string; alt: string; onOpen: (src: string, alt: string) => void }) {
  const src = asset("images/" + name);
  return <a className="compendium-reference-image" href={src} onClick={(event) => { event.preventDefault(); onOpen(src, alt); }}>
    <img src={src} alt={alt} loading="lazy" />
    <span>{alt}</span>
  </a>;
}

export default function GamesCompendium() {
  const { t } = useLocalization();
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  const openImage = (src: string, alt: string) => setLightbox({ src, alt });
  const closeImage = () => setLightbox(null);
  return <article className="compendium-page tool-page">
    <header className="compendium-header">
      <p className="eyebrow">{t("eyebrow")}</p>
      <h1>{t("title")}</h1>
      <div className="compendium-intro">
        <p>{t("intro1")}</p>
        <p>{t("intro2")}</p>
        <ul>
          {["componentCards", "componentDominoes", "componentShanghai", "componentJenga", "componentOther"].map((key) => <li key={key}>{t(key)}</li>)}
        </ul>
        {<p>{t("intro3")}</p>}
        <p>{t("introExamples")}</p>
        <ul>
          {["example1", "example2", "example3", "example4", "example5"].map((key) => <li key={key}>{t(key)}</li>)}
        </ul>
        <p>{t("intro4")}</p>
      </div>
    </header>
    <div className="compendium-content">
      <section className="compendium-section" aria-labelledby="book-of-games">
        <p className="eyebrow">{t("sectionEyebrow")}</p>
        <h2 id="book-of-games">{t("bookTitle")}</h2>
        <ul className="compendium-link-list">
          <li><a href="https://www.pergioco.net/astratti-download.html" target="_blank" rel="noreferrer">{t("abstractRules")}</a></li>
          <li><a href={asset("templates/abstract-games-rules-separator.psd")} download>{t("rulesSeparator")}</a><span className="compendium-file-type">PSD</span></li>
        </ul>
        <p>{t("bookStorage")}</p>
        <ReferenceImage name="ring-binder.jpg" alt={t.text("ringBinderAlt")} onOpen={openImage} />
      </section>

      <section className="compendium-section" aria-labelledby="the-board">
        <p className="eyebrow">{t("practicalGuide")}</p>
        <h2 id="the-board">{t("boardTitle")}</h2>
        <p>{t("boardFold")}</p>
        <ReferenceImage name="build-board.jpg" alt={t.text("buildBoardAlt")} onOpen={openImage} />
        <p>{t("boardProtection")}</p>
        <p>{t("boardChessPawns")}</p>
        <p>{t("boardChess")}</p>
        <ReferenceImage name="product-chess.jpg" alt={t.text("chessSetAlt")} onOpen={openImage} />
        <p>{t("lexibook")} <a href="https://www.amazon.com/Lexibook-Checkers-Backgammon-Chinese-Ladders/dp/B0C9M8QMLG" target="_blank" rel="noreferrer">Amazon.com</a> · <a href="https://www.amazon.it/Lexibook-Scacchi-Serpenti-delloca-Backgammon/dp/B08SBNNX8N" target="_blank" rel="noreferrer">Amazon.it</a></p>
        <ReferenceImage name="product-lexibook.jpg" alt={t.text("lexibookSetAlt")} onOpen={openImage} />
      </section>

      <section className="compendium-section" aria-labelledby="the-pieces">
        <p className="eyebrow">{t("practicalGuide")}</p>
        <h2 id="the-pieces">{t("piecesTitle")}</h2>
        <p>{t("piecesOtherSets")}</p>
        <p>{t("piecesReversi")}</p>
        <ReferenceImage name="product-reversi.jpg" alt={t.text("reversiSetAlt")} onOpen={openImage} />
        <p>{t("piecesDimensions")}</p>
        <p>{t("piecesHnefatafl")}</p>
        <p>{t("piecesLargeBoards")}</p>
        <p>{t("piecesDiy")}</p>
        <p>{t("piecesJureSet")}</p>
        <ul className="compendium-dragon-pieces">
          <li><a href={asset("Universal Chess full - circle.pdf")} target="_blank">{t("piecesDragonCircle")}</a></li>
          <li><a href={asset("Universal Chess full - square.pdf")} target="_blank">{t("piecesDragonSquare")}</a></li>
        </ul>
        <ReferenceImage name="hidetchi-jure-dragon.png" alt={t.text("piecesDragonImgAbstract")} onOpen={openImage} />
      </section>

      <section className="compendium-section compendium-cards-section" aria-labelledby="useful-links">
        <p className="eyebrow">{t("sectionEyebrow")}</p>
        <h2 id="book-of-games">{t("cardsTitle")}</h2>
        <p>{t("intro5")}</p>
      </section>

      <section className="compendium-section compendium-links-section" aria-labelledby="useful-links">
        <p className="eyebrow">{t("moreToExplore")}</p>
        <h2 id="useful-links">{t("linksTitle")}</h2>
        <ul className="compendium-link-list">
          <li><a href="https://www.pergioco.net" target="_blank" rel="noreferrer">IT · PerGioco</a></li>
          <li><a href="https://www.tavolando.net" target="_blank" rel="noreferrer">IT · Il fogliaccio degli astratti</a></li>
          <li><a href="https://www.abstractgames.org/archives.html" target="_blank" rel="noreferrer">EN · Abstract Games</a></li>
        </ul>
      </section>

    </div>
    {lightbox && <ImagePreview src={lightbox.src} alt={lightbox.alt} closeLabel={t.text("pdfPreviewClose")} onClose={closeImage} />}
  </article>;
}
