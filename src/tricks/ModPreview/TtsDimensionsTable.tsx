import { Fragment, type ReactNode } from "react";
import { useLocalization } from "../../LocalizationProvider";
import { Input } from "../../components/Input/Input";
import Tooltip from "../../components/Tooltip/Tooltip";
import Formula, { type FormulaGrid } from "./Formula";
import { DimensionsControls, useDimensionsScale, type DimensionsHeadingProps } from "./DimensionsScale";
import { formatInchDecimal, formatInchFraction, formatRoundedCentimeters, formatRoundedMillimeters } from "./display-units";

function EditableValue({ value, label, kind, onChange }: { value: number; label: string; kind: "scale" | "in" | "mm"; onChange: (value: number) => void }) {
  const { locale } = useLocalization();
  const format = (n: number) => kind === "mm" ? formatRoundedMillimeters(n, "en-US").replaceAll(",", "") : kind === "in" ? formatInchDecimal(n, "en-US").replaceAll(",", "") : String(Number(n.toPrecision(8)));
  const input = <Input type="number" size="small" min={0.001} step="any" aria-label={label} value={Number(format(value))} onChange={next => {
    if (Number.isFinite(next) && next > 0) onChange(next);
  }} />;
  if (kind === "scale") return input;
  const tooltip = kind === "in" ? `${formatInchFraction(value, locale)} in` : `${formatRoundedCentimeters(value / 10, locale)} cm`;
  return <Tooltip content={tooltip}>{input}</Tooltip>;
}

export default function TtsDimensionsTable({ units, formula, formulaGrids, formulaContent, axes = ["X", "Y", "Z"], slicerPercent, matchPrintSize }: { units: readonly (number | null)[]; formula: string; formulaGrids?: readonly FormulaGrid[]; formulaContent?: ReactNode; axes?: readonly string[]; slicerPercent?: readonly number[]; matchPrintSize?: DimensionsHeadingProps["matchPrintSize"] }) {
  const { t, locale } = useLocalization();
  const { scales, setAxis } = useDimensionsScale();
  const measurements = [
    { kind: "mm" as const, unit: t.text("mpTtsMillimeters"), factors: units.map(value => value === null ? null : value * 25.4 / 100), values: units.map((value, i) => value === null ? null : value * scales[i] * 25.4 / 100) },
    { kind: "in" as const, unit: t.text("mpTtsInches"), factors: units.map(value => value === null ? null : value / 100), values: units.map((value, i) => value === null ? null : value * scales[i] / 100) },
    { kind: "scale" as const, unit: "%", factors: scales.map(() => 1), values: scales },
  ];
  return <><div className="mp-table-wrap"><table className="mp-tts-measures"><thead><tr><th></th>{axes.map((axis, index) => <Fragment key={axis}><th>{axis}</th>{index < axes.length - 1 && <th className="mp-measure-separator" />}</Fragment>)}</tr></thead><tbody>
    {measurements.map(({ unit, values, factors, kind }, rowIndex) => <tr key={rowIndex} className={unit === "%" ? "mp-virtual-scale-row" : undefined}><th>{unit}</th>{axes.map((axis, index) => <Fragment key={axis}><td>{values[index] == null || !factors[index] ? "—" : <EditableValue value={values[index]!} label={`${unit === "%" ? t.text("mpVirtualScale") : unit} ${axis}`} kind={kind} onChange={value => setAxis(index, value / factors[index]!)} />}</td>{index < axes.length - 1 && <td className="mp-measure-separator">&times;</td>}</Fragment>)}</tr>)}
  </tbody></table></div><p className="mp-note mp-virtual-scale-note">{t("mpVirtualScaleNote")}</p>{slicerPercent && <div className="mp-table-wrap mp-slicer-result"><table className="mp-tts-measures"><tbody><tr><th>{t("mpPercent")}</th>{axes.map((axis, index) => <Fragment key={axis}><td><span className="mp-percent">{(slicerPercent[index] * scales[index] / 100).toLocaleString(locale, { maximumFractionDigits: 3 })}</span></td>{index < axes.length - 1 && <td className="mp-measure-separator">&times;</td>}</Fragment>)}</tr></tbody></table></div>}<DimensionsControls matchPrintSize={matchPrintSize} /><Formula formula={formula} grids={formulaGrids}><p className="mp-note">{t("mpCardFormulaScaleNote")}</p>{formulaContent}</Formula></>;
}
