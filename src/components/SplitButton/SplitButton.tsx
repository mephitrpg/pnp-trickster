import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode, KeyboardEvent } from "react";
import { Button } from "../Button/Button";
import "./SplitButton.css";

export type SplitButtonOption = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
};

export type SplitButtonProps = {
  children: ReactNode;
  onClick: () => void;
  options: readonly SplitButtonOption[];
  toggleLabel: string;
  variant?: "primary" | "secondary" | "accent";
  size?: "small" | "medium";
  disabled?: boolean;
  wrapOptions?: boolean;
  menuAlign?: "left" | "right" | "arrow";
  className?: string;
};

export function SplitButton({ children, onClick, options, toggleLabel, variant = "primary", size = "medium", disabled = false, wrapOptions = false, menuAlign = "left", className }: SplitButtonProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const hasOptions = options.some(option => !option.disabled);
  const isOpen = open && !disabled && hasOptions;
  useEffect(() => { if (disabled || !hasOptions) setOpen(false); }, [disabled, hasOptions]);

  const focusItem = (index: number) => {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
    if (items?.length) items[(index + items.length) % items.length].focus();
  };
  const openMenu = (last = false) => {
    if (disabled || !hasOptions) return;
    setOpen(true);
    requestAnimationFrame(() => focusItem(last ? -1 : 0));
  };
  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      rootRef.current?.querySelector<HTMLButtonElement>(".ui-split-button-toggle")?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      focusItem(event.key === "Home" ? 0 : event.key === "End" ? -1 : current + (event.key === "ArrowDown" ? 1 : -1));
    }
  };

  return <div ref={rootRef} className={`ui-split-button${menuAlign === "arrow" ? " ui-split-button--arrow" : ""}${className ? ` ${className}` : ""}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <Button className="ui-split-button-main" variant={variant} size={size} disabled={disabled} onClick={onClick}>{children}</Button>
    <Button className="ui-split-button-toggle" variant={variant} size={size} disabled={disabled || !hasOptions}
      aria-label={toggleLabel} aria-haspopup="menu" aria-expanded={isOpen} aria-controls={isOpen ? menuId : undefined}
      onClick={() => isOpen ? setOpen(false) : openMenu()} onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          openMenu(event.key === "ArrowUp");
        }
      }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </Button>
    {isOpen && <div ref={menuRef} id={menuId} className={`ui-split-button-menu${wrapOptions ? " ui-split-button-menu--wrap" : ""}${menuAlign === "left" ? " ui-split-button-menu--left" : menuAlign === "arrow" ? " ui-split-button-menu--arrow" : ""}`} role="menu" aria-label={toggleLabel} onKeyDown={handleMenuKeyDown}>
      {options.map((option, index) => <button key={index} type="button" role="menuitem" disabled={option.disabled} onClick={() => {
        setOpen(false);
        rootRef.current?.querySelector<HTMLButtonElement>(".ui-split-button-toggle")?.focus();
        option.onClick();
      }}>{option.label}</button>)}
    </div>}
  </div>;
}






