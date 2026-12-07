import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "./Input.tsx";

const meta = {
  component: Input,
  title: "Components/Input",
  args: { type: "text", value: "", placeholder: "Scrivi qui", size: "medium", onChange: () => {} },
  argTypes: { size: { control: "select", options: ["small", "medium"] } },
  render: (args) => <div style={{ width: 260 }}><Input {...args} /></div>,
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Medium: Story = { args: { value: "Lorem ipsum" } };
export const Small: Story = { args: { value: "Lorem ipsum", size: "small" } };
export const Placeholder: Story = { args: { placeholder: "Write here" } };
export const Disabled: Story = { args: { disabled: true, value: "Disabled" } };
export const ReadOnly: Story = { args: { readOnly: true, value: "Read Only" } };
