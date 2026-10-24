import { useState } from "react";
import { useLocalization } from "../../LocalizationProvider";
import { measuredPrintDimensions, type TtsMeasurement } from "./measurements";

// Bounds remain inspectable even if the original asset is not in the folder.
export default function RuntimeBounds({ measurement, printAxes }: { measurement: TtsMeasurement; printAxes: boolean }) {
  const { t, locale } = useLocalization();
  const [mmPerUnit, setMmPerUnit] = useState(25.4);
  const units = printAxes ? measuredPrintDimensions(measurement, 1).units : [measurement.size.x, measurement.size.y, measurement.size.z];
  const format = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 3 });
  return <div className="mp-runtime-measurements">
    <h3>{t("mpRuntimeTitle")}</h3><span className="mp-badge mp-measured-badge">{t("mpRuntimeAvailable")}</span>
    <div className="mp-table-wrap"><table><thead><tr><th>{t("mpAxis")}</th><th>{t("mpTtsUnits")}</th><th>mm</th><th>inch</th></tr></thead><tbody>
      {["X", "Y", "Z"].map((axis, i) => <tr key={axis}><th>{axis}</th><td>{format(units[i])}</td><td>{format(units[i] * mmPerUnit)}</td><td>{format(units[i] * mmPerUnit / 25.4)}</td></tr>)}
    </tbody></table></div>
    <p className="mp-note">{t("mpRuntimeDimensions")}</p>{printAxes && <p className="mp-note">{t("mpTokenAxes")}</p>}
    <label>{t("mpConversion")}<input type="number" min="0.001" step="any" value={mmPerUnit} onChange={event => { const value = event.target.valueAsNumber; if (value > 0 && Number.isFinite(value)) setMmPerUnit(value); }} /></label>
  </div>;
}
