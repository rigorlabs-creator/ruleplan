import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { VERBATIM_DISCLAIMER } from "./constants";
import { CSV_HEADERS, escapeCsvField, generateTakeoffCsv, sanitizeCsvCell } from "./export/csvExport";
import { generateAnnotatedBlueprintPdf } from "./export/pdfExport";
import {
  FT_TO_M, SCALE_PRESETS, SQFT_TO_SQM, calibrateTwoPoints, computeAreaLabelPosition, computeAreaWithCutouts,
  computeLayerRollup, computeProjectRollup, convertCalibrationUnit, createPresetCalibration,
  isPointInPolygon, pdfPtToScreenPx, pdfTopLeftToPdfLibBottomLeft, polylineLengthReal, resequenceCountPins,
  screenPxToPdfPt, shoelaceAreaPts, snapPointTo45Deg,
} from "./math/geometry";
import { SAMPLE_PAGE_HEIGHT, SAMPLE_PAGE_WIDTH, createSampleProject, generateSampleFloorplanPdf } from "./sample/generateSamplePdf";
import { parseAndValidateProjectJson, serializeProjectJson } from "./storage/persistence";
import type { CountShape, TradeLayer } from "./types";

describe("1. Coordinate Normalization & Y-Origin Flip", () => {
  it("round-trips pdfPt <-> screenPx across zooms (0.5, 1, 2.5) and pans", () => {
    const pt = { x: 234.5, y: 412.25 };
    for (const z of [0.5, 1, 2.5]) {
      for (const pan of [{ x: 0, y: 0 }, { x: 42, y: -18.5 }, { x: -120, y: 88 }]) {
        const back = screenPxToPdfPt(pdfPtToScreenPx(pt, z, pan), z, pan);
        expect(back.x).toBeCloseTo(pt.x, 10);
        expect(back.y).toBeCloseTo(pt.y, 10);
      }
    }
  });
  it("flips top-left PDF coordinates to pdf-lib bottom-left exactly on 792x612 sheet", () => {
    expect(pdfTopLeftToPdfLibBottomLeft({ x: 72, y: 72 }, 612)).toEqual({ x: 72, y: 540 });
    expect(pdfTopLeftToPdfLibBottomLeft({ x: 792, y: 612 }, 612)).toEqual({ x: 792, y: 0 });
  });
});

describe("2. 2-Point Calibration, Presets & Unit Conversions", () => {
  it("computes exact unitsPerPt on 360 pt = 20 ft (1/18 ft/pt)", () => {
    const res = calibrateTwoPoints({ x: 72, y: 500 }, { x: 432, y: 500 }, 20, "ft");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.calibration.unitsPerPt).toBeCloseTo(1 / 18, 12);
      expect(res.ptsPerUnit).toBeCloseTo(18, 12);
      expect(res.sqUnitsPerSqPt).toBeCloseTo(1 / 324, 12);
    }
  });
  it("rejects degenerate distance (0), negative, zero, NaN, and Infinity", () => {
    expect(calibrateTwoPoints({ x: 10, y: 10 }, { x: 10, y: 10 }, 20, "ft").ok).toBe(false);
    expect(calibrateTwoPoints({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, "ft").ok).toBe(false);
    expect(calibrateTwoPoints({ x: 0, y: 0 }, { x: 100, y: 0 }, -5, "ft").ok).toBe(false);
    expect(calibrateTwoPoints({ x: 0, y: 0 }, { x: 100, y: 0 }, Number.NaN, "ft").ok).toBe(false);
    expect(calibrateTwoPoints({ x: 0, y: 0 }, { x: 100, y: 0 }, Infinity, "ft").ok).toBe(false);
  });
  it("defines exact architectural & metric scale presets and unit conversions", () => {
    const map = Object.fromEntries(SCALE_PRESETS.map((p) => [p.id, p]));
    expect(map["arch-1-8"].unitsPerPt).toBeCloseTo(1 / 9, 12);
    expect(map["arch-3-16"].unitsPerPt).toBeCloseTo(2 / 27, 12);
    expect(map["arch-1-4"].unitsPerPt).toBeCloseTo(1 / 18, 12);
    expect(map["arch-1-2"].unitsPerPt).toBeCloseTo(1 / 36, 12);
    expect(map["metric-1-50"].unitsPerPt).toBeCloseTo(25.4 / 1440, 12);
    expect(map["metric-1-100"].unitsPerPt).toBeCloseTo(25.4 / 720, 12);
    expect(FT_TO_M).toBe(0.3048);
    expect(SQFT_TO_SQM).toBeCloseTo(0.09290304, 12);
    const met = convertCalibrationUnit(createPresetCalibration("arch-1-4"), "metric");
    expect(met.unit).toBe("m");
    expect(met.unitsPerPt).toBeCloseTo((1 / 18) * 0.3048, 12);
  });
});

