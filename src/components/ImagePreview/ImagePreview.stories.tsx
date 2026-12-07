import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import ImagePreview from "./ImagePreview";

const meta = {
  component: ImagePreview,
  title: "Components/ImagePreview",
  args: { src: "/assets/trickster-hero.png", alt: "Illustrazione di Trickster", closeLabel: "Chiudi", onClose: () => {} },
  render: function Render(args) {
    const [open, setOpen] = useState(false);
    return <><button type="button" onClick={() => setOpen(true)}>Apri immagine</button>{open && <ImagePreview {...args} onClose={() => setOpen(false)} />}</>;
  },
} satisfies Meta<typeof ImagePreview>;
export default meta;
export const Predefinito: StoryObj<typeof meta> = {};
