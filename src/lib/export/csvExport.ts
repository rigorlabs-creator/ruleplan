import { VERBATIM_DISCLAIMER } from "../constants";
import { computeProjectRollup } from "../math/geometry";
import type { RulePlanProjectV1 } from "../types";

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

export function sanitizeCsvCell(value: string): string {
  if (FORMULA_TRIGGER_RE.test(value)) return `'${value}`;
  return value;
}

export function escapeCsvField(rawValue: string | number): string {
  const str = typeof rawValue === "number" ? String(rawValue) : sanitizeCsvCell(rawValue);
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export const CSV_HEADERS = [
  "Project",
  "Page",
  "Layer",
  "Trade Type",
  "Measure Type",
  "Shape Count",
  "Raw Qty",
  "Unit",
  "Waste %",
  "Adjusted Qty",
  "Unit Rate (USD)",
  "Line Cost (USD)",
  "Notes",
] as const;

export function generateTakeoffCsv(project: RulePlanProjectV1): string {
  const rollup = computeProjectRollup(project);
  const rows: string[][] = [[...CSV_HEADERS]];

  for (const layer of project.layers) {
    const r = rollup.byLayer[layer.id];
    const isCount = layer.measureType === "count";
    const rawStr = isCount ? String(Math.round(r.rawQty)) : r.rawQty.toFixed(2);
    const adjStr = isCount ? String(Math.round(r.adjustedQty)) : r.adjustedQty.toFixed(2);
    const pageStr = r.pages.length > 0 ? r.pages.join("; ") : "—";
    rows.push([
      project.name, pageStr, layer.name, layer.tradeType, layer.measureType,
      String(r.shapeCount), rawStr, r.unitLabel, layer.wastePct.toFixed(2),
      adjStr, layer.unitRate.toFixed(2), r.lineCost.toFixed(2), layer.notes ?? "",
    ]);
  }

  rows.push(["GRAND TOTAL", "", "", "", "", String(project.shapes.length), "", "", "", "", "", rollup.grandTotalCost.toFixed(2), ""]);
  rows.push(["DISCLAIMER", "", "", "", "", "", "", "", "", "", "", "", VERBATIM_DISCLAIMER]);

  return rows.map((row) => row.map((cell) => escapeCsvField(cell)).join(",")).join("\r\n");
}

export function getCsvExportFilename(projectName: string, date = new Date()): string {
  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "project";
  return `ruleplan-takeoff-${slug}-${date.toISOString().slice(0, 10)}.csv`;
}
