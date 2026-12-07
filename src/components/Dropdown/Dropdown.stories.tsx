import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import { useState } from "react";
import Dropdown from "./Dropdown";

const meta = {
  component: Dropdown,
  title: "Components/Dropdown",
  args: { value: 150, defaultValue: 150, options: [150, 300, 600], resetLabel: "Ripristina valore", onChange: () => {} },
  argTypes: { editable: { control: "boolean" }, reset: { control: "select", options: ["hide", "show", "auto"] }, size: { control: "select", options: ["small", "medium"] } },
  render: function Render(args) {
    const [, updateArgs] = useArgs();
    return <div style={{ width: 240 }}><Dropdown {...args} onChange={(value) => updateArgs({ value })} /></div>;
  },
} satisfies Meta<typeof Dropdown>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Medium: Story = {};
export const Small: Story = { args: { size: "small" } };
export const Modificato: Story = { args: { value: 300 } };
export const SenzaOriginale: Story = { args: { defaultValue: null } };
export const ResetAuto: Story = { args: { value: 300, reset: "auto", defaultValue: 150 } };
export const ResetVisibile: Story = { args: { reset: "show" } };
export const Editable: Story = { args: { editable: true } };
export const RenderCustomOptions: Story = { args: { renderOption: (value, index) => `${index + 1}. Valore ${value}` } };
export const Disabilitato: Story = { args: { disabled: true } };
export const OpzioniTestuali: Story = {
  render: function Render() {
    const [value, setValue] = useState<"single" | "auto" | "vertical">("single");
    return <div style={{ width: 240 }}><Dropdown<"single" | "auto" | "vertical"> value={value} defaultValue="single" options={["single", "auto", "vertical"]}
      label="Contenuto del PDF" onChange={setValue} reset="auto" resetLabel="Ripristina valore"
      renderOption={option => ({ single: "Pagine singole", auto: "Riconosci pagine singole e doppie", vertical: "Dividi sinistra / destra" })[option]} /></div>;
  }
};
