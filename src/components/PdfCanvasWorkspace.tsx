import React, { useEffect, useRef, useState } from "react";
import type * as pdfjsLib from "pdfjs-dist";
import {
  calibrateTwoPoints,
  computeAreaLabelPosition,
  computeAreaWithCutouts,
  convertCalibrationUnit,
  formatArea,
  formatLength,
  isPointInPolygon,
  polylineLengthReal,
  snapPointTo45Deg,
} from "../lib/math/geometry";
import { renderPdfPageToCanvas } from "../lib/pdf/pdfRenderer";
import type {
  AreaShape,
  ImperialDisplayFormat,
  MeasurementShape,
  PageCalibration,
  Point2D,
  ToolMode,
  TradeLayer,
  UnitSystem,
} from "../lib/types";

interface PdfCanvasWorkspaceProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  tool: ToolMode;
  unitSystem: UnitSystem;
  imperialFormat: ImperialDisplayFormat;
  calibration?: PageCalibration;
  layers: TradeLayer[];
  activeLayerId: string;
  shapes: MeasurementShape[];
  selectedShapeId: string | null;
  onSelectShape: (id: string | null) => void;
  onCommitLinear: (points: Point2D[]) => void;
  onCommitArea: (outer: Point2D[]) => void;
  onCommitCutout: (cutout: Point2D[], targetAreaId: string) => void;
  onCommitCount: (pt: Point2D) => void;
  onApplyCalibration: (cal: PageCalibration) => void;
  onDeleteSelectedShape: () => void;
  onWarnUncalibrated: () => void;
  onToast: (msg: string, tone?: "default" | "warn" | "danger") => void;
}

