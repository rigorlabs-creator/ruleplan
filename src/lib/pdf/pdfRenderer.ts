import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LoadedPdfDocument {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageCount: number;
  bytes: Uint8Array;
}

export async function loadPdfFromBytes(bytes: Uint8Array): Promise<LoadedPdfDocument> {
  const copyForPdfJs = new Uint8Array(bytes.byteLength);
  copyForPdfJs.set(bytes);
  const loadingTask = pdfjsLib.getDocument({ data: copyForPdfJs });
  const pdfDoc = await loadingTask.promise;
  return { pdfDoc, pageCount: pdfDoc.numPages, bytes };
}

export interface PageDimensions {
  widthPt: number;
  heightPt: number;
}

export async function getPdfPageDimensions(pdfDoc: pdfjsLib.PDFDocumentProxy, pageNumber: number): Promise<PageDimensions> {
  const page = await pdfDoc.getPage(pageNumber);
  const vp = page.getViewport({ scale: 1 });
  return { widthPt: vp.width, heightPt: vp.height };
}

export async function renderPdfPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  zoom: number
): Promise<PageDimensions> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const renderScale = Math.max(0.25, zoom) * dpr;
  const viewport = page.getViewport({ scale: renderScale });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  canvas.style.width = `${baseVp.width * zoom}px`;
  canvas.style.height = `${baseVp.height * zoom}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return { widthPt: baseVp.width, heightPt: baseVp.height };
}
