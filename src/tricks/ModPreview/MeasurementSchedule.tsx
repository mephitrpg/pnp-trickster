import { useEffect, useState } from "react";
import { useLocalization } from "../../LocalizationProvider";
import { MEASUREMENT_INTERVAL_MS } from "./useAutomaticMeasurements";

export default function MeasurementSchedule({ measuring, nextReadAt, readingStartedAt }: { measuring: boolean; nextReadAt: number | null; readingStartedAt: number | null }) {
  const { t, locale } = useLocalization();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (nextReadAt === null && readingStartedAt === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [nextReadAt, readingStartedAt]);
  if (!measuring && nextReadAt === null) return null;
  const remaining = nextReadAt === null ? 0 : Math.max(0, Math.min(MEASUREMENT_INTERVAL_MS, nextReadAt - now));
  const seconds = measuring ? Math.floor(Math.max(0, now - (readingStartedAt ?? now)) / 1000) : Math.ceil(remaining / 1000);
  const time = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(seconds);
  const label = t.text(measuring ? "mpReadingElapsed" : "mpNextReading", { seconds: time });
  return <div className={`mp-measurement-schedule${measuring ? " is-reading" : ""}`}>
    <div className="mp-measurement-timing"><span className={`mp-measurement-spinner${measuring ? " is-active" : ""}`} aria-hidden="true" /><span>{label}</span></div>
  </div>;
}
