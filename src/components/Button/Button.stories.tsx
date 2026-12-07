import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";

const meta = {
  component: Button,
  title: "Components/Button",
  args: { children: "Ricalcola" },
  argTypes: {
    variant: { control: "select", options: ["primary", "secondary", "accent"] },
    size: { control: "select", options: ["medium", "small"] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};
export const Secondary: Story = { args: { variant: "secondary" } };
export const Accent: Story = { args: { variant: "accent" } };
export const Small: Story = { args: { size: "small" } };
export const ScaricaPng: Story = { args: { as: "a", href: "data:image/png;base64,", download: "immagine.png", size: "small", variant: "secondary", children: "Scarica PNG" } };
export const AdattaDimensioni: Story = { args: { size: "small", variant: "secondary", children: "Adatta alle dimensioni di stampa" } };
export const RipristinaDimensioni: Story = { args: { size: "small", variant: "accent", children: "Ripristina dimensioni virtuali" } };
export const Disabled: Story = { args: { disabled: true } };
export const ImportaMisure: Story = { args: { variant: "secondary", children: "Importa misure TTS" } };
export const AbilitaMisureRuntime: Story = { args: { variant: "secondary", children: "Abilita misure runtime" } };
