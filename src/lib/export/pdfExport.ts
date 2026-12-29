import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { VERBATIM_DISCLAIMER } from "../constants";
import {
  computeAreaWithCutouts,
  computeProjectRollup,
  convertCalibrationUnit,
  formatCurrency,
  pdfTopLeftToPdfLibBottomLeft,
  polylineLengthReal,
} from "../math/geometry";
import type { RulePlanProjectV1 } from "../types";

function hexToRgb(hex: string) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return rgb(0.11, 0.31, 0.85);
  return rgb(r, g, b);
}

function wrapText(text: string, maxWidth: number, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) current = candidate;
    else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateAnnotatedBlueprintPdf(sourcePdfBytes: Uint8Array, project: RulePlanProjectV1): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourcePdfBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const rollup = computeProjectRollup(project);
  const layerMap = new Map(project.layers.map((l) => [l.id, l]));
  const pages = doc.getPages();

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pageNumber = pIdx + 1;
    const page = pages[pIdx];
    const { width, height } = page.getSize();
    const pageShapes = project.shapes.filter((s) => s.pageNumber === pageNumber);
    const rawCal = project.pageCalibrations[pageNumber];
    const cal = rawCal ? convertCalibrationUnit(rawCal, project.unitSystem) : undefined;

    for (const shape of pageShapes) {
      const layer = layerMap.get(shape.layerId);
      if (!layer) continue;
      const color = hexToRgb(layer.color);

      if (shape.kind === "linear" && shape.points.length >= 2) {
        const pts = shape.points.map((pt) => pdfTopLeftToPdfLibBottomLeft(pt, height));
        for (let i = 0; i < pts.length - 1; i++) {
          page.drawLine({ start: pts[i], end: pts[i + 1], thickness: 2, color });
        }
        for (const p of pts) page.drawCircle({ x: p.x, y: p.y, size: 3, color });
        if (cal) {
          const len = polylineLengthReal(shape.points, cal.unitsPerPt);
          const mid = pts[Math.floor(pts.length / 2)];
          page.drawText(`${len.toFixed(1)} ${cal.unit}`, { x: mid.x + 4, y: mid.y + 4, size: 7.5, font: fontBold, color });
        }
      } else if (shape.kind === "area" && shape.outer.length >= 3) {
        const outerPts = shape.outer.map((pt) => pdfTopLeftToPdfLibBottomLeft(pt, height));
        const xs = outerPts.map((p) => p.x), ys = outerPts.map((p) => p.y);
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
        const pathData = outerPts.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${height - p.y}`).join(" ") + " Z";
        page.drawSvgPath(pathData, { x: 0, y: height, color, opacity: 0.18, borderColor: color, borderWidth: 1.5 });
        const crimson = rgb(0.86, 0.15, 0.15);
        for (const cutout of shape.cutouts) {
          if (cutout.length < 3) continue;
          const cPts = cutout.map((pt) => pdfTopLeftToPdfLibBottomLeft(pt, height));
          for (let i = 0; i < cPts.length; i++) {
            page.drawLine({ start: cPts[i], end: cPts[(i + 1) % cPts.length], thickness: 1.5, color: crimson, dashArray: [4, 3] });
          }
        }
        if (cal) {
          const areaRes = computeAreaWithCutouts(shape.outer, shape.cutouts, cal.unitsPerPt);
          const unitLbl = project.unitSystem === "imperial" ? "SF" : "m2";
          page.drawText(`${areaRes.netAreaReal.toFixed(1)} ${unitLbl}`, { x: (minX + maxX) / 2 - 20, y: (minY + maxY) / 2, size: 8, font: fontBold, color });
        }
      } else if (shape.kind === "count") {
        const pt = pdfTopLeftToPdfLibBottomLeft(shape.point, height);
        page.drawCircle({ x: pt.x, y: pt.y, size: 8, color, borderColor: rgb(1, 1, 1), borderWidth: 1.2 });
        const label = String(shape.index);
        const tw = fontBold.widthOfTextAtSize(label, 7.5);
        page.drawText(label, { x: pt.x - tw / 2, y: pt.y - 2.8, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
      }
    }

    const legendW = 220, rowH = 13, legendH = 44 + project.layers.length * rowH;
    const legendX = Math.max(16, width - legendW - 18), legendY = Math.max(46, height - legendH - 18);
    page.drawRectangle({ x: legendX, y: legendY, width: legendW, height: legendH, color: rgb(1, 1, 1), opacity: 0.92, borderColor: rgb(0.58, 0.64, 0.72), borderWidth: 1 });
    page.drawText("RULEPLAN TAKEOFF SUMMARY", { x: legendX + 8, y: legendY + legendH - 14, size: 7.5, font: fontBold, color: rgb(0.06, 0.09, 0.16) });
    project.layers.forEach((layer, idx) => {
      const r = rollup.byLayer[layer.id];
      const ry = legendY + legendH - 28 - idx * rowH;
      page.drawRectangle({ x: legendX + 8, y: ry, width: 7, height: 7, color: hexToRgb(layer.color) });
      const qtyStr = layer.measureType === "count" ? `${Math.round(r.adjustedQty)} ${r.unitLabel}` : `${r.adjustedQty.toFixed(1)} ${r.unitLabel}`;
      page.drawText(`${layer.name.slice(0, 18)}: ${qtyStr} (${formatCurrency(r.lineCost)})`, { x: legendX + 19, y: ry + 0.5, size: 6.8, font, color: rgb(0.06, 0.09, 0.16) });
    });
    page.drawText(`Total: ${formatCurrency(rollup.grandTotalCost)}  |  Prepared with RulePlan — ruleplan.rigorlabs.dev`, { x: legendX + 8, y: legendY + 6, size: 6.2, font: fontBold, color: rgb(0.11, 0.31, 0.85) });

    const fontSize = 7;
    const footerLines = wrapText(VERBATIM_DISCLAIMER, width - 36, font, fontSize);
    const bandH = footerLines.length * 9.5 + 10;
    page.drawRectangle({ x: 10, y: 8, width: width - 20, height: bandH, color: rgb(0.97, 0.98, 0.99), opacity: 0.96, borderColor: rgb(0.8, 0.84, 0.88), borderWidth: 0.6 });
    footerLines.forEach((line, idx) => {
      page.drawText(line, { x: 16, y: 8 + bandH - 11 - idx * 9.5, size: fontSize, font, color: rgb(0.18, 0.23, 0.31) });
    });
  }
  return doc.save();
}

export function getAnnotatedPdfFilename(projectName: string, date = new Date()): string {
  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "project";
  return `ruleplan-annotated-${slug}-${date.toISOString().slice(0, 10)}.pdf`;
}
