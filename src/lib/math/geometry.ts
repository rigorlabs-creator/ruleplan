import type {
  AreaComputation,
  AreaShape,
  CountShape,
  ImperialDisplayFormat,
  LayerRollup,
  MeasurementShape,
  PageCalibration,
  Point2D,
  ProjectRollup,
  RulePlanProjectV1,
  TradeLayer,
  UnitSystem,
} from "../types";

export const PT_PER_INCH = 72;
export const IN_TO_MM = 25.4;
export const FT_TO_M = 0.3048;
export const M_TO_FT = 1 / FT_TO_M;
export const FT_TO_IN = 12;
export const M_TO_MM = 1000;
export const SQFT_TO_SQM = FT_TO_M * FT_TO_M;
export const SQM_TO_SQFT = 1 / SQFT_TO_SQM;

export interface ScalePreset {
  id: string;
  label: string;
  system: UnitSystem;
  unit: "ft" | "m";
  ptsPerUnit: number;
  unitsPerPt: number;
}

export const SCALE_PRESETS: ScalePreset[] = [
  { id: "arch-1-8", label: '1/8" = 1\'-0"', system: "imperial", unit: "ft", ptsPerUnit: 9, unitsPerPt: 1 / 9 },
  { id: "arch-3-16", label: '3/16" = 1\'-0"', system: "imperial", unit: "ft", ptsPerUnit: 13.5, unitsPerPt: 2 / 27 },
  { id: "arch-1-4", label: '1/4" = 1\'-0"', system: "imperial", unit: "ft", ptsPerUnit: 18, unitsPerPt: 1 / 18 },
  { id: "arch-1-2", label: '1/2" = 1\'-0"', system: "imperial", unit: "ft", ptsPerUnit: 36, unitsPerPt: 1 / 36 },
  { id: "metric-1-50", label: "1:50", system: "metric", unit: "m", ptsPerUnit: (PT_PER_INCH / IN_TO_MM) * 20, unitsPerPt: IN_TO_MM / 1440 },
  { id: "metric-1-100", label: "1:100", system: "metric", unit: "m", ptsPerUnit: (PT_PER_INCH / IN_TO_MM) * 10, unitsPerPt: IN_TO_MM / 720 },
];

export function getPresetById(id: string): ScalePreset | undefined {
  return SCALE_PRESETS.find((p) => p.id === id);
}

export function pdfPtToScreenPx(pt: Point2D, zoom: number, pan: Point2D = { x: 0, y: 0 }): Point2D {
  if (!Number.isFinite(zoom) || zoom <= 0) throw new Error("zoom must be a positive finite number");
  return { x: pt.x * zoom + pan.x, y: pt.y * zoom + pan.y };
}

export function screenPxToPdfPt(screen: Point2D, zoom: number, pan: Point2D = { x: 0, y: 0 }): Point2D {
  if (!Number.isFinite(zoom) || zoom <= 0) throw new Error("zoom must be a positive finite number");
  return { x: (screen.x - pan.x) / zoom, y: (screen.y - pan.y) / zoom };
}

export function pdfTopLeftToPdfLibBottomLeft(pt: Point2D, pageHeightPt: number, boxOrigin: Point2D = { x: 0, y: 0 }): Point2D {
  return { x: boxOrigin.x + pt.x, y: boxOrigin.y + (pageHeightPt - pt.y) };
}

export interface CalibrationResult {
  ok: true;
  calibration: PageCalibration;
  ptsPerUnit: number;
  sqUnitsPerSqPt: number;
}

export interface CalibrationError {
  ok: false;
  error: string;
}

export function calibrateTwoPoints(
  a: Point2D,
  b: Point2D,
  knownDistance: number,
  unit: "ft" | "m"
): CalibrationResult | CalibrationError {
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) {
    return { ok: false, error: "Calibration points must have finite coordinates." };
  }
  const dPts = Math.hypot(b.x - a.x, b.y - a.y);
  if (!Number.isFinite(dPts) || dPts <= 1e-6) {
    return { ok: false, error: "Select two distinct reference points on the sheet." };
  }
  if (!Number.isFinite(knownDistance) || knownDistance <= 0) {
    return { ok: false, error: "Known distance must be a positive number." };
  }
  const unitsPerPt = knownDistance / dPts;
  const ptsPerUnit = dPts / knownDistance;
  const sqUnitsPerSqPt = unitsPerPt * unitsPerPt;
  return {
    ok: true,
    ptsPerUnit,
    sqUnitsPerSqPt,
    calibration: {
      mode: "two_point",
      label: `2-Pt (${knownDistance} ${unit})`,
      unitsPerPt,
      unit,
      referencePoints: [{ ...a }, { ...b }],
      knownDistance,
    },
  };
}

export function createPresetCalibration(presetId: string): PageCalibration {
  const preset = getPresetById(presetId);
  if (!preset) throw new Error(`Unknown scale preset: ${presetId}`);
  return { mode: "preset", presetId: preset.id, label: preset.label, unitsPerPt: preset.unitsPerPt, unit: preset.unit };
}