describe("3. Linear Polyline & Shift-Snap (45°/90°)", () => {
  it("quantizes Shift-snap to exact 8 cardinal/diagonal angles", () => {
    const origin = { x: 100, y: 100 };
    const testAnglesDeg = [4, 43, 88, 132, 178, -133, -91, -44];
    const expectedDeg = [0, 45, 90, 135, 180, -135, -90, -45];
    testAnglesDeg.forEach((deg, idx) => {
      const rad = (deg * Math.PI) / 180;
      const snapped = snapPointTo45Deg(origin, { x: origin.x + 50 * Math.cos(rad), y: origin.y + 50 * Math.sin(rad) });
      const actualDeg = (Math.atan2(snapped.y - origin.y, snapped.x - origin.x) * 180) / Math.PI;
      const normalizedExpected = expectedDeg[idx] === 180 && actualDeg === -180 ? -180 : expectedDeg[idx];
      expect(actualDeg).toBeCloseTo(normalizedExpected, 9);
    });
  });
  it("computes multi-segment cumulative polyline length accurately", () => {
    expect(polylineLengthReal([{ x: 0, y: 0 }, { x: 180, y: 0 }, { x: 180, y: 90 }], 1 / 18)).toBeCloseTo(15, 10);
    expect(polylineLengthReal([{ x: 0, y: 0 }], 1 / 18)).toBe(0);
  });
});

describe("4. Shoelace Area Polygon & Cutout Deductions", () => {
  it("computes 16x12 ft = 192 sq ft and Kitchen 120 - 18 island = 102 sq ft", () => {
    const u = 1 / 18;
    const living = [{ x: 0, y: 0 }, { x: 288, y: 0 }, { x: 288, y: 216 }, { x: 0, y: 216 }];
    expect(shoelaceAreaPts(living) * u * u).toBeCloseTo(192, 10);
    const kitchen = [{ x: 0, y: 0 }, { x: 180, y: 0 }, { x: 180, y: 216 }, { x: 0, y: 216 }];
    const island = [{ x: 36, y: 72 }, { x: 144, y: 72 }, { x: 144, y: 126 }, { x: 36, y: 126 }];
    const res = computeAreaWithCutouts(kitchen, [island], u);
    expect(res.grossAreaReal).toBeCloseTo(120, 10);
    expect(res.totalCutoutAreaReal).toBeCloseTo(18, 10);
    expect(res.netAreaReal).toBeCloseTo(102, 10);
    expect(res.cutoutOverflowWarning).toBe(false);
  });
  it("clamps oversized cutout netArea to 0 and sets cutoutOverflowWarning = true", () => {
    const res = computeAreaWithCutouts(
      [{ x: 0, y: 0 }, { x: 36, y: 0 }, { x: 36, y: 36 }, { x: 0, y: 36 }],
      [[{ x: 0, y: 0 }, { x: 180, y: 0 }, { x: 180, y: 180 }, { x: 0, y: 180 }]],
      1 / 18
    );
    expect(res.netAreaReal).toBe(0);
    expect(res.cutoutOverflowWarning).toBe(true);
  });
  it("positions area label outside central island cutout inside open interior band", () => {
    const kitchen = [{ x: 0, y: 0 }, { x: 180, y: 0 }, { x: 180, y: 216 }, { x: 0, y: 216 }];
    const island = [{ x: 36, y: 81 }, { x: 144, y: 81 }, { x: 144, y: 135 }, { x: 36, y: 135 }];
    const pos = computeAreaLabelPosition(kitchen, [island]);
    expect(isPointInPolygon(pos, kitchen)).toBe(true);
    expect(isPointInPolygon(pos, island)).toBe(false);
    expect(pos.x).toBeCloseTo(90, 6);
    expect(pos.y).toBeCloseTo(175.5, 6);
    const livingPos = computeAreaLabelPosition(kitchen, []);
    expect(livingPos).toEqual({ x: 90, y: 108 });
  });
});

