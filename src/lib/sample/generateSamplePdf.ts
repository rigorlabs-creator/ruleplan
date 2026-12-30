import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createPresetCalibration } from "../math/geometry";
import type { RulePlanProjectV1 } from "../types";

export const SAMPLE_PAGE_WIDTH = 792;
export const SAMPLE_PAGE_HEIGHT = 612;
export const SAMPLE_PTS_PER_FT = 18;
export const SAMPLE_ORIGIN_X = 72;
export const SAMPLE_ORIGIN_Y = 72;

function ftToTopLeftPt(fx: number, fy: number): { x: number; y: number } {
  return { x: SAMPLE_ORIGIN_X + fx * SAMPLE_PTS_PER_FT, y: SAMPLE_ORIGIN_Y + fy * SAMPLE_PTS_PER_FT };
}

function topLeftRectToPdfLib(x: number, y: number, w: number, h: number) {
  return { x, y: SAMPLE_PAGE_HEIGHT - (y + h), width: w, height: h };
}

export async function generateSampleFloorplanPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("RulePlan Sample Residence — Sheet A-101");
  doc.setAuthor("RigorLabs");
  doc.setSubject("Sample Residential Floorplan for Browser-Local Takeoff");
  doc.setCreator("RulePlan");

  const page = doc.addPage([SAMPLE_PAGE_WIDTH, SAMPLE_PAGE_HEIGHT]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const inkDark = rgb(0.06, 0.09, 0.16);
  const inkMuted = rgb(0.28, 0.33, 0.41);
  const wallFill = rgb(0.95, 0.96, 0.98);
  const gridLight = rgb(0.89, 0.91, 0.94);

  page.drawRectangle({ x: 24, y: 24, width: SAMPLE_PAGE_WIDTH - 48, height: SAMPLE_PAGE_HEIGHT - 48, borderColor: inkDark, borderWidth: 1.2 });

  const fx = (feetX: number) => SAMPLE_ORIGIN_X + feetX * SAMPLE_PTS_PER_FT;
  const fy = (feetY: number) => SAMPLE_PAGE_HEIGHT - (SAMPLE_ORIGIN_Y + feetY * SAMPLE_PTS_PER_FT);

  for (let gx = 2; gx < 36; gx += 2) {
    page.drawLine({ start: { x: fx(gx), y: fy(0) }, end: { x: fx(gx), y: fy(24) }, thickness: 0.3, color: gridLight });
  }
  for (let gy = 2; gy < 24; gy += 2) {
    page.drawLine({ start: { x: fx(0), y: fy(gy) }, end: { x: fx(36), y: fy(gy) }, thickness: 0.3, color: gridLight });
  }

  const outer = topLeftRectToPdfLib(SAMPLE_ORIGIN_X, SAMPLE_ORIGIN_Y, 36 * SAMPLE_PTS_PER_FT, 24 * SAMPLE_PTS_PER_FT);
  page.drawRectangle({ ...outer, borderColor: inkDark, borderWidth: 2.2 });
  page.drawRectangle({ x: outer.x + 4, y: outer.y + 4, width: outer.width - 8, height: outer.height - 8, borderColor: inkDark, borderWidth: 0.9 });

  const drawWall = (x1: number, y1: number, x2: number, y2: number, thickness = 1.6) => {
    page.drawLine({ start: { x: fx(x1), y: fy(y1) }, end: { x: fx(x2), y: fy(y2) }, thickness, color: inkDark });
  };

  drawWall(16, 0, 16, 3);
  drawWall(16, 9, 16, 12);
  drawWall(0, 12, 11, 12);
  drawWall(14, 12, 20, 12);
  drawWall(23, 12, 26, 12);
  drawWall(0, 15, 11, 15);
  drawWall(14, 15, 19, 15);
  drawWall(22, 15, 26, 15);
  drawWall(16, 15, 16, 24);
  drawWall(26, 0, 26, 12.2, 2.0);
  drawWall(26, 14.8, 26, 24, 2.0);

  const island = topLeftRectToPdfLib(SAMPLE_ORIGIN_X + 18 * SAMPLE_PTS_PER_FT, SAMPLE_ORIGIN_Y + 4.5 * SAMPLE_PTS_PER_FT, 6 * SAMPLE_PTS_PER_FT, 3 * SAMPLE_PTS_PER_FT);
  page.drawRectangle({ ...island, color: wallFill, borderColor: inkDark, borderWidth: 1.2 });
  page.drawText('ISLAND 6\'-0" x 3\'-0"', { x: island.x + 12, y: island.y + island.height / 2 - 3, size: 7, font: fontBold, color: inkMuted });

  const drawDoorSwing = (hingeX: number, hingeY: number, leafDx: number, leafDy: number) => {
    page.drawLine({ start: { x: fx(hingeX), y: fy(hingeY) }, end: { x: fx(hingeX + leafDx), y: fy(hingeY + leafDy) }, thickness: 0.9, color: inkMuted });
  };
  drawDoorSwing(11, 12, 0, -2.5);
  drawDoorSwing(11, 15, 0, 2.5);
  drawDoorSwing(19, 15, 0, 2.5);
  drawDoorSwing(26, 12.2, 2.4, 0);

  const drawWindow = (x1: number, y1: number, x2: number, y2: number) => {
    page.drawLine({ start: { x: fx(x1), y: fy(y1) }, end: { x: fx(x2), y: fy(y2) }, thickness: 3.5, color: rgb(1, 1, 1) });
    page.drawLine({ start: { x: fx(x1), y: fy(y1) }, end: { x: fx(x2), y: fy(y2) }, thickness: 0.9, color: rgb(0.11, 0.31, 0.85) });
  };
  drawWindow(4, 0, 12, 0);
  drawWindow(19, 0, 23, 0);
  drawWindow(5, 24, 11, 24);
  drawWindow(19, 24, 23, 24);
  drawWindow(27.5, 24, 34.5, 24);

  const rooms = [
    { name: "LIVING ROOM", dim: '16\'-0" x 12\'-0" (192 SF)', cx: 8, cy: 4.2 },
    { name: "KITCHEN", dim: '10\'-0" x 12\'-0" (120 SF)', cx: 21, cy: 2.2 },
    { name: "GARAGE", dim: '10\'-0" x 24\'-0" (240 SF)', cx: 31, cy: 12 },
    { name: "HALLWAY", dim: '26\'-0" x 3\'-0" (78 SF)', cx: 6.5, cy: 13.5 },
    { name: "PRIMARY BEDROOM", dim: '16\'-0" x 9\'-0" (144 SF)', cx: 8, cy: 19.5 },
    { name: "BATH", dim: '10\'-0" x 9\'-0" (90 SF)', cx: 21, cy: 19.5 },
  ];
  for (const r of rooms) {
    const titleW = fontBold.widthOfTextAtSize(r.name, 9.5);
    const dimW = font.widthOfTextAtSize(r.dim, 7.5);
    page.drawText(r.name, { x: fx(r.cx) - titleW / 2, y: fy(r.cy) + 3, size: 9.5, font: fontBold, color: inkDark });
    page.drawText(r.dim, { x: fx(r.cx) - dimW / 2, y: fy(r.cy) - 8, size: 7.5, font, color: inkMuted });
  }

  page.drawText('36\'-0" OVERALL WIDTH', { x: fx(18) - 48, y: fy(0) + 12, size: 8.5, font: fontBold, color: inkDark });
  page.drawText('24\'-0"', { x: fx(0) - 34, y: fy(12) - 4, size: 8.5, font: fontBold, color: inkDark });

  const nx = SAMPLE_PAGE_WIDTH - 52, ny = SAMPLE_PAGE_HEIGHT - 56;
  page.drawCircle({ x: nx, y: ny, size: 13, borderColor: inkDark, borderWidth: 1 });
  page.drawLine({ start: { x: nx, y: ny - 9 }, end: { x: nx, y: ny + 9 }, thickness: 1.2, color: inkDark });
  page.drawText("N", { x: nx - 3.5, y: ny + 15, size: 9, font: fontBold, color: inkDark });

  const barX = 72, barY = 56, segW = 90, barH = 8;
  for (let i = 0; i < 4; i++) {
    page.drawRectangle({ x: barX + i * segW, y: barY, width: segW, height: barH, color: i % 2 === 0 ? inkDark : rgb(1, 1, 1), borderColor: inkDark, borderWidth: 0.8 });
  }
  ["0", "5'", "10'", "15'", "20'"].forEach((lbl, idx) => {
    page.drawText(lbl, { x: barX + idx * segW - (idx === 0 ? 2 : 6), y: barY - 11, size: 7.5, font: fontBold, color: inkDark });
  });
  page.drawText('20 ft (6.10 m) — Scale: 1/4" = 1\'-0"', { x: barX, y: barY + 12, size: 8, font: fontBold, color: inkDark });

  page.drawRectangle({ x: 468, y: 36, width: 288, height: 46, color: wallFill, borderColor: inkDark, borderWidth: 1 });
  page.drawText("RULEPLAN SAMPLE RESIDENCE — SHEET A-101", { x: 478, y: 64, size: 8.5, font: fontBold, color: inkDark });
  page.drawText('SCALE: 1/4" = 1\'-0"  |  GROSS AREA: 864 SQ FT', { x: 478, y: 50, size: 7.5, font, color: inkMuted });
  page.drawText("Original vector plan authored by RigorLabs for interactive takeoff", { x: 478, y: 40, size: 6.5, font, color: inkMuted });

  return doc.save();
}