export const PdfCanvasWorkspace: React.FC<PdfCanvasWorkspaceProps> = ({
  pdfDoc, pageNumber, zoom, tool, unitSystem, imperialFormat, calibration, layers, activeLayerId,
  shapes, selectedShapeId, onSelectShape, onCommitLinear, onCommitArea, onCommitCutout,
  onCommitCount, onApplyCalibration, onDeleteSelectedShape, onWarnUncalibrated, onToast,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pageDims, setPageDims] = useState({ widthPt: 792, heightPt: 612 });
  const [rendering, setRendering] = useState(true);
  const [draftPoints, setDraftPoints] = useState<Point2D[]>([]);
  const [cursorPt, setCursorPt] = useState<Point2D | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [calPair, setCalPair] = useState<[Point2D, Point2D] | null>(null);
  const [calDistanceInput, setCalDistanceInput] = useState("20");
  const [calUnitInput, setCalUnitInput] = useState<"ft" | "m">(unitSystem === "imperial" ? "ft" : "m");

  useEffect(() => { setCalUnitInput(unitSystem === "imperial" ? "ft" : "m"); }, [unitSystem]);
  useEffect(() => { setDraftPoints([]); setCursorPt(null); setCalPair(null); }, [tool, pageNumber]);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderPdfPageToCanvas(pdfDoc, pageNumber, canvas, zoom)
      .then((dims) => { if (!cancelled) { setPageDims(dims); setRendering(false); } })
      .catch(() => { if (!cancelled) setRendering(false); });
    return () => { cancelled = true; };
  }, [pdfDoc, pageNumber, zoom]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShiftHeld(true);
      if (e.key === "Escape") {
        if (draftPoints.length > 0 || calPair) { setDraftPoints([]); setCalPair(null); }
        else if (selectedShapeId) onSelectShape(null);
      }
      if (e.key === "Enter" && draftPoints.length >= 2) finishDraft();
      if ((e.key === "Delete" || e.key === "Backspace") && selectedShapeId) {
        const tag = (document.activeElement?.tagName ?? "").toLowerCase();
        if (tag !== "input" && tag !== "textarea" && tag !== "select") { e.preventDefault(); onDeleteSelectedShape(); }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.key === "Shift") setShiftHeld(false); };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => { window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); };
  });

  const displayCal = calibration ? convertCalibrationUnit(calibration, unitSystem) : undefined;
  const layerMap = new Map(layers.map((l) => [l.id, l]));
  const pageShapes = shapes.filter((s) => s.pageNumber === pageNumber);

  const clientToPdfPt = (e: React.MouseEvent<SVGSVGElement>): Point2D => {
    const rect = svgRef.current!.getBoundingClientRect();
    const raw: Point2D = {
      x: ((e.clientX - rect.left) / rect.width) * pageDims.widthPt,
      y: ((e.clientY - rect.top) / rect.height) * pageDims.heightPt,
    };
    if (shiftHeld && draftPoints.length > 0) return snapPointTo45Deg(draftPoints[draftPoints.length - 1], raw);
    return raw;
  };

  const finishDraft = () => {
    if (tool === "linear" && draftPoints.length >= 2) {
      onCommitLinear(draftPoints); setDraftPoints([]); setCursorPt(null);
    } else if (tool === "area" && draftPoints.length >= 3) {
      onCommitArea(draftPoints); setDraftPoints([]); setCursorPt(null);
    } else if (tool === "cutout" && draftPoints.length >= 3) {
      const areaShapes = pageShapes.filter((s): s is AreaShape => s.kind === "area");
      const centroid: Point2D = {
        x: draftPoints.reduce((a, p) => a + p.x, 0) / draftPoints.length,
        y: draftPoints.reduce((a, p) => a + p.y, 0) / draftPoints.length,
      };
      const target =
        areaShapes.find((a) => a.layerId === activeLayerId && isPointInPolygon(centroid, a.outer)) ??
        areaShapes.find((a) => isPointInPolygon(centroid, a.outer)) ??
        areaShapes.find((a) => a.layerId === activeLayerId) ?? areaShapes[0];
      if (!target) onToast("Draw an outer Area polygon first before adding a Cutout deduction.", "warn");
      else onCommitCutout(draftPoints, target.id);
      setDraftPoints([]); setCursorPt(null);
    }
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool === "select") { if (e.target === svgRef.current) onSelectShape(null); return; }
    const pt = clientToPdfPt(e);
    if (tool === "calibrate") {
      if (draftPoints.length === 0) { setDraftPoints([pt]); setCalPair(null); }
      else { setCalPair([draftPoints[0], pt]); setDraftPoints([]); }
      return;
    }
    if (!displayCal && (tool === "linear" || tool === "area" || tool === "cutout")) { onWarnUncalibrated(); return; }
    if (tool === "count") { onCommitCount(pt); return; }
    if (tool === "linear" || tool === "area" || tool === "cutout") setDraftPoints((prev) => [...prev, pt]);
  };

  const handleSvgDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool === "linear" || tool === "area" || tool === "cutout") { e.preventDefault(); finishDraft(); }
  };

  const handleSubmitCalibration = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calPair) return;
    const dist = parseFloat(calDistanceInput);
    const res = calibrateTwoPoints(calPair[0], calPair[1], dist, calUnitInput);
    if (!res.ok) { onToast(res.error, "danger"); return; }
    onApplyCalibration(res.calibration); setCalPair(null); setDraftPoints([]);
  };

  let liveHudText = "";
  if (tool === "calibrate") {
    liveHudText = draftPoints.length === 0
      ? "Calibrate: Click first known reference point on sheet · Esc to cancel"
      : "Calibrate: Click second reference point (Hold Shift to snap 45°/90°) · Esc to cancel";
  } else if ((tool === "linear" || tool === "area" || tool === "cutout") && draftPoints.length > 0) {
    const previewPts = cursorPt ? [...draftPoints, cursorPt] : draftPoints;
    if (tool === "linear" && displayCal) {
      const len = polylineLengthReal(previewPts, displayCal.unitsPerPt);
      liveHudText = `Linear: ${formatLength(len, unitSystem, imperialFormat)} · ${shiftHeld ? "45°/90° Snap ON" : "Hold Shift to snap"} · Double-click / Enter to finish · Esc`;
    } else if ((tool === "area" || tool === "cutout") && displayCal) {
      const res = computeAreaWithCutouts(previewPts, [], displayCal.unitsPerPt);
      liveHudText = `${tool === "cutout" ? "Cutout" : "Area"}: ${formatArea(res.netAreaReal, unitSystem)} · Double-click / Enter to close · Esc`;
    }
  }

  const stageW = pageDims.widthPt * zoom, stageH = pageDims.heightPt * zoom;

  return (
    <div className="rp-canvas-mat">
      {rendering && (
        <div style={{ position: "absolute", top: "16px", left: "50%", transform: "translateX(-50%)", background: "var(--rp-bg)", border: "1px solid var(--rp-border-strong)", borderRadius: "999px", padding: "6px 14px", fontSize: "12px", color: "var(--rp-ink-muted)", zIndex: 20 }}>
          Rendering sheet locally…
        </div>
      )}
      <div className="rp-sheet-stage" style={{ width: `${stageW}px`, height: `${stageH}px` }}>
        <canvas ref={canvasRef} className="rp-pdf-canvas" />
        <svg ref={svgRef} className="rp-svg-overlay" viewBox={`0 0 ${pageDims.widthPt} ${pageDims.heightPt}`} style={{ cursor: tool === "select" ? "default" : "crosshair" }} onClick={handleSvgClick} onDoubleClick={handleSvgDoubleClick} onMouseMove={(e) => { if (tool !== "select") setCursorPt(clientToPdfPt(e)); }}>
          <defs>
            <pattern id="rp-cutout-hatch" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#BE123C" strokeOpacity="0.28" strokeWidth="2" />
            </pattern>
          </defs>
          {pageShapes.map((shape) => {
            const layer = layerMap.get(shape.layerId);
            if (!layer || !layer.visible) return null;
            const isSelected = shape.id === selectedShapeId;
            if (shape.kind === "linear") {
              const ptsStr = shape.points.map((p) => `${p.x},${p.y}`).join(" ");
              const len = displayCal ? polylineLengthReal(shape.points, displayCal.unitsPerPt) : 0;
              const mid = shape.points[Math.floor(shape.points.length / 2)];
              return (
                <g key={shape.id} onClick={(e) => { if (tool === "select") { e.stopPropagation(); onSelectShape(shape.id); } }} style={{ cursor: tool === "select" ? "pointer" : "inherit" }}>
                  <polyline points={ptsStr} fill="none" stroke={layer.color} strokeWidth={isSelected ? 3 : 2} vectorEffect="non-scaling-stroke" />
                  {shape.points.map((pt, i) => <circle key={i} cx={pt.x} cy={pt.y} r={4 / zoom} fill={layer.color} stroke="#FFFFFF" strokeWidth={1.5 / zoom} />)}
                  {displayCal && mid && (
                    <text
                      x={mid.x + 6 / zoom}
                      y={mid.y - 6 / zoom}
                      fill={layer.color}
                      fontSize={11 / zoom}
                      fontWeight={700}
                      fontFamily="var(--rp-font-mono)"
                      paintOrder="stroke"
                      stroke="#FFFFFF"
                      strokeWidth={3.5 / zoom}
                      strokeLinejoin="round"
                    >
                      {formatLength(len, unitSystem, imperialFormat)}
                    </text>
                  )}
                </g>
              );
            }
            if (shape.kind === "area") {
              const outerStr = shape.outer.map((p) => `${p.x},${p.y}`).join(" ");
              const areaRes = displayCal ? computeAreaWithCutouts(shape.outer, shape.cutouts, displayCal.unitsPerPt) : null;
              const labelPos = computeAreaLabelPosition(shape.outer, shape.cutouts);
              return (
                <g key={shape.id} onClick={(e) => { if (tool === "select") { e.stopPropagation(); onSelectShape(shape.id); } }} style={{ cursor: tool === "select" ? "pointer" : "inherit" }}>
                  <polygon points={outerStr} fill={layer.color} fillOpacity={0.18} stroke={layer.color} strokeWidth={isSelected ? 3 : 2} vectorEffect="non-scaling-stroke" />
                  {shape.cutouts.map((cut, cIdx) => <polygon key={cIdx} points={cut.map((p) => `${p.x},${p.y}`).join(" ")} fill="url(#rp-cutout-hatch)" stroke="#BE123C" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />)}
                  {isSelected && shape.outer.map((pt, i) => <circle key={i} cx={pt.x} cy={pt.y} r={4 / zoom} fill={layer.color} stroke="#FFFFFF" strokeWidth={1.5 / zoom} />)}
                  {areaRes && (
                    <text
                      x={labelPos.x}
                      y={labelPos.y}
                      textAnchor="middle"
                      fill={layer.color}
                      fontSize={11 / zoom}
                      fontWeight={700}
                      fontFamily="var(--rp-font-mono)"
                      paintOrder="stroke"
                      stroke="#FFFFFF"
                      strokeWidth={3.5 / zoom}
                      strokeLinejoin="round"
                    >
                      {formatArea(areaRes.netAreaReal, unitSystem)}
                    </text>
                  )}
                </g>
              );
            }
            if (shape.kind === "count") {
              return (
                <g key={shape.id} onClick={(e) => { if (tool === "select") { e.stopPropagation(); onSelectShape(shape.id); } }} style={{ cursor: tool === "select" ? "pointer" : "inherit" }}>
                  <circle cx={shape.point.x} cy={shape.point.y} r={9 / zoom} fill={layer.color} stroke={isSelected ? "#0F172A" : "#FFFFFF"} strokeWidth={2 / zoom} />
                  <text x={shape.point.x} y={shape.point.y + 3.5 / zoom} textAnchor="middle" fill="#FFFFFF" fontSize={9.5 / zoom} fontWeight={700} fontFamily="var(--rp-font-mono)">{shape.index}</text>
                </g>
              );
            }
            return null;
          })}
          {draftPoints.length > 0 && (
            <g>
              <polyline points={[...draftPoints, ...(cursorPt ? [cursorPt] : [])].map((p) => `${p.x},${p.y}`).join(" ")} fill={tool === "area" || tool === "cutout" ? (tool === "cutout" ? "#BE123C" : "#1D4ED8") : "none"} fillOpacity={tool === "area" || tool === "cutout" ? 0.14 : 0} stroke={tool === "cutout" ? "#BE123C" : "#1D4ED8"} strokeWidth={2} strokeDasharray={tool === "calibrate" || tool === "cutout" ? "6 4" : undefined} vectorEffect="non-scaling-stroke" />
              {draftPoints.map((pt, i) => <circle key={i} cx={pt.x} cy={pt.y} r={4 / zoom} fill={tool === "cutout" ? "#BE123C" : "#1D4ED8"} stroke="#FFFFFF" strokeWidth={1.5 / zoom} />)}
            </g>
          )}
          {calPair && (
            <g>
              <line x1={calPair[0].x} y1={calPair[0].y} x2={calPair[1].x} y2={calPair[1].y} stroke="#1D4ED8" strokeWidth={2.5} strokeDasharray="6 3" vectorEffect="non-scaling-stroke" />
              <circle cx={calPair[0].x} cy={calPair[0].y} r={5 / zoom} fill="#1D4ED8" stroke="#FFF" strokeWidth={1.5 / zoom} />
              <circle cx={calPair[1].x} cy={calPair[1].y} r={5 / zoom} fill="#1D4ED8" stroke="#FFF" strokeWidth={1.5 / zoom} />
            </g>
          )}
        </svg>
      </div>
      {calPair && (
        <form className="rp-cal-dialog" onSubmit={handleSubmitCalibration}>
          <strong style={{ fontSize: "13px" }}>Known Distance:</strong>
          <input type="number" step="any" min="0.01" className="rp-input rp-input--mono" style={{ width: "92px" }} value={calDistanceInput} onChange={(e) => setCalDistanceInput(e.target.value)} aria-label="Known distance" autoFocus />
          <select className="rp-input" value={calUnitInput} onChange={(e) => setCalUnitInput(e.target.value as "ft" | "m")} aria-label="Calibration unit">
            <option value="ft">ft</option>
            <option value="m">m</option>
          </select>
          <button type="submit" className="rp-btn rp-btn--primary rp-btn--sm">Apply Scale</button>
          <button type="button" className="rp-btn rp-btn--sm" onClick={() => setCalPair(null)}>Cancel</button>
        </form>
      )}
      {selectedShapeId && tool === "select" && (
        <div className="rp-live-hud" role="region" aria-label="Selected measurement actions">
          <span>Measurement selected</span>
          <button type="button" className="rp-btn rp-btn--sm rp-btn--danger" onClick={onDeleteSelectedShape}>Delete (Del)</button>
        </div>
      )}
      {liveHudText && (
        <div className="rp-live-hud" role="status" aria-live="polite">
          <span>{liveHudText}</span>
          {draftPoints.length >= (tool === "linear" ? 2 : 3) && tool !== "calibrate" && (
            <button type="button" className="rp-btn rp-btn--sm rp-btn--primary" onClick={finishDraft}>Finish</button>
          )}
        </div>
      )}
    </div>
  );
};
