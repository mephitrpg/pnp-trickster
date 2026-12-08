export type PdfGenerationProgress = number | "save" | { phase: "current"; page: number; total: number } | {
  phase: "page";
  page: number;
  total: number;
  completed: number;
};
