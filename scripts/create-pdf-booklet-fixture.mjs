import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, degrees, rgb } from "../vendor/pdf-lib.esm.min.js";

export const fixturePath = fileURLToPath(new URL("../mocks/pdf-booklet-multipagina.pdf", import.meta.url));
export const fixturePlan = [
  { parts: 1, direction: "vertical", title: "COPERTINA" },
  { parts: 2, direction: "vertical", title: "DOPPIA" },
  { parts: 3, direction: "vertical", title: "TRIPLA" },
  { parts: 1, direction: "vertical", title: "SINGOLA INTERNA" },
  { parts: 4, direction: "vertical", title: "QUADRUPLA" },
  { parts: 3, direction: "horizontal", title: "TRIPLA VERTICALE" },
  { parts: 2, direction: "horizontal", title: "DOPPIA VERTICALE" },
  { parts: 5, direction: "vertical", title: "QUINTUPLA" },
  { parts: 1, direction: "vertical", title: "RETROCOPERTINA" }
];

export async function createPdfBookletFixture({
  plan = fixturePlan,
  title = "PDFBooklet - test pagine singole e multiple",
  instructions = "In PDFBooklet scegli il riconoscimento automatico."
} = {}) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mm = 72 / 25.4;
  const total = plan.reduce((sum, entry) => sum + entry.parts, 0);
  const padded = Math.ceil(total / 4) * 4;
  const dark = rgb(0.13, 0.18, 0.29);
  const palette = [[0.86, 0.91, 1], [1, 0.9, 0.8], [0.83, 0.95, 0.87], [0.96, 0.85, 0.94], [1, 0.96, 0.77]];
  let readingPage = 1;

  for (const [sourceIndex, entry] of plan.entries()) {
    const width = (entry.pageWidth ?? 140) * mm, height = (entry.pageHeight ?? 200) * mm;
    const across = entry.direction === "vertical";
    const page = pdf.addPage([width * (across ? entry.parts : 1), height * (across ? 1 : entry.parts)]);
    for (let partIndex = 0; partIndex < entry.parts; partIndex++, readingPage++) {
      const x = across ? partIndex * width : 0;
      const y = across ? 0 : (entry.parts - partIndex - 1) * height;
      const text = (value, left, bottom, size = 12, font = regular, color = dark) =>
        page.drawText(value, { x: x + left, y: y + bottom, size, font, color });
      page.drawRectangle({ x, y, width, height, color: rgb(...palette[(readingPage - 1) % palette.length]) });
      page.drawRectangle({ x: x + 12, y: y + 12, width: width - 24, height: height - 24, borderColor: dark, borderWidth: 0.8 });
      page.drawRectangle({ x: x + 12, y: y + height - 52, width: width - 24, height: 40, color: dark });
      text(`PDF ${sourceIndex + 1} / ${plan.length}  -  ${entry.title}`, 23, height - 37, 11, bold, rgb(1, 1, 1));
      text("ALTO", 24, height - 80, 11, bold);
      const number = String(readingPage).padStart(2, "0");
      text(number, (width - bold.widthOfTextAtSize(number, 120)) / 2, height / 2, 120, bold);
      text(`PAGINA DI LETTURA ${number}`, 48, height / 2 - 35, 18, bold);
      text(`Sezione ${partIndex + 1} di ${entry.parts}`, 24, 178, 15, bold);
      text(entry.parts === 1 ? "MANTENERE INTERA" : across ? "Taglio da sinistra a destra" : "Taglio dall'alto al basso", 24, 151);
      text(`Sezione originale: ${entry.pageWidth ?? 140} x ${entry.pageHeight ?? 200} mm`, 24, 125);
      const geometry = [entry.rotation ? `Rotazione PDF: ${entry.rotation} gradi` : "", entry.cropMargin ? `CropBox: margine ${entry.cropMargin} mm` : ""].filter(Boolean).join(" / ");
      if (geometry) text(geometry, 24, 107, 9);
      text(`Test: ${plan.length} originali = ${total} pagine di lettura`, 24, 90, 11);
      text(`Booklet: +${padded - total} bianche, ${padded / 4} fogli fronte/retro`, 24, 72, 11);
      text(instructions, 24, 48, 10);
      text("BASSO", width - 90, 24, 11, bold);
      // Different corner markers make rotation and accidental mirroring visible.
      page.drawCircle({ x: x + 30, y: y + height - 106, size: 7, color: rgb(0.85, 0.17, 0.2) });
      page.drawRectangle({ x: x + width - 37, y: y + 24, width: 14, height: 14, color: rgb(0.08, 0.48, 0.29) });
    }
  }
  let output = pdf;
  if (plan.some(entry => entry.rotation || entry.cropMargin)) {
    // Keep the visible content upright while exercising real /Rotate and
    // non-zero CropBox origins in the source PDF, rather than rotating a bitmap.
    await pdf.flush();
    output = await PDFDocument.create();
    for (const [index, visible] of pdf.getPages().entries()) {
      const entry = plan[index];
      const rotation = entry.rotation ?? 0;
      const margin = (entry.cropMargin ?? 0) * mm;
      const size = visible.getSize();
      const width = rotation % 180 ? size.height : size.width;
      const height = rotation % 180 ? size.width : size.height;
      const raw = output.addPage([width + 2 * margin, height + 2 * margin]);
      if (margin) {
        raw.drawRectangle({ width: raw.getWidth(), height: raw.getHeight(), color: rgb(1, 0.15, 0.2) });
        raw.setCropBox(margin, margin, width, height);
      }
      raw.drawPage(await output.embedPage(visible), {
        x: margin + (rotation === 90 || rotation === 180 ? width : 0),
        y: margin + (rotation === 180 || rotation === 270 ? height : 0),
        width: size.width, height: size.height, rotate: degrees(rotation)
      });
      raw.setRotation(degrees(rotation));
    }
  }
  output.setTitle(title);
  output.setSubject(`${plan.length} originali, ${total} pagine di lettura, ${padded - total} bianche finali, ${padded / 4} fogli fronte/retro.`);
  output.setProducer("PnP Trickster - fixture PDFBooklet");
  return output.save();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await mkdir(dirname(fixturePath), { recursive: true });
  await writeFile(fixturePath, await createPdfBookletFixture());
  console.log(fixturePath);
}
