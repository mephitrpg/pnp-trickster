import type { Meta, StoryObj } from "@storybook/react-vite";
import Tooltip from "./Tooltip";

const meta = {
  component: Tooltip,
  title: "Components/Tooltip",
  args: { children: "Passa qui con il mouse o usa Tab", content: "Informazioni aggiuntive" },
} satisfies Meta<typeof Tooltip>;
export default meta;
export const Predefinito: StoryObj<typeof meta> = {};
