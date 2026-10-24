import { useLocalization } from "../../LocalizationProvider";

const hideawayProfiles = [
  { key: "youtube", href: "https://www.youtube.com/@PnPHideaway" },
  { key: "reddit", href: "https://www.reddit.com/r/printandplay/" },
  { key: "facebook", href: "https://www.facebook.com/groups/pnphideaway/" }
] as const;

export default function Resources() {
  const { t } = useLocalization();

  return <article className="resources-page">
    <header className="resources-header">
      <p className="eyebrow">{t("eyebrow")}</p>
      <h1>{t("title")}</h1>
      <p>{t("intro")}</p>
    </header>
    <section className="resources-card resources-hideaway" aria-labelledby="resources-hideaway-title">
      <img className="resources-preview" src={`${import.meta.env.BASE_URL}assets/pnp-hideaway-preview.jpg`} alt={t.text("hideawayPreviewAlt")} />
      <div className="resources-card-content">
        <p className="eyebrow">{t("hideawayEyebrow")}</p>
        <h2 id="resources-hideaway-title">{t("hideawayTitle")}</h2>
        <p className="resources-description">{t("hideawayDescription")}</p>
        <p className="resources-owner">{t("hideawayOwner")}</p>
        <nav className="resources-platform-links" aria-label={t.text("hideawayPlatforms")}>
          {hideawayProfiles.map(({ key, href }) => <a key={key} href={href} target="_blank" rel="noreferrer">
            {t(`${key}Title`)} <span aria-hidden="true">↗</span>
          </a>)}
        </nav>
      </div>
    </section>
    <a className="resources-card resources-github" href="https://github.com/mephitrpg/rpg-cards/" target="_blank" rel="noreferrer">
      <span className="resources-card-content">
        <p className="eyebrow">{t("githubEyebrow")}</p>
        <strong>{t("githubTitle")}</strong>
        <span className="resources-description">{t("githubDescription")}</span>
      </span>
      <span className="resources-link-arrow" aria-hidden="true">↗</span>
    </a>
  </article>;
}