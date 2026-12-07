import { useLocalization } from "../../LocalizationProvider";
import { measuredPrintDimensions, type TtsMeasurement } from "./measurements";
import TtsDimensionsTable from "./TtsDimensionsTable";
import { DimensionsHeading } from "./DimensionsScale";

// Bounds remain inspectable even if the original asset is not in the folder.
export default function RuntimeBounds({ measurement, printAxes }: { measurement: TtsMeasurement; printAxes: boolean }) {
  const { t } = useLocalization();
  const units = printAxes ? measuredPrintDimensions(measurement, 1).units : [measurement.size.x, measurement.size.y, measurement.size.z];
  return <div className="mp-runtime-measurements">
    <DimensionsHeading><span className="mp-badge mp-measured-badge">{t("mpRuntimeAvailable")}</span></DimensionsHeading>
    <TtsDimensionsTable units={units} formula={t.text(printAxes ? "mpTtsMeasuredImageFormula" : "mpTtsMeasuredFormula")} />
    <p className="mp-note">{t("mpRuntimeDimensions")}</p>
  </div>;
}
