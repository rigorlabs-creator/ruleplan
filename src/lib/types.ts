export interface Point2D {
  x: number;
  y: number;
}

export type UnitSystem = "imperial" | "metric";
export type ImperialDisplayFormat = "ft-in" | "decimal-ft";
export type MeasureType = "linear" | "area" | "count";
export type ToolMode = "select" | "calibrate" | "linear" | "area" | "cutout" | "count";

export interface PageCalibration {
  mode: "preset" | "two_point";
  presetId?: string;
  label?: string;
  unitsPerPt: number;
  unit: "ft" | "m";
  referencePoints?: [Point2D, Point2D];
  knownDistance?: number;
}

export interface TradeLayer {
  id: string;
  name: string;
  tradeType: string;
  measureType: MeasureType;
  color: string;
  wastePct: number;
  unitRate: number;
  visible: boolean;
  notes?: string;
}

export interface LinearShape {
  id: string;
  kind: "linear";
  layerId: string;
  pageNumber: number;
  points: Point2D[];
  label?: string;
}

export interface AreaShape {
  id: string;
  kind: "area";
  layerId: string;
  pageNumber: number;
  outer: Point2D[];
  cutouts: Point2D[][];
  label?: string;
}

export interface CountShape {
  id: string;
  kind: "count";
  layerId: string;
  pageNumber: number;
  point: Point2D;
  index: number;
  note?: string;
}

export type MeasurementShape = LinearShape | AreaShape | CountShape;

export interface PdfMeta {
  filename: string;
  pageCount: number;
  isSample: boolean;
}

export interface RulePlanProjectV1 {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  unitSystem: UnitSystem;
  pdfMeta: PdfMeta;
  pageCalibrations: Record<number, PageCalibration>;
  layers: TradeLayer[];
  shapes: MeasurementShape[];
}

export interface TradePreset {
  id: string;
  name: string;
  tradeType: string;
  measureType: MeasureType;
  color: string;
  wastePct: number;
  unitRate: number;
}

export interface AreaComputation {
  grossAreaReal: number;
  totalCutoutAreaReal: number;
  netAreaReal: number;
  cutoutOverflowWarning: boolean;
  outerPerimeterReal: number;
}

export interface LayerRollup {
  layerId: string;
  shapeCount: number;
  pages: number[];
  rawQty: number;
  adjustedQty: number;
  lineCost: number;
  unitLabel: string;
  hasCutoutOverflow: boolean;
}

export interface ProjectRollup {
  byLayer: Record<string, LayerRollup>;
  totalLinear: number;
  totalArea: number;
  totalCount: number;
  grandTotalCost: number;
}
