let pdfJsReady: Promise<any>;

/** Share one PDF.js module and worker configuration across PDF previews. */
export function loadPdfJs() {
  return pdfJsReady ||= (async () => {
    // Blob URLs also work when a local server serves .mjs as text/plain.
    const base = `${import.meta.env.BASE_URL}vendor/pdfjs/`;
    const urls = await Promise.all(["pdf.mjs", "pdf.worker.mjs"].map(async name => {
      const response = await fetch(`${base}${name}`);
      if (!response.ok) throw new Error(`Unable to load ${name}: ${response.status}`);
      return URL.createObjectURL(new Blob([await response.text()], { type: "text/javascript" }));
    }));
    const pdfjs = await import(/* @vite-ignore */ urls[0]);
    pdfjs.GlobalWorkerOptions.workerSrc = urls[1];
    return pdfjs;
  })().catch(error => { pdfJsReady = undefined; throw error; });
}
