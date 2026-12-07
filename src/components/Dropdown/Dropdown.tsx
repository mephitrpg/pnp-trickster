import { useEffect, useId, useRef, useState } from "react";
import "../Input/InputNumber.css";

import "./Dropdown.css";

export type DropdownProps<T extends string | number = number> = {
  value: T;
  defaultValue: T | null;
  options: readonly T[];
  onChange: (value: T) => void;
  resetLabel?: string;
  reset?: "hide" | "show" | "auto";
  renderOption?: (value: T, index: number) => string;
  label?: string;
  readOnly?: boolean;
  disabled?: boolean;
  editable?: boolean;
  size?: "small" | "medium";
};

export default function Dropdown<T extends string | number = number>({ value, defaultValue, options: optionValues, onChange, resetLabel = "Reset value", reset = "hide", renderOption = String, label = "Valore", readOnly = false, disabled = false, editable = false, size = "medium" }: DropdownProps<T>) {
  const isEditable = editable && typeof value === "number";
  const blocked = readOnly || disabled;
  const displayValue = (next: T) => isEditable ? String(next) : renderOption(next, optionValues.indexOf(next));
  const selectedLabel = displayValue(value);
  const [draft, setDraft] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const options = useRef<HTMLUListElement>(null);
  const optionsId = useId();
  useEffect(() => setDraft(selectedLabel), [selectedLabel]);
  useEffect(() => setActiveIndex(-1), [optionValues]);
  useEffect(() => { if (blocked) setOpen(false); }, [blocked]);
  useEffect(() => {
    const list = options.current;
    const option = list?.children[activeIndex] as HTMLElement | undefined;
    if (open && list && option) {
      if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
      else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }, [open, activeIndex]);
  const showOptions = () => {
    if (blocked) return;
    setActiveIndex(optionValues.indexOf(value));
    setOpen(true);
  };
  const select = (nextValue: T) => {
    if (blocked) return;
    setDraft(displayValue(nextValue));
    onChange(nextValue);
    setOpen(false);
    input.current?.focus();
  };
  const update = (next: string) => {
    if (blocked || !isEditable) return;
    setDraft(next);
    const parsed = Number(next.replace(",", "."));
    if (next.trim() !== "" && Number.isFinite(parsed)) onChange(parsed as T);
  };
  const resetVisible = reset === "show" || (reset === "auto" && defaultValue !== null && value !== defaultValue);
  return <div className={`dpi-select${size === "small" ? " dpi-select-small" : ""}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setOpen(false);
      setDraft(selectedLabel);
    }
  }}>
    <div className={`dpi-select-field number-stepper number-stepper-${size}${open ? " is-open" : ""}`}>
      <input className="number-stepper-text dpi-select-input" ref={input} type="text" inputMode={isEditable ? "decimal" : undefined} disabled={disabled} readOnly={blocked || !isEditable} title={isEditable ? undefined : selectedLabel} role="combobox" aria-label={label} aria-readonly={blocked || !isEditable} aria-expanded={open} aria-controls={optionsId} aria-haspopup="listbox" aria-autocomplete="none"
        aria-activedescendant={open && activeIndex >= 0 ? `${optionsId}-${activeIndex}` : undefined}
        value={draft} onClick={() => { if (!isEditable) showOptions(); }} onChange={event => { update(event.target.value); setActiveIndex(-1); }} onKeyDown={event => {
          if (blocked) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) showOptions();
            else setActiveIndex(index => event.key === "ArrowDown" ? Math.min(index + 1, optionValues.length - 1) : index < 0 ? optionValues.length - 1 : Math.max(index - 1, 0));
          } else if (event.key === "Enter" && open) {
            event.preventDefault();
            if (activeIndex >= 0 && activeIndex < optionValues.length) select(optionValues[activeIndex]);
            else setOpen(false);
          } else if (!isEditable && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            showOptions();
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          } else if (event.key === "Tab") setOpen(false);
        }} />
      <button className="dpi-select-toggle" type="button" tabIndex={-1} disabled={blocked} aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={optionsId}
        onMouseDown={event => event.preventDefault()} onClick={() => { input.current?.focus(); if (open) setOpen(false); else showOptions(); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && <ul ref={options} id={optionsId} className="dpi-select-options" role="listbox" aria-label={label} onMouseDown={event => event.preventDefault()}>
        {optionValues.map((optionValue, index) => <li key={index} id={`${optionsId}-${index}`} role="option" aria-selected={index === optionValues.indexOf(value)}
          className={index === activeIndex ? "is-active" : undefined} onClick={event => { event.preventDefault(); select(optionValue); }}>{renderOption(optionValue, index)}</li>)}
      </ul>}
    </div>
    {resetVisible && <button className="dpi-select-reset" type="button" disabled={blocked || defaultValue === null} onClick={() => { if (defaultValue !== null) select(defaultValue); }} aria-label={resetLabel} title={resetLabel}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2.6 7.4" /><path d="M3 4v7h7" /></svg>
    </button>}
  </div>;
}
