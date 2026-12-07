import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, rgb } from "../vendor/pdf-lib.esm.min.js";
import { createPdfBookletFixture } from "./create-pdf-booklet-fixture.mjs";

export const fixturesDirectory = fileURLToPath(new URL("../mocks/pdf-booklet-tests/", import.meta.url));
const single = (title = "SINGOLA INTERNA", extra = {}) => ({ parts: 1, direction: "vertical", title, ...extra });
const multiple = (parts, direction = "vertical", extra = {}) => ({ parts, direction, title: `${parts} PAGINE ${direction === "vertical" ? "AFFIANCATE" : "SOVRAPPOSTE"}`, ...extra });
const cover = extra => single("COPERTINA", extra);
const back = extra => single("RETROCOPERTINA", extra);

export const fixtureCases = [
  {
    filename: "01-solo-singole.pdf", title: "Solo pagine singole",
    description: "Copertina, sei singole interne e retrocopertina. Nessun taglio.",
    plan: [cover(), ...Array.from({ length: 6 }, () => single()), back()]
  },
  {
    filename: "02-singole-e-doppie.pdf", title: "Singole alternate a doppie",
    description: "Tre doppie affiancate alternate a singole, con copertine intere.",
    plan: [cover(), multiple(2), single(), multiple(2), single(), multiple(2), back()]
  },
  {
    filename: "03-triple-e-quadruple.pdf", title: "Triple e quadruple",
    description: "Tripla, quadrupla e tripla affiancate, tra copertina e retrocopertina.",
    plan: [cover(), multiple(3), multiple(4), multiple(3), back()]
  },
  {
    filename: "04-dall-alto-al-basso.pdf", title: "Tagli dall'alto al basso",
    description: "Doppia, tripla e quadrupla sovrapposte, alternate a singole.",
    plan: [cover(), multiple(2, "horizontal"), multiple(3, "horizontal"), single(), multiple(4, "horizontal"), back()]
  },
  {
    filename: "05-misto-da-una-a-sei.pdf", title: "Misto da una a sei pagine",
    description: "Singole, doppie, triple, quadrupla, quintupla e sestupla nei due assi.",
    plan: [cover(), multiple(2), multiple(3, "horizontal"), single(), multiple(4), multiple(5, "horizontal"), multiple(3), multiple(2, "horizontal"), single(), multiple(6), back()]
  },
  {
    filename: "06-ruotate-e-ritagliate.pdf", title: "Pagine ruotate e ritagliate",
    description: "Rotazioni PDF di 90, 180 e 270 gradi e CropBox con origine spostata.",
    plan: [cover({ cropMargin: 10 }), multiple(2, "vertical", { rotation: 90 }), multiple(3, "vertical", { rotation: 180, cropMargin: 8 }), single("SINGOLA RUOTATA", { rotation: 270 }), multiple(4, "horizontal", { rotation: 90, cropMargin: 12 }), multiple(2, "horizontal", { rotation: 270 }), back({ rotation: 180, cropMargin: 10 })]
  },
  {
    filename: "07-dispari-senza-retrocopertina.pdf", title: "Dispari senza retrocopertina",
    description: "Copertina, doppia, tripla e singola finale: sette pagine di lettura.",
    instructions: "Dopo la piega l'ultima pagina sara' bianca.",
    plan: [cover(), multiple(2), multiple(3), single("ULTIMA SINGOLA")]
  },
  {
    filename: "08-copertine-stesso-formato.pdf", title: "Copertine dello stesso formato",
    description: "Copertine larghe quanto le doppie: mantenerle intere manualmente.",
    instructions: "Originali 1 e 5: seleziona Mantieni intera.",
    overrides: { 0: "single", 4: "single" },
    plan: [cover({ pageWidth: 280 }), multiple(2), multiple(3), multiple(2), back({ pageWidth: 280 })]
  }
];

export function fixtureManifest() {
  return fixtureCases.map(entry => {
    const readingPages = entry.plan.reduce((sum, page) => sum + page.parts, 0);
    const padded = Math.ceil(readingPages / 4) * 4;
    let first = 1;
    return {
      filename: entry.filename, title: entry.title, description: entry.description,
      expected: { sourcePages: entry.plan.length, readingPages, blankPages: padded - readingPages, duplexSheets: padded / 4, pdfSides: padded / 2 },
      finishedPageMm: { width: 140, height: 200 },
      split: { mode: "auto", parts: 2, position: 50, singlePageAspect: 0.7, overrides: entry.overrides ?? {} },
      originals: entry.plan.map(page => {
        const from = first;
        first += page.parts;
        return { parts: page.parts, mode: page.parts === 1 ? "single" : page.direction, readingPages: [from, first - 1], sectionWidthMm: page.pageWidth ?? 140, sectionHeightMm: page.pageHeight ?? 200, rotation: page.rotation ?? 0, cropMarginMm: page.cropMargin ?? 0 };
      })
    };
  });
}

async function createGuide(manifest) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]);
  const dark = rgb(0.13, 0.18, 0.29);
  const text = (value, x, y, size = 10, selected = font) => page.drawText(value, { x, y, size, font: selected, color: dark });
  text("PDFBooklet - combinazioni di prova", 36, 795, 21, bold);
  text("Numeri grandi e colori diversi aiutano a controllare ordine, tagli e orientamento.", 36, 772);
  let y = 735;
  for (const [index, entry] of manifest.entries()) {
    text(`${index + 1}. ${entry.title}`, 36, y, 13, bold);
    text(entry.filename, 36, y - 17, 9);
    text(entry.description, 36, y - 33, 9);
    const e = entry.expected;
    text(`${e.sourcePages} originali  >  ${e.readingPages} pagine  +  ${e.blankPages} bianche  =  ${e.duplexSheets} fogli fronte/retro`, 36, y - 48, 10, bold);
    y -= 70;
  }
  text("Impostazioni", 36, 152, 13, bold);
  text("Pagina finita 140 x 200 mm; foglio A4 orizzontale; guide di taglio attive.", 36, 131);
  text("Scegli Riconosci pagine singole e multiple. Per il caso 08 imposta Mantieni intera", 36, 113);
  text("sugli originali 1 e 5: la sola geometria non distingue queste copertine dalle doppie.", 36, 97);
  text("Dopo la piega, le bianche sono in fondo, dopo l'ultima pagina originale.", 36, 79);
  text("Nel caso 06 la fascia rossa fuori dal CropBox non deve comparire nel risultato.", 36, 62);
  text("Stampa al 100%, fronte/retro sul lato corto; non applicare una seconda imposizione booklet.", 36, 43, 9);
  pdf.setTitle("PDFBooklet - guida alle combinazioni di prova");
  return pdf.save();
}

export async function createAllFixtures() {
  await mkdir(fixturesDirectory, { recursive: true });
  for (const entry of fixtureCases) await writeFile(resolve(fixturesDirectory, entry.filename), await createPdfBookletFixture(entry));
  const manifest = fixtureManifest();
  await writeFile(resolve(fixturesDirectory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(resolve(fixturesDirectory, "00-guida-ai-test.pdf"), await createGuide(manifest));
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = await createAllFixtures();
  for (const entry of manifest) console.log(`${entry.filename}: ${entry.expected.readingPages} pagine, ${entry.expected.blankPages} bianche, ${entry.expected.duplexSheets} fogli`);
}
