export const downloadPdf = (bytes: Uint8Array, filename: string) => {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
