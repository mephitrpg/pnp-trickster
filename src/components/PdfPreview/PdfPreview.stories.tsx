import type { Meta, StoryObj } from "@storybook/react-vite";
import "./pdf-preview";

function PdfPreviewExample({ duplex = false }: { duplex?: boolean }) {
  const open = async () => {
    if (duplex) {
      const { PDFDocument, rgb } = await import("../../../vendor/pdf-lib.esm.min.js");
      const pdf = await PDFDocument.create();
      for (let number = 1; number <= 4; number++) {
        const page = pdf.addPage([595.28, 841.89]);
        page.drawRectangle({ x: 80, y: 80, width: 435.28, height: 681.89, borderWidth: 1, borderColor: rgb(0, 0, 0) });
        page.drawLine({ start: { x: 277.64, y: 420.945 }, end: { x: 317.64, y: 420.945 }, thickness: 1 });
        page.drawLine({ start: { x: 297.64, y: 400.945 }, end: { x: 297.64, y: 440.945 }, thickness: 1 });
        page.drawText(`${number % 2 ? "FRONT" : "BACK"} ${Math.ceil(number / 2)}`, { x: 245, y: 700, size: 18 });
      }
      await window.showPdfPreview(await pdf.save(), "duplex.pdf");
      return;
    }
    const response = await fetch("/board-generator/boards/quarto/quarto-A4-color.pdf");
    if (!response.ok) throw new Error("Impossibile caricare il PDF di esempio");
    await window.showPdfPreview(await response.arrayBuffer(), "quarto.pdf");
  };
  return <button className="action-button" type="button" onClick={open}>Apri anteprima PDF</button>;
}

const meta = { title: "Components/PdfPreview", component: PdfPreviewExample } satisfies Meta<typeof PdfPreviewExample>;
export default meta;
export const Predefinito: StoryObj<typeof meta> = {};
export const FronteRetro: StoryObj<typeof meta> = { args: { duplex: true } };