export function convertCalibrationUnit(cal: PageCalibration, targetSystem: UnitSystem): PageCalibration {
  const targetUnit: "ft" | "m" = targetSystem === "imperial" ? "ft" : "m";
  if (cal.unit === targetUnit) return cal;
  const factor = targetUnit === "m" ? FT_TO_M : M_TO_FT;
  return {
    ...cal,
    unitsPerPt: cal.unitsPerPt * factor,
    unit: targetUnit,
    knownDistance: cal.knownDistance !== undefined ? cal.knownDistance * factor : undefined,
  };
}

export function snapPointTo45Deg(prev: Point2D, raw: Point2D): Point2D {
  const dx = raw.x - prev.x;
  const dy = raw.y - prev.y;
  const r = Math.hypot(dx, dy);
  if (r === 0 || !Number.isFinite(r)) return { x: prev.x, y: prev.y };
  const step = Math.PI / 4;
  const snappedTheta = Math.round(Math.atan2(dy, dx) / step) * step;
  const rawCos = Math.cos(snappedTheta);
  const rawSin = Math.sin(snappedTheta);
  const cosA = Math.abs(rawCos) < 1e-12 ? 0 : rawCos;
  const sinA = Math.abs(rawSin) < 1e-12 ? 0 : rawSin;
  return { x: prev.x + r * cosA, y: prev.y + r * sinA };
}

export function polylineSegmentLengthsPts(points: Point2D[]): number[] {
  if (points.length < 2) return [];
  const segs: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    segs.push(Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y));
  }
  return segs;
}

export function polylineLengthPts(points: Point2D[]): number {
  return polylineSegmentLengthsPts(points).reduce((acc, v) => acc + v, 0);
}

export function polylineLengthReal(points: Point2D[], unitsPerPt: number): number {
  if (points.length < 2 || !Number.isFinite(unitsPerPt) || unitsPerPt <= 0) return 0;
  return polylineLengthPts(points) * unitsPerPt;
}

export function shoelaceAreaPts(points: Point2D[]): number {
  const n = points.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    sum += points[i].x * points[j].y - points[j].x * points[i].y;
  }
  return 0.5 * Math.abs(sum);
}

export function polygonPerimeterPts(points: Point2D[]): number {
  const n = points.length;
  if (n < 2) return 0;
  let perim = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    perim += Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y);
  }
  return perim;
}

export function computeAreaWithCutouts(outer: Point2D[], cutouts: Point2D[][], unitsPerPt: number): AreaComputation {
  if (!Number.isFinite(unitsPerPt) || unitsPerPt <= 0 || outer.length < 3) {
    return { grossAreaReal: 0, totalCutoutAreaReal: 0, netAreaReal: 0, cutoutOverflowWarning: false, outerPerimeterReal: 0 };
  }
  const sqFactor = unitsPerPt * unitsPerPt;
  const grossAreaReal = shoelaceAreaPts(outer) * sqFactor;
  const totalCutoutAreaReal = cutouts.reduce((acc, poly) => acc + shoelaceAreaPts(poly) * sqFactor, 0);
  const cutoutOverflowWarning = totalCutoutAreaReal > grossAreaReal;
  const netAreaReal = Math.max(0, grossAreaReal - totalCutoutAreaReal);
  const outerPerimeterReal = polygonPerimeterPts(outer) * unitsPerPt;
  return { grossAreaReal, totalCutoutAreaReal, netAreaReal, cutoutOverflowWarning, outerPerimeterReal };
}

export function resequenceCountPins(shapes: MeasurementShape[]): MeasurementShape[] {
  const counters = new Map<string, number>();
  return shapes.map((shape) => {
    if (shape.kind !== "count") return shape;
    const key = `${shape.layerId}::${shape.pageNumber}`;
    const nextIdx = (counters.get(key) ?? 0) + 1;
    counters.set(key, nextIdx);
    if (shape.index === nextIdx) return shape;
    return { ...shape, index: nextIdx } as CountShape;
  });
}

export function sanitizeNumber(value: number, max = Infinity): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, max);
}

export function getUnitLabel(measureType: TradeLayer["measureType"], unitSystem: UnitSystem): string {
  if (measureType === "count") return "ea";
  if (measureType === "linear") return unitSystem === "imperial" ? "ft" : "m";
  return unitSystem === "imperial" ? "sq ft" : "m²";
}