export function createSampleProject(): RulePlanProjectV1 {
  const now = new Date().toISOString();
  const rectPts = (x1: number, y1: number, x2: number, y2: number) => [
    ftToTopLeftPt(x1, y1), ftToTopLeftPt(x2, y1), ftToTopLeftPt(x2, y2), ftToTopLeftPt(x1, y2),
  ];
  return {
    schemaVersion: 1,
    id: "sample-residence-a101",
    name: "Sample Residence — Sheet A-101",
    createdAt: now,
    updatedAt: now,
    unitSystem: "imperial",
    pdfMeta: { filename: "ruleplan-sample-residence-a101.pdf", pageCount: 1, isSample: true },
    pageCalibrations: { 1: createPresetCalibration("arch-1-4") },
    layers: [
      { id: "layer-flooring", name: "Hardwood Flooring", tradeType: "Flooring / Tile", measureType: "area", color: "#1D4ED8", wastePct: 10, unitRate: 8.5, visible: true, notes: "Living Room, Kitchen (excl. island), and Hallway" },
      { id: "layer-baseboard", name: "Baseboard Trim", tradeType: "Carpentry / Trim", measureType: "linear", color: "#0F766E", wastePct: 8, unitRate: 4.25, visible: true, notes: "Living Room wall perimeter (excl. doorway)" },
      { id: "layer-lighting", name: "Recessed Lighting", tradeType: "Electrical", measureType: "count", color: "#A16207", wastePct: 0, unitRate: 145, visible: true, notes: "4 Living Room, 2 Kitchen, 2 Primary Bedroom" },
    ],
    shapes: [
      { id: "shape-floor-living", kind: "area", layerId: "layer-flooring", pageNumber: 1, outer: rectPts(0, 0, 16, 12), cutouts: [], label: "Living Room" },
      { id: "shape-floor-kitchen", kind: "area", layerId: "layer-flooring", pageNumber: 1, outer: rectPts(16, 0, 26, 12), cutouts: [rectPts(18, 4.5, 24, 7.5)], label: "Kitchen" },
      { id: "shape-floor-hallway", kind: "area", layerId: "layer-flooring", pageNumber: 1, outer: rectPts(0, 12, 26, 15), cutouts: [], label: "Hallway" },
      { id: "shape-trim-living", kind: "linear", layerId: "layer-baseboard", pageNumber: 1, points: [ftToTopLeftPt(0, 4), ftToTopLeftPt(0, 12), ftToTopLeftPt(16, 12), ftToTopLeftPt(16, 0), ftToTopLeftPt(0, 0)], label: "Living Perimeter" },
      { id: "pin-1", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(4, 3), index: 1 },
      { id: "pin-2", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(12, 3), index: 2 },
      { id: "pin-3", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(4, 9), index: 3 },
      { id: "pin-4", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(12, 9), index: 4 },
      { id: "pin-5", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(18, 2.5), index: 5 },
      { id: "pin-6", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(24, 9.5), index: 6 },
      { id: "pin-7", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(5, 19.5), index: 7 },
      { id: "pin-8", kind: "count", layerId: "layer-lighting", pageNumber: 1, point: ftToTopLeftPt(11, 19.5), index: 8 },
    ],
  };
}
