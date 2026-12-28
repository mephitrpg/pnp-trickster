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
  live?: boolean;
  precision?: number;
  onFocus?: () => void;
  onBlur?: () => void;
  onChange: (value: number) => void;
};

export function InputNumber({ value, min = 1, max, step = 1, "aria-label": ariaLabel, disabled, size, live = true, precision, onFocus, onBlur, onChange }: InputNumberProps) {
  const { t } = useLocalization();
  const input = useRef<HTMLInputElement>(null);
  const pendingChange = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ value, onChange });
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { latest.current = { value, onChange }; }, [value, onChange]);
  useEffect(() => {
    cancelPendingChange();
    if (!live || document.activeElement !== input.current) setDraft(String(value));
  }, [value, live]);
  useEffect(() => () => cancelPendingChange(), []);

  function cancelPendingChange() {
    if (pendingChange.current !== null) {
      clearTimeout(pendingChange.current);
      pendingChange.current = null;
    }
  }

  const notifyChange = (next: number) => {
    cancelPendingChange();
    if (next === value) return;
    pendingChange.current = setTimeout(() => {
      pendingChange.current = null;
      if (next !== latest.current.value) latest.current.onChange(next);
    }, 300);
  };

  const commit = () => {
    const current = input.current?.valueAsNumber;
    const raw = Math.max(min, Math.min(max ?? Infinity, Number.isFinite(current) ? current : min));
    const next = precision === undefined ? raw : Number(raw.toFixed(precision));
    setDraft(String(next));
    notifyChange(next);
  };

  const increment = (direction: number) => {
    if (!input.current) return;
    if (step === "any") input.current.value = String((Number(input.current.value) || min) + direction);
    else input.current.stepUp(direction);
    commit();
  };

  return <span className={`number-stepper${size ? ` number-stepper-${size}` : ""}`}>
    <input ref={input} type="number" min={min} max={max} step={step} aria-label={ariaLabel} disabled={disabled} value={draft} onFocus={onFocus} onInput={(event) => {
      cancelPendingChange();
      const text = event.currentTarget.value, next = event.currentTarget.valueAsNumber;
      setDraft(text);
      if (live && text !== "" && Number.isFinite(next) && next >= min && next <= (max ?? Infinity)) notifyChange(next);
    }} onBlur={() => { commit(); onBlur?.(); }} onKeyDown={(event) => {
      if (event.key === "Enter") event.currentTarget.blur();
      else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        increment(event.key === "ArrowUp" ? 1 : -1);
      }
    }} />
    <span className="number-stepper-controls">
      <button className="number-stepper-button number-stepper-up" type="button" tabIndex={-1} disabled={disabled} aria-label={t.text("increaseValue")} onMouseDown={(event) => event.preventDefault()} onClick={() => increment(1)}>⌃</button>
      <button className="number-stepper-button number-stepper-down" type="button" tabIndex={-1} disabled={disabled} aria-label={t.text("decreaseValue")} onMouseDown={(event) => event.preventDefault()} onClick={() => increment(-1)}>⌄</button>
    </span>
  </span>;
}
