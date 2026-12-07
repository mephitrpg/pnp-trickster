import { useEffect, useRef, useState } from "react";
import { useLocalization } from "../../LocalizationProvider.tsx";
import "./InputNumber.css";

export type InputNumberProps = {
  value: number;
  min?: number;
  max?: number;
  step?: number | "any";
  "aria-label"?: string;
  disabled?: boolean;
  size?: "small" | "medium";
  onChange: (value: number) => void;
};

export function InputNumber({ value, min = 1, max, step = 1, "aria-label": ariaLabel, disabled, size, onChange }: InputNumberProps) {
  const { t } = useLocalization();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = () => {
    const next = Math.max(min, Math.min(max ?? Infinity, Number(input.current?.value) || min));
    setDraft(String(next));
    if (next !== value) onChange(next);
  };

  const increment = (direction: number) => {
    if (!input.current) return;
    if (step === "any") input.current.value = String((Number(input.current.value) || min) + direction);
    else input.current.stepUp(direction);
    commit();
  };

  return <span className={`number-stepper${size ? ` number-stepper-${size}` : ""}`}>
    <input ref={input} type="number" min={min} max={max} step={step} aria-label={ariaLabel} disabled={disabled} value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    <span className="number-stepper-controls">
      <button className="number-stepper-button number-stepper-up" type="button" disabled={disabled} aria-label={t.text("increaseValue")} onMouseDown={(event) => event.preventDefault()} onClick={() => increment(1)}>⌃</button>
      <button className="number-stepper-button number-stepper-down" type="button" disabled={disabled} aria-label={t.text("decreaseValue")} onMouseDown={(event) => event.preventDefault()} onClick={() => increment(-1)}>⌄</button>
    </span>
  </span>;
}
