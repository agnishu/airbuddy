"use client";

/** Reads barcodes from photos, screenshots, PDFs and camera frames, in the browser. */
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

let prepared = false;
function prepare() {
  if (prepared) return;
  // Serve the decoder from our own site rather than a CDN.
  prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/${path}` : prefix + path) },
  });
  prepared = true;
}

// Boarding passes use PDF417 most often; some airlines use Aztec or QR codes.
const FORMATS = ["PDF417", "Aztec", "QRCode", "DataMatrix"] as const;

export async function decodeImage(input: Blob | ImageData, thorough = true): Promise<string[]> {
  prepare();
  const results = await readBarcodes(input, {
    formats: [...FORMATS],
    tryHarder: thorough,
    tryRotate: thorough,
    tryInvert: thorough,
    maxNumberOfSymbols: 4,
  });
  return results.filter((r) => r.isValid && r.text).map((r) => r.text);
}

/** Renders the first pages of a PDF and reads any barcodes on them. */
export async function decodePdf(file: File): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const found: string[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, 3) && !found.length; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 3 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d")!;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    found.push(...(await decodeImage(ctx.getImageData(0, 0, canvas.width, canvas.height))));
  }
  await doc.cleanup();
  return found;
}

/** Reads a photo, retrying at a few tilts since PDF417 barcodes only read when roughly level. */
async function decodePhoto(file: File): Promise<string[]> {
  const direct = await decodeImage(file);
  if (direct.length) return direct;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  for (const degrees of [8, -8, 15, -15]) {
    const rad = (degrees * Math.PI) / 180;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)));
    canvas.height = Math.ceil(Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
    const found = await decodeImage(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (found.length) return found;
  }
  return [];
}

export async function decodeFile(file: File) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf") ? decodePdf(file) : decodePhoto(file);
}
