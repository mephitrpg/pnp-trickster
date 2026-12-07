import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import DpiDropdown from "./DpiDropdown";

const meta = {
  component: DpiDropdown,
  title: "Components/DpiDropdown",
  args: { value: 150, defaultValue: 150, resetLabel: "Ripristina DPI", originalLabel: "Originale", estimatedLabel: "Stimato", onChange: () => {} },
  render: function Render(args) {
    const [, updateArgs] = useArgs();
    return <div style={{ width: 240 }}><DpiDropdown {...args} onChange={value => updateArgs({ value })} /></div>;
  },
} satisfies Meta<typeof DpiDropdown>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Originale: Story = {};
export const Modificato: Story = { args: { value: 300 } };
export const SenzaOriginale: Story = { args: { defaultValue: null } };
export const Originale300: Story = { args: { value: 300, defaultValue: 300 } };
export const Small: Story = { args: { size: "small" } };
