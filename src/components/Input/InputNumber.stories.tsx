import type { Meta, StoryObj } from "@storybook/react-vite";
import { InputNumber } from "./InputNumber.tsx";
import { LocalizationProvider } from "../../LocalizationProvider.tsx";

const meta = {
  component: InputNumber,
  title: "Components/Input",
  args: { value: 3, min: 1, max: 12, size: "medium", onChange: () => {} },
  argTypes: { size: { control: "select", options: ["small", "medium"] } },
  render: (args) => <LocalizationProvider locale="it-IT" route="card-printer"><div style={{ width: 220 }}><InputNumber {...args} /></div></LocalizationProvider>,
} satisfies Meta<typeof InputNumber>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Predefinito: Story = {};
export const NumericoSmall: Story = { name: "Numerico piccolo", args: { size: "small" } };
export const NumericoMedium: Story = { name: "Numerico medio", args: { size: "medium" } };
export const NumericoDisabilitato: Story = { name: "Numerico disabilitato", args: { disabled: true } };
export const ConMinimo: Story = { args: { value: 10, min: 10, max: 100 } };
