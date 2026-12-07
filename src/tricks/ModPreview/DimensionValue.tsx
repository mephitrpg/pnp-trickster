import { useLocalization } from "../../LocalizationProvider";
import Tooltip from "../../components/Tooltip/Tooltip";
import { formatInchDecimal, formatInchFraction, formatRoundedCentimeters, formatRoundedMillimeters } from "./display-units";

export default function DimensionValue({ value, unit, fractional = false, display }: { value: number; unit: "in" | "mm"; fractional?: boolean; display?: string }) {
  const { locale } = useLocalization();
  const shown = display ?? (unit === "in" ? (fractional ? formatInchFraction(value, locale) : formatInchDecimal(value, locale)) : formatRoundedMillimeters(value, locale));
  const tooltip = unit === "in" ? `${formatInchFraction(value, locale)} in` : `${formatRoundedCentimeters(value / 10, locale)} cm`;
  return <Tooltip content={tooltip}>{shown}</Tooltip>;
}
