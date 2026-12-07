import type { ComponentPropsWithoutRef } from "react";
import "./Button.css";

type ButtonStyleProps = {
  variant?: "primary" | "secondary" | "accent" | "unstyled";
  size?: "medium" | "small";
};

export type ButtonProps = ButtonStyleProps & (
  | (ComponentPropsWithoutRef<"button"> & { as?: "button" })
  | (ComponentPropsWithoutRef<"a"> & { as: "a" })
);

export function Button({ variant = "primary", size = "medium", className, ...props }: ButtonProps) {
  const classes = variant === "unstyled" ? className : `ui-button ui-button--${variant} ui-button--${size}${className ? ` ${className}` : ""}`;
  if (props.as === "a") {
    const { as, ...linkProps } = props;
    return <a {...linkProps} className={classes} />;
  }
  const { as, type = "button", ...buttonProps } = props;
  return <button {...buttonProps} type={type} className={classes} />;
}
