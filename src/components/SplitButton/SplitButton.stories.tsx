import type { Meta, StoryObj } from "@storybook/react-vite";
import { SplitButton } from "./SplitButton";

const meta = {
  component: SplitButton,
  title: "Components/SplitButton",
  args: {
    children: "Salva",
    onClick: () => {},
    toggleLabel: "Altre opzioni di salvataggio",
    options: [
      { label: "Salva con nome", onClick: () => {} },
      { label: "Esporta una copia", onClick: () => {} },
      { label: "Opzione non disponibile", onClick: () => {}, disabled: true },
    ],
  },
  argTypes: {
    variant: { control: "select", options: ["primary", "secondary", "accent"] },
    size: { control: "select", options: ["medium", "small"] },
    wrapOptions: { control: "boolean" },
    menuAlign: { control: "select", options: ["left", "right", "arrow"] },
  },
} satisfies Meta<typeof SplitButton>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Primary: Story = {};
export const Secondary: Story = { args: { variant: "secondary" } };
export const Accent: Story = { args: { variant: "accent" } };
export const Small: Story = { args: { size: "small" } };
export const Disabled: Story = { args: { disabled: true } };

export const OpzioniSuPiuRighe: Story = { args: { wrapOptions: true } };


export const MenuAllineatoASinistra: Story = { args: { menuAlign: "left" } };


export const MenuAllineatoAllaFreccia: Story = { args: { menuAlign: "arrow" } };

