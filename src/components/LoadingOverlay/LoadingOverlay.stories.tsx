import type { Meta, StoryObj } from "@storybook/react-vite";
import { LoadingOverlay } from "./LoadingOverlay";

const meta = {
  component: LoadingOverlay,
  title: "Components/LoadingOverlay",
  args: { message: "Elaborazione in corso…", contained: true },
  decorators: [(Story) => <div style={{ position: "relative", width: 400, height: 220, border: "1px solid #39425f", borderRadius: 8 }}><Story /></div>],
} satisfies Meta<typeof LoadingOverlay>;
export default meta;
export const Contenuto: StoryObj<typeof meta> = {};
