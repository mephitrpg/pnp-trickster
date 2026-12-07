import { useMemo } from "react";
import Dropdown, { type DropdownProps } from "../Dropdown/Dropdown";
import { normalizeDpi } from "../../utils/number";

export type DpiDropdownProps = Omit<DropdownProps, "options" | "renderOption" | "editable" | "reset" | "label"> & {
  originalLabel: string;
  estimatedLabel: string;
};

export default function DpiDropdown({ value, defaultValue, onChange, originalLabel, estimatedLabel, ...props }: DpiDropdownProps) {
  const originalValue = defaultValue === null ? null : Math.round(normalizeDpi(defaultValue));
  const options = useMemo(() => [
    ...(originalValue === null ? [] : [originalValue]),
    ...(originalValue === 300 ? [] : [300]),
  ], [originalValue]);

  return <Dropdown {...props} label="DPI" value={normalizeDpi(value)} defaultValue={originalValue} options={options}
    editable reset="auto"
    onChange={nextValue => { if (nextValue > 0) onChange(normalizeDpi(nextValue)); }}
    renderOption={optionValue => `${optionValue} - ${optionValue === originalValue ? originalLabel : estimatedLabel}`} />;
}