export function computeLayerRollup(
  layer: TradeLayer,
  shapes: MeasurementShape[],
  pageCalibrations: Record<number, PageCalibration>,
  unitSystem: UnitSystem
): LayerRollup {
  const layerShapes = shapes.filter((s) => s.layerId === layer.id);
  const pageSet = new Set<number>();
  let rawQty = 0;
  let hasCutoutOverflow = false;
  for (const shape of layerShapes) {
    pageSet.add(shape.pageNumber);
    if (shape.kind === "count" && layer.measureType === "count") {
      rawQty += 1;
      continue;
    }
    const rawCal = pageCalibrations[shape.pageNumber];
    if (!rawCal) continue;
    const cal = convertCalibrationUnit(rawCal, unitSystem);
    if (shape.kind === "linear" && layer.measureType === "linear") {
      rawQty += polylineLengthReal(shape.points, cal.unitsPerPt);
    } else if (shape.kind === "area" && layer.measureType === "area") {
      const areaRes = computeAreaWithCutouts((shape as AreaShape).outer, (shape as AreaShape).cutouts, cal.unitsPerPt);
      rawQty += areaRes.netAreaReal;
      if (areaRes.cutoutOverflowWarning) hasCutoutOverflow = true;
    }
  }
  const safeRawQty = sanitizeNumber(rawQty);
  const safeWastePct = sanitizeNumber(layer.wastePct, 1000);
  const safeUnitRate = sanitizeNumber(layer.unitRate);
  const adjustedQty = safeRawQty * (1 + safeWastePct / 100);
  const lineCost = adjustedQty * safeUnitRate;
  return {
    layerId: layer.id,
    shapeCount: layerShapes.length,
    pages: Array.from(pageSet).sort((a, b) => a - b),
    rawQty: safeRawQty,
    adjustedQty,
    lineCost,
    unitLabel: getUnitLabel(layer.measureType, unitSystem),
    hasCutoutOverflow,
  };
}

export function computeProjectRollup(project: RulePlanProjectV1): ProjectRollup {
  const byLayer: Record<string, LayerRollup> = {};
  let totalLinear = 0;
  let totalArea = 0;
  let totalCount = 0;
  let grandTotalCost = 0;
  for (const layer of project.layers) {
    const r = computeLayerRollup(layer, project.shapes, project.pageCalibrations, project.unitSystem);
    byLayer[layer.id] = r;
    if (layer.measureType === "linear") totalLinear += r.rawQty;
    else if (layer.measureType === "area") totalArea += r.rawQty;
    else if (layer.measureType === "count") totalCount += r.rawQty;
    grandTotalCost += r.lineCost;
  }
  return { byLayer, totalLinear, totalArea, totalCount, grandTotalCost };
}

export function formatFeetInches(feet: number): string {
  const safe = sanitizeNumber(feet);
  const totalInches = Math.round(safe * 12);
  return `${Math.floor(totalInches / 12)}'-${totalInches % 12}"`;
}

export function formatLength(val: number, unitSystem: UnitSystem, imperialFormat: ImperialDisplayFormat = "decimal-ft"): string {
  const safe = sanitizeNumber(val);
  if (unitSystem === "metric") return `${safe.toFixed(2)} m`;
  if (imperialFormat === "ft-in") return formatFeetInches(safe);
  return `${safe.toFixed(2)} ft`;
}

export function formatArea(val: number, unitSystem: UnitSystem): string {
  const safe = sanitizeNumber(val);
  return unitSystem === "imperial" ? `${safe.toFixed(2)} sq ft` : `${safe.toFixed(2)} m²`;
}

export function formatCurrency(amount: number): string {
  const safe = sanitizeNumber(amount);
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(safe);
}

export function isPointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function computeAreaLabelPosition(outer: Point2D[], cutouts: Point2D[][]): Point2D {
  if (outer.length === 0) return { x: 0, y: 0 };
  const cx = outer.reduce((a, p) => a + p.x, 0) / outer.length;
  const cy = outer.reduce((a, p) => a + p.y, 0) / outer.length;
  const centroid: Point2D = { x: cx, y: cy };

  if (cutouts.length === 0) return centroid;

  const hitCutout = cutouts.find((cut) => isPointInPolygon(centroid, cut));
  if (!hitCutout) return centroid;

  const minOuterY = Math.min(...outer.map((p) => p.y));
  const maxOuterY = Math.max(...outer.map((p) => p.y));
  const minOuterX = Math.min(...outer.map((p) => p.x));
  const maxOuterX = Math.max(...outer.map((p) => p.x));
  const minCutoutY = Math.min(...hitCutout.map((p) => p.y));
  const maxCutoutY = Math.max(...hitCutout.map((p) => p.y));
  const minCutoutX = Math.min(...hitCutout.map((p) => p.x));
  const maxCutoutX = Math.max(...hitCutout.map((p) => p.x));

  const bottomBand = maxOuterY - maxCutoutY;
  const topBand = minCutoutY - minOuterY;
  const rightBand = maxOuterX - maxCutoutX;
  const leftBand = minCutoutX - minOuterX;

  const candidates: Array<{ pt: Point2D; clearance: number }> = [
    { pt: { x: cx, y: maxCutoutY + bottomBand / 2 }, clearance: bottomBand },
    { pt: { x: cx, y: minOuterY + topBand / 2 }, clearance: topBand },
    { pt: { x: maxCutoutX + rightBand / 2, y: cy }, clearance: rightBand },
    { pt: { x: minOuterX + leftBand / 2, y: cy }, clearance: leftBand },
  ].sort((a, b) => b.clearance - a.clearance);

  for (const cand of candidates) {
    if (
      cand.clearance > 0 &&
      isPointInPolygon(cand.pt, outer) &&
      !cutouts.some((cut) => isPointInPolygon(cand.pt, cut))
    ) {
      return cand.pt;
    }
  }

  return centroid;
}
