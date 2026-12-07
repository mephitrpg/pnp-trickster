import type { ComponentPropsWithoutRef } from "react";
import { InputNumber, type InputNumberProps } from "./InputNumber.tsx";
import "./InputNumber.css";

type InputSize = "small" | "medium";
type TextInputProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "size"> & { type?: Exclude<ComponentPropsWithoutRef<"input">["type"], "number">; size?: InputSize };
type NumberInputProps = Omit<InputNumberProps, "value"> & { type: "number"; value: number; size?: InputSize };

export type InputProps = TextInputProps | NumberInputProps;

export function Input(props: InputProps) {
  if (props.type === "number") {
    return <InputNumber {...(props as NumberInputProps)} />;
  }
  const { className, size, ...inputProps } = props as TextInputProps;
  return <span className={`number-stepper${size ? ` number-stepper-${size}` : ""}`}>
    <input {...inputProps} className={`number-stepper-text${className ? ` ${className}` : ""}`} />
  </span>;
}