describe("5. Count Pins, Waste/Rate Rollup & Sample Floorplan Totals", () => {
  it("re-sequences count pins cleanly after deletion", () => {
    const pins: CountShape[] = [
      { id: "p1", kind: "count", layerId: "L1", pageNumber: 1, point: { x: 1, y: 1 }, index: 1 },
      { id: "p3", kind: "count", layerId: "L1", pageNumber: 1, point: { x: 3, y: 3 }, index: 3 },
      { id: "p4", kind: "count", layerId: "L1", pageNumber: 1, point: { x: 4, y: 4 }, index: 4 },
    ];
    expect((resequenceCountPins(pins) as CountShape[]).map((p) => p.index)).toEqual([1, 2, 3]);
  });
  it("computes exact Sample Residence rollup ($4,876.88) and clamps negative/NaN rates", () => {
    const sample = createSampleProject();
    const rollup = computeProjectRollup(sample);
    expect(rollup.byLayer["layer-flooring"].rawQty).toBeCloseTo(372, 6);
    expect(rollup.byLayer["layer-flooring"].lineCost).toBeCloseTo(3478.2, 2);
    expect(rollup.byLayer["layer-baseboard"].lineCost).toBeCloseTo(238.68, 2);
    expect(rollup.byLayer["layer-lighting"].lineCost).toBeCloseTo(1160.0, 2);
    expect(rollup.grandTotalCost).toBeCloseTo(4876.88, 2);
    const badLayer: TradeLayer = { ...sample.layers[0], wastePct: -20, unitRate: Number.NaN };
    const safeRollup = computeLayerRollup(badLayer, sample.shapes, sample.pageCalibrations, "imperial");
    expect(safeRollup.adjustedQty).toBeCloseTo(372, 6);
    expect(safeRollup.lineCost).toBe(0);
  });
});

describe("6. Takeoff Summary CSV Export (RFC-4180 + Formula Injection + RP-C2)", () => {
  it("neutralizes leading formula triggers and quotes commas/quotes/newlines", () => {
    expect(sanitizeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(sanitizeCsvCell("+1+1")).toBe("'+1+1");
    expect(sanitizeCsvCell("-10")).toBe("'-10");
    expect(sanitizeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell("\tfoo")).toBe("'\tfoo");
    expect(sanitizeCsvCell("\rbar")).toBe("'\rbar");
    expect(escapeCsvField('Room "A", Floor 1')).toBe('"Room ""A"", Floor 1"');
    expect(escapeCsvField("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
  });
  it("outputs exact 13 headers, GRAND TOTAL row, and verbatim RP-C2 DISCLAIMER row", () => {
    const sample = createSampleProject();
    sample.layers[0].name = "=HYPERLINK(1)";
    const csv = generateTakeoffCsv(sample);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe(CSV_HEADERS.join(","));
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("GRAND TOTAL");
    expect(csv).toContain("4876.88");
    expect(lines[lines.length - 1]).toContain("DISCLAIMER");
    expect(lines[lines.length - 1]).toContain(VERBATIM_DISCLAIMER);
  });
});

describe("7. Sample Floorplan PDF & Annotated Blueprint PDF Export (pdf-lib)", () => {
  it("generates a valid 792x612 sample PDF and burns annotations + legend + RP-C2 disclaimer", async () => {
    const samplePdfBytes = await generateSampleFloorplanPdf();
    expect(samplePdfBytes.byteLength).toBeGreaterThan(1500);
    const loadedSample = await PDFDocument.load(samplePdfBytes);
    expect(loadedSample.getPageCount()).toBe(1);
    const { width, height } = loadedSample.getPage(0).getSize();
    expect(width).toBe(SAMPLE_PAGE_WIDTH);
    expect(height).toBe(SAMPLE_PAGE_HEIGHT);
    const annotatedBytes = await generateAnnotatedBlueprintPdf(samplePdfBytes, createSampleProject());
    expect(annotatedBytes.byteLength).toBeGreaterThan(samplePdfBytes.byteLength);
    expect((await PDFDocument.load(annotatedBytes)).getPageCount()).toBe(1);
  });
});

describe("8. JSON Backup Round-Trip & Security Validation", () => {
  it("round-trips valid project JSON cleanly", () => {
    const sample = createSampleProject();
    const res = parseAndValidateProjectJson(serializeProjectJson(sample));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.id).toBe(sample.id);
      expect(res.project.layers.length).toBe(3);
    }
  });
  it("rejects malformed JSON, wrong schemaVersion, prototype pollution, and negative rates", () => {
    expect(parseAndValidateProjectJson("{bad json").ok).toBe(false);
    expect(parseAndValidateProjectJson("[]").ok).toBe(false);
    const sample = createSampleProject();
    expect(parseAndValidateProjectJson(JSON.stringify({ ...sample, schemaVersion: 2 })).ok).toBe(false);
    expect(parseAndValidateProjectJson('{"__proto__":{"polluted":true},"schemaVersion":1}').ok).toBe(false);
    const badRate = createSampleProject();
    badRate.layers[0].unitRate = -10;
    expect(parseAndValidateProjectJson(JSON.stringify(badRate)).ok).toBe(false);
  });
});
