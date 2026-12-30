import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { initCheckoutKit, type CheckoutKitInstance } from "./checkout/checkout-kit";
import { createRulePlanCheckoutConfig } from "./checkout/config";
import {
  AreaIcon, ChevronDownIcon, CountPinIcon, CutoutIcon, FitIcon, LinearIcon, LockIcon,
  RedoIcon, RulePlanLogo, RulerIcon, SelectIcon, UndoIcon, ZoomInIcon, ZoomOutIcon,
} from "./components/Icons";
import { LicensesPage, PrivacyPage, TermsPage } from "./components/LegalPages";
import { PdfCanvasWorkspace } from "./components/PdfCanvasWorkspace";
import { TradeLayersDrawer } from "./components/TradeLayersDrawer";
import { FREE_MAX_LAYERS, FREE_MAX_PAGES, FREE_MAX_PROJECTS, TRADE_COLOR_PALETTE, VERBATIM_DISCLAIMER } from "./lib/constants";
import { generateTakeoffCsv, getCsvExportFilename } from "./lib/export/csvExport";
import { generateAnnotatedBlueprintPdf, getAnnotatedPdfFilename } from "./lib/export/pdfExport";
import { SCALE_PRESETS, computeProjectRollup, createPresetCalibration, formatCurrency, resequenceCountPins } from "./lib/math/geometry";
import { loadPdfFromBytes, type LoadedPdfDocument } from "./lib/pdf/pdfRenderer";
import { createSampleProject, generateSampleFloorplanPdf } from "./lib/sample/generateSamplePdf";
import { listSavedProjects, parseAndValidateProjectJson, saveCustomPreset, saveProjectToDb, serializeProjectJson } from "./lib/storage/persistence";
import type { ImperialDisplayFormat, PageCalibration, Point2D, RulePlanProjectV1, ToolMode, TradeLayer, UnitSystem } from "./lib/types";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [pathname, setPathname] = useState<string>(() => typeof window !== "undefined" ? window.location.pathname : "/");
  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const navigate = useCallback((nextPath: string) => {
    if (typeof window !== "undefined") { window.history.pushState({}, "", nextPath); setPathname(nextPath); window.scrollTo(0, 0); }
  }, []);

  if (pathname === "/terms") return <TermsPage onNavigate={navigate} />;
  if (pathname === "/privacy") return <PrivacyPage onNavigate={navigate} />;
  if (pathname === "/licenses") return <LicensesPage onNavigate={navigate} />;
  return <WorkbenchApp onNavigate={navigate} />;
}

const WorkbenchApp: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const [isPro, setIsPro] = useState(false);
  const checkoutRef = useRef<CheckoutKitInstance | null>(null);
  const pillSlotRef = useRef<HTMLDivElement | null>(null);
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDocument | null>(null);
  const [project, setProject] = useState<RulePlanProjectV1 | null>(null);
  const [pastHistory, setPastHistory] = useState<RulePlanProjectV1[]>([]);
  const [futureHistory, setFutureHistory] = useState<RulePlanProjectV1[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1.0);
  const [tool, setTool] = useState<ToolMode>("select");
  const [imperialFormat, setImperialFormat] = useState<ImperialDisplayFormat>("decimal-ft");
  const [activeLayerId, setActiveLayerId] = useState<string>("");
  const [expandedLayerId, setExpandedLayerId] = useState<string | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [openPopover, setOpenPopover] = useState<"scale" | "export" | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "default" | "warn" | "danger"; actionLabel?: string; onAction?: () => void } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string, tone: "default" | "warn" | "danger" = "default", actionLabel?: string, onAction?: () => void) => {
    setToast({ message, tone, actionLabel, onAction });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const config = createRulePlanCheckoutConfig((proStatus) => { setIsPro(proStatus); document.body.dataset.plan = proStatus ? "pro" : "free"; });
    const kit = initCheckoutKit(config, { pillContainer: pillSlotRef.current });
    checkoutRef.current = kit;
    setIsPro(kit.isPro());
    document.body.dataset.plan = kit.isPro() ? "pro" : "free";
    void kit.revalidateIfStale();
    return () => { kit.destroy(); checkoutRef.current = null; };
  }, []);

  const openProModal = useCallback(() => { setOpenPopover(null); checkoutRef.current?.open(); }, []);

  const handleLoadSample = useCallback(async () => {
    setLoadError(null); setLoadingPdf(true); setOpenPopover(null);
    try {
      const pdfBytes = await generateSampleFloorplanPdf();
      const loaded = await loadPdfFromBytes(pdfBytes);
      const sampleProj = createSampleProject();
      setLoadedPdf(loaded); setProject(sampleProj); setPastHistory([]); setFutureHistory([]);
      setCurrentPage(1); setZoom(1.0); setTool("select"); setActiveLayerId(sampleProj.layers[0].id);
      setExpandedLayerId(null); setSelectedShapeId(null);
    } catch {
      setLoadError("Could not initialize the sample floorplan PDF. Please reload and try again.");
    } finally { setLoadingPdf(false); }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("sample") === "1") {
      void handleLoadSample();
    }
  }, [handleLoadSample]);

  useEffect(() => {
    if (!project) return;
    const timer = setTimeout(() => { void saveProjectToDb(project); }, 500);
    return () => clearTimeout(timer);
  }, [project]);

  const commitProjectChange = useCallback((updater: (prev: RulePlanProjectV1) => RulePlanProjectV1) => {
    setProject((prev) => {
      if (!prev) return prev;
      const next = { ...updater(prev), updatedAt: new Date().toISOString() };
      setPastHistory((h) => [...h.slice(-24), prev]);
      setFutureHistory([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (pastHistory.length === 0 || !project) return;
    const previous = pastHistory[pastHistory.length - 1];
    setPastHistory((h) => h.slice(0, -1)); setFutureHistory((f) => [project, ...f]); setProject(previous);
  }, [pastHistory, project]);

  const handleRedo = useCallback(() => {
    if (futureHistory.length === 0 || !project) return;
    const next = futureHistory[0];
    setFutureHistory((f) => f.slice(1)); setPastHistory((h) => [...h, project]); setProject(next);
  }, [futureHistory, project]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";
      if (e.key === "Escape") { setOpenPopover(null); setMobileDrawerOpen(false); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey && !inInput) { e.preventDefault(); handleUndo(); return; }
      if ((((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") || ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "z")) && !inInput) { e.preventDefault(); handleRedo(); return; }
      if (inInput || !project) return;
      const k = e.key.toLowerCase();
      if (k === "v") setTool("select"); else if (k === "s") setTool("calibrate");
      else if (k === "l") setTool("linear"); else if (k === "a") setTool("area");
      else if (k === "d") setTool("cutout"); else if (k === "c") setTool("count");
      else if (k === "0") setZoom(1.0);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, project]);

  const handleOpenLocalPdfFile = async (file: File) => {
    setLoadError(null); setOpenPopover(null);
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setLoadError("Could not open this PDF. Try an unencrypted PDF or load the sample floorplan."); return;
    }
    if (!isPro) {
      const saved = await listSavedProjects();
      if (saved.filter((p) => !p.pdfMeta.isSample).length >= FREE_MAX_PROJECTS && project && !project.pdfMeta.isSample) {
        openProModal(); return;
      }
    }
    setLoadingPdf(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const loaded = await loadPdfFromBytes(bytes);
      const now = new Date().toISOString();
      const newProj: RulePlanProjectV1 = {
        schemaVersion: 1, id: `proj-${Date.now()}`, name: file.name.replace(/\.pdf$/i, ""),
        createdAt: now, updatedAt: now, unitSystem: "imperial",
        pdfMeta: { filename: file.name, pageCount: loaded.pageCount, isSample: false },
        pageCalibrations: {},
        layers: [
          { id: "layer-1", name: "Flooring / Area", tradeType: "Flooring / Tile", measureType: "area", color: TRADE_COLOR_PALETTE[0].hex, wastePct: 10, unitRate: 0, visible: true },
          { id: "layer-2", name: "Walls / Linear", tradeType: "Framing / Walls", measureType: "linear", color: TRADE_COLOR_PALETTE[5].hex, wastePct: 5, unitRate: 0, visible: true },
          { id: "layer-3", name: "Fixtures / Count", tradeType: "Electrical", measureType: "count", color: TRADE_COLOR_PALETTE[6].hex, wastePct: 0, unitRate: 0, visible: true },
        ],
        shapes: [],
      };
      setLoadedPdf(loaded); setProject(newProj); setPastHistory([]); setFutureHistory([]);
      setCurrentPage(1); setZoom(1.0); setTool("calibrate"); setActiveLayerId(newProj.layers[0].id);
      setExpandedLayerId(null); setSelectedShapeId(null);
      showToast("PDF loaded locally. Set scale via 2-point calibration or quick preset.");
    } catch {
      setLoadError("Could not open this PDF. Try an unencrypted PDF or load the sample floorplan.");
    } finally { setLoadingPdf(false); }
  };

  const handleSelectPage = (nextPage: number) => {
    if (!loadedPdf || nextPage < 1 || nextPage > loadedPdf.pageCount) return;
    if (!isPro && nextPage > FREE_MAX_PAGES) { openProModal(); return; }
    setCurrentPage(nextPage); setSelectedShapeId(null);
  };

  const rollup = useMemo(() => project ? computeProjectRollup(project) : { byLayer: {}, totalLinear: 0, totalArea: 0, totalCount: 0, grandTotalCost: 0 }, [project]);

  const handleAddLayer = () => {
    if (!project) return;
    if (!isPro && project.layers.length >= FREE_MAX_LAYERS) { openProModal(); return; }
    const idx = project.layers.length;
    const token = TRADE_COLOR_PALETTE[idx % TRADE_COLOR_PALETTE.length];
    const newLayer: TradeLayer = { id: `layer-${Date.now()}`, name: `Trade Layer ${idx + 1}`, tradeType: token.defaultTrade, measureType: "area", color: token.hex, wastePct: 10, unitRate: 0, visible: true };
    commitProjectChange((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
    setActiveLayerId(newLayer.id); setExpandedLayerId(newLayer.id);
  };

  const handleUpdateLayer = (layerId: string, patch: Partial<TradeLayer>) => {
    commitProjectChange((prev) => ({ ...prev, layers: prev.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)) }));
  };

  const handleDeleteLayer = (layerId: string) => {
    if (!project || project.layers.length <= 1) return;
    const snapshot = project;
    commitProjectChange((prev) => ({ ...prev, layers: prev.layers.filter((l) => l.id !== layerId), shapes: resequenceCountPins(prev.shapes.filter((s) => s.layerId !== layerId)) }));
    if (activeLayerId === layerId) setActiveLayerId(project.layers.filter((l) => l.id !== layerId)[0]?.id ?? "");
    showToast("Layer deleted", "default", "Undo", () => setProject(snapshot));
  };

  const handleSavePreset = async (layer: TradeLayer) => {
    if (!isPro) { openProModal(); return; }
    await saveCustomPreset({ id: `preset-${Date.now()}`, name: layer.name, tradeType: layer.tradeType, measureType: layer.measureType, color: layer.color, wastePct: layer.wastePct, unitRate: layer.unitRate });
    showToast(`Saved "${layer.name}" to local presets.`);
  };

  const ensureMatchingLayer = (kind: "linear" | "area" | "count"): string => {
    if (!project) return activeLayerId;
    const active = project.layers.find((l) => l.id === activeLayerId);
    if (active && active.measureType === kind) return active.id;
    const match = project.layers.find((l) => l.measureType === kind);
    if (match) { setActiveLayerId(match.id); return match.id; }
    return activeLayerId;
  };

  const handleCommitLinear = (points: Point2D[]) => {
    const layerId = ensureMatchingLayer("linear");
    commitProjectChange((prev) => ({ ...prev, shapes: [...prev.shapes, { id: `lin-${Date.now()}`, kind: "linear", layerId, pageNumber: currentPage, points }] }));
  };

  const handleCommitArea = (outer: Point2D[]) => {
    const layerId = ensureMatchingLayer("area");
    commitProjectChange((prev) => ({ ...prev, shapes: [...prev.shapes, { id: `area-${Date.now()}`, kind: "area", layerId, pageNumber: currentPage, outer, cutouts: [] }] }));
  };

  const handleCommitCutout = (cutout: Point2D[], targetAreaId: string) => {
    commitProjectChange((prev) => ({ ...prev, shapes: prev.shapes.map((s) => s.id === targetAreaId && s.kind === "area" ? { ...s, cutouts: [...s.cutouts, cutout] } : s) }));
    showToast("Cutout deduction added.");
  };

  const handleCommitCount = (pt: Point2D) => {
    const layerId = ensureMatchingLayer("count");
    commitProjectChange((prev) => ({ ...prev, shapes: resequenceCountPins([...prev.shapes, { id: `pin-${Date.now()}`, kind: "count", layerId, pageNumber: currentPage, point: pt, index: 1 }]) }));
  };

  const handleDeleteSelectedShape = () => {
    if (!selectedShapeId) return;
    commitProjectChange((prev) => ({ ...prev, shapes: resequenceCountPins(prev.shapes.filter((s) => s.id !== selectedShapeId)) }));
    setSelectedShapeId(null);
  };

  const handleApplyCalibration = (cal: PageCalibration) => {
    commitProjectChange((prev) => ({ ...prev, pageCalibrations: { ...prev.pageCalibrations, [currentPage]: cal } }));
    setTool("linear"); showToast(`Scale calibrated: ${cal.label ?? "Custom"}`);
  };

  const handleExportJson = () => {
    if (!project) return;
    downloadBlob(new Blob([serializeProjectJson(project)], { type: "application/json" }), `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "ruleplan"}.ruleplan.json`);
    setOpenPopover(null); showToast("Downloaded JSON project backup.");
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const res = parseAndValidateProjectJson(await file.text());
      if (!res.ok) { showToast(res.error, "danger"); return; }
      if (!isPro && (res.project.layers.length > FREE_MAX_LAYERS || res.project.shapes.some((s) => s.pageNumber > FREE_MAX_PAGES))) {
        openProModal(); showToast("This backup uses Pro multi-page or >3 layers. Current workspace preserved.", "warn"); return;
      }
      setProject(res.project); setActiveLayerId(res.project.layers[0]?.id ?? ""); setOpenPopover(null);
      showToast(`Imported "${res.project.name}" backup.`);
    } catch { showToast("Failed to read backup file.", "danger"); }
  };

  const handleExportCsv = () => {
    if (!project) return;
    if (!isPro) { openProModal(); return; }
    downloadBlob(new Blob([generateTakeoffCsv(project)], { type: "text/csv;charset=utf-8" }), getCsvExportFilename(project.name));
    setOpenPopover(null); showToast("Exported Takeoff Summary CSV.");
  };

  const handleExportPdf = async () => {
    if (!project || !loadedPdf) return;
    if (!isPro) { openProModal(); return; }
    try {
      const bytes = await generateAnnotatedBlueprintPdf(loadedPdf.bytes, project);
      const copy = new Uint8Array(bytes.byteLength); copy.set(bytes);
      downloadBlob(new Blob([copy], { type: "application/pdf" }), getAnnotatedPdfFilename(project.name));
      setOpenPopover(null); showToast("Exported Annotated Blueprint PDF.");
    } catch { showToast("Could not export Annotated Blueprint PDF.", "danger"); }
  };

  const activeCal = project?.pageCalibrations[currentPage];

  return (
    <div className={`rp-shell ${project ? "rp-shell--loaded" : ""}`}>
      <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleOpenLocalPdfFile(f); e.target.value = ""; }} />
      <input ref={jsonInputRef} type="file" accept="application/json,.json,.ruleplan.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportJsonFile(f); e.target.value = ""; }} />

      <header className="rp-topbar">
        <button type="button" className="rp-brand" aria-label="RulePlan Home" onClick={() => { setOpenPopover(null); if (project && window.confirm("Return to start screen? Your active project is saved locally.")) { setProject(null); setLoadedPdf(null); } }}>
          <RulePlanLogo size={24} />
          <span className="rp-brand-name">RulePlan</span>
        </button>

        <div className="rp-doc-pill-wrap">
          <button type="button" className="rp-doc-pill" aria-expanded={openPopover === "scale"} aria-haspopup="dialog" onClick={() => setOpenPopover(openPopover === "scale" ? null : "scale")}>
            <span className="rp-doc-filename">{project ? project.pdfMeta.filename : "No sheet loaded"}</span>
            {project && <span className="rp-doc-page rp-mono" style={{ fontSize: "12px", color: "var(--rp-ink-muted)" }}>P{currentPage}/{project.pdfMeta.pageCount}</span>}
            <span className={`rp-scale-badge ${activeCal ? "rp-scale-badge--ok" : "rp-scale-badge--warn"}`}>
              {activeCal ? (
                <>
                  <span className="rp-desktop-inline">Scale: </span>
                  {activeCal.label ?? "Custom"}
                </>
              ) : (
                <>
                  <span className="rp-desktop-inline">Uncalibrated · </span>
                  Set Scale
                </>
              )}
            </span>
            <ChevronDownIcon />
          </button>

          {openPopover === "scale" && (
            <div className="rp-popover rp-popover--left" role="dialog" aria-label="Sheet and scale calibration">
              <p className="rp-popover-title">Sheet &amp; Scale Calibration</p>
              <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
                <button type="button" className="rp-btn rp-btn--primary rp-btn--sm" style={{ flex: 1 }} disabled={!project} onClick={() => { setTool("calibrate"); setOpenPopover(null); }}>2-Point Calibrate (S)</button>
                <button type="button" className="rp-btn rp-btn--sm" onClick={() => fileInputRef.current?.click()}>Open PDF</button>
              </div>
              {project && project.pdfMeta.pageCount > 1 && (
                <div className="rp-popover-section">
                  <p className="rp-popover-title">Page Navigation</p>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button type="button" className="rp-btn rp-btn--sm" disabled={currentPage <= 1} onClick={() => handleSelectPage(currentPage - 1)}>Prev</button>
                    <span className="rp-mono" style={{ fontSize: "12px" }}>Page {currentPage} of {project.pdfMeta.pageCount}</span>
                    <button type="button" className="rp-btn rp-btn--sm" disabled={currentPage >= project.pdfMeta.pageCount} onClick={() => handleSelectPage(currentPage + 1)}>Next {!isPro && currentPage >= FREE_MAX_PAGES && "(Pro)"}</button>
                  </div>
                </div>
              )}
              <div className="rp-popover-section">
                <p className="rp-popover-title">Standard Scale Presets</p>
                <div className="rp-preset-grid">
                  {SCALE_PRESETS.map((preset) => (
                    <button key={preset.id} type="button" disabled={!project} className={`rp-preset-btn ${activeCal?.presetId === preset.id ? "rp-preset-btn--active" : ""}`} onClick={() => { handleApplyCalibration(createPresetCalibration(preset.id)); setOpenPopover(null); }}>
                      <span>{preset.label}</span><span style={{ fontSize: "10px", opacity: 0.7 }}>{preset.unit}</span>
                    </button>
                  ))}
                </div>
              </div>
              {project && (
                <div className="rp-popover-section">
                  <p className="rp-popover-title">Display Units</p>
                  <div style={{ display: "flex", gap: "6px" }}>
                    {(["imperial", "metric"] as UnitSystem[]).map((sys) => (
                      <button key={sys} type="button" className={`rp-btn rp-btn--sm ${project.unitSystem === sys ? "rp-btn--primary" : ""}`} style={{ flex: 1 }} onClick={() => commitProjectChange((prev) => ({ ...prev, unitSystem: sys }))}>
                        {sys === "imperial" ? "Imperial (ft / SF)" : "Metric (m / m²)"}
                      </button>
                    ))}
                  </div>
                  {project.unitSystem === "imperial" && (
                    <div style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
                      <button type="button" className={`rp-btn rp-btn--sm ${imperialFormat === "decimal-ft" ? "rp-btn--primary" : ""}`} style={{ flex: 1 }} onClick={() => setImperialFormat("decimal-ft")}>Decimal ft</button>
                      <button type="button" className={`rp-btn rp-btn--sm ${imperialFormat === "ft-in" ? "rp-btn--primary" : ""}`} style={{ flex: 1 }} onClick={() => setImperialFormat("ft-in")}>ft-in (14&apos;-6&quot;)</button>
                    </div>
                  )}
                </div>
              )}
              <div className="rp-popover-section">
                <button type="button" className="rp-btn rp-btn--sm" style={{ width: "100%", marginBottom: "8px" }} onClick={() => void handleLoadSample()}>Load Sample Floorplan</button>
                <div className="rp-disclaimer-box">{VERBATIM_DISCLAIMER}</div>
              </div>
            </div>
          )}
        </div>

        <div className="rp-topbar-right">
          {project && (
            <button type="button" className="rp-btn rp-btn--sm rp-mobile-only rp-mono" onClick={() => setMobileDrawerOpen(true)}>
              Layers<span className="rp-layers-total"> ({formatCurrency(rollup.grandTotalCost)})</span>
            </button>
          )}
          <div ref={pillSlotRef} id="header-plan-slot" className="rp-checkout-slot" />
          <div className="rp-popover-anchor">
            <button type="button" className="rp-btn rp-btn--primary" aria-expanded={openPopover === "export"} aria-haspopup="dialog" onClick={() => setOpenPopover(openPopover === "export" ? null : "export")}>
              Export <ChevronDownIcon />
            </button>
            {openPopover === "export" && (
              <div className="rp-popover" role="dialog" aria-label="Export takeoff">
                <p className="rp-popover-title">Export &amp; Backup</p>
                <button type="button" className="rp-export-item" disabled={!project} onClick={handleExportJson}>
                  <span><span className="rp-export-item-title">JSON Project Backup</span><span className="rp-export-item-sub">Save portable .ruleplan.json locally</span></span>
                  <span className="rp-tag rp-tag--free">Free</span>
                </button>
                <button type="button" className="rp-export-item" onClick={() => jsonInputRef.current?.click()}>
                  <span><span className="rp-export-item-title">Import JSON Backup</span><span className="rp-export-item-sub">Restore a saved .ruleplan.json file</span></span>
                  <span className="rp-tag rp-tag--free">Free</span>
                </button>
                <button type="button" className="rp-export-item" disabled={!project} onClick={handleExportCsv}>
                  <span><span className="rp-export-item-title">Takeoff Summary CSV</span><span className="rp-export-item-sub">Grouped quantities, waste &amp; cost rollup</span></span>
                  <span className="rp-tag rp-tag--pro">{isPro ? "Unlocked" : "Pro"}</span>
                </button>
                <button type="button" className="rp-export-item" disabled={!project || !loadedPdf} onClick={() => void handleExportPdf()}>
                  <span><span className="rp-export-item-title">Annotated Blueprint PDF</span><span className="rp-export-item-sub">Vector markups, callouts &amp; legend block</span></span>
                  <span className="rp-tag rp-tag--pro">{isPro ? "Unlocked" : "Pro"}</span>
                </button>
                <button type="button" className="rp-btn rp-btn--pro-soft" style={{ width: "100%", marginBottom: "8px" }} onClick={openProModal}>
                  {isPro ? "Pro Active · Manage License" : "Pro Early Access"}
                </button>
                <div className="rp-disclaimer-box">{VERBATIM_DISCLAIMER}</div>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="rp-workbench">
        <nav className="rp-tool-rail" aria-label="Drafting tools">
          <button type="button" className={`rp-tool-btn ${tool === "select" ? "rp-tool-btn--active" : ""}`} title="Select / Pan (V)" aria-label="Select / Pan (V)" onClick={() => setTool("select")}><SelectIcon /></button>
          <button type="button" className={`rp-tool-btn ${tool === "calibrate" ? "rp-tool-btn--active" : ""}`} title="Calibrate Scale (S)" aria-label="Calibrate Scale (S)" disabled={!project} onClick={() => setTool("calibrate")}><RulerIcon /></button>
          <button type="button" className={`rp-tool-btn ${tool === "linear" ? "rp-tool-btn--active" : ""}`} title="Linear Run (L)" aria-label="Linear Run (L)" disabled={!project} onClick={() => setTool("linear")}><LinearIcon /></button>
          <button type="button" className={`rp-tool-btn ${tool === "area" ? "rp-tool-btn--active" : ""}`} title="Area Polygon (A)" aria-label="Area Polygon (A)" disabled={!project} onClick={() => setTool("area")}><AreaIcon /></button>
          <button type="button" className={`rp-tool-btn ${tool === "cutout" ? "rp-tool-btn--active" : ""}`} title="Cutout / Deduction (D)" aria-label="Cutout / Deduction (D)" disabled={!project} onClick={() => setTool("cutout")}><CutoutIcon /></button>
          <button type="button" className={`rp-tool-btn ${tool === "count" ? "rp-tool-btn--active" : ""}`} title="Count Pin (C)" aria-label="Count Pin (C)" disabled={!project} onClick={() => setTool("count")}><CountPinIcon /></button>
          <div className="rp-tool-divider" />
          <button type="button" className="rp-tool-btn" title="Undo (Ctrl/⌘Z)" aria-label="Undo" disabled={pastHistory.length === 0} onClick={handleUndo}><UndoIcon /></button>
          <button type="button" className="rp-tool-btn" title="Redo (Ctrl/⌘Y)" aria-label="Redo" disabled={futureHistory.length === 0} onClick={handleRedo}><RedoIcon /></button>
          <div className="rp-tool-spacer" />
          <button type="button" className="rp-tool-btn" title="Zoom Out (-)" aria-label="Zoom Out" disabled={!project} onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}><ZoomOutIcon /></button>
          <button type="button" className="rp-tool-btn" title="Fit Sheet (0)" aria-label="Fit Sheet" disabled={!project} onClick={() => setZoom(1.0)}><FitIcon /></button>
          <button type="button" className="rp-tool-btn" title="Zoom In (+)" aria-label="Zoom In" disabled={!project} onClick={() => setZoom((z) => Math.min(4.0, +(z + 0.25).toFixed(2)))}><ZoomInIcon /></button>
        </nav>

        {!project || !loadedPdf ? (
          <main className="rp-canvas-mat rp-canvas-mat--empty" onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }} onDragLeave={() => setIsDragOver(false)} onDrop={(e) => { e.preventDefault(); setIsDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) void handleOpenLocalPdfFile(f); }}>
            <section className={`rp-empty-card ${isDragOver ? "rp-empty-card--drag" : ""}`} aria-label="Get started with RulePlan">
              <h1 className="rp-empty-h1">Measure PDF blueprints in seconds.</h1>
              <p className="rp-empty-sub">Calibrate any architectural sheet, trace linear runs, areas, cutouts, and counts, and roll up trade estimates — right in your browser.</p>
              {loadError && <div role="alert" style={{ padding: "10px 12px", marginBottom: "14px", borderRadius: "6px", background: "var(--rp-danger-bg)", color: "var(--rp-danger)", border: "1px solid #fca5a5", fontSize: "13px", fontWeight: 500 }}>{loadError}</div>}
              <div className="rp-empty-actions">
                <button type="button" className="rp-btn rp-btn--primary rp-btn--lg" disabled={loadingPdf} onClick={() => void handleLoadSample()}>{loadingPdf ? "Loading Sheet…" : "Load Sample Floorplan"}</button>
                <button type="button" className="rp-btn rp-btn--lg" disabled={loadingPdf} onClick={() => fileInputRef.current?.click()}>Open Local PDF</button>
              </div>
              <div className="rp-pre-effort-bar">
                <strong>Free:</strong> 1 page, 3 layers, live rollup, JSON backup · <strong>Pro ($29 one-time):</strong> unlimited pages &amp; layers, CSV &amp; Annotated PDF export.
              </div>
              <div className="rp-privacy-badge">
                <LockIcon size={14} />
                <span>100% browser-local processing · Your PDFs never leave your device.</span>
              </div>
            </section>
          </main>
        ) : (
          <PdfCanvasWorkspace
            pdfDoc={loadedPdf.pdfDoc} pageNumber={currentPage} zoom={zoom} tool={tool} unitSystem={project.unitSystem} imperialFormat={imperialFormat}
            calibration={activeCal} layers={project.layers} activeLayerId={activeLayerId} shapes={project.shapes} selectedShapeId={selectedShapeId}
            onSelectShape={setSelectedShapeId} onCommitLinear={handleCommitLinear} onCommitArea={handleCommitArea} onCommitCutout={handleCommitCutout}
            onCommitCount={handleCommitCount} onApplyCalibration={handleApplyCalibration} onDeleteSelectedShape={handleDeleteSelectedShape}
            onWarnUncalibrated={() => showToast("Set a 2-point scale first to measure in ft/m.", "warn", "Calibrate Now", () => setTool("calibrate"))}
            onToast={(m, tone) => showToast(m, tone)}
          />
        )}

        {project && (
          <TradeLayersDrawer
            layers={project.layers} activeLayerId={activeLayerId} expandedLayerId={expandedLayerId} rollup={rollup} unitSystem={project.unitSystem}
            isPro={isPro} currentPage={currentPage} pageCount={project.pdfMeta.pageCount} isOpenMobile={mobileDrawerOpen}
            onCloseMobile={() => setMobileDrawerOpen(false)} onSelectLayer={setActiveLayerId}
            onToggleExpandLayer={(id) => setExpandedLayerId((prev) => (prev === id ? null : id))}
            onUpdateLayer={handleUpdateLayer} onDeleteLayer={handleDeleteLayer} onAddLayer={handleAddLayer}
            onSavePreset={(l) => void handleSavePreset(l)} onOpenPro={openProModal} onNavigate={onNavigate}
          />
        )}
      </div>

      <footer className="rp-footer">
        <p className="rp-footer-disclaimer">{VERBATIM_DISCLAIMER}</p>
        <nav className="rp-footer-links" aria-label="Legal links">
          <a href="/terms" onClick={(e) => { e.preventDefault(); onNavigate("/terms"); }}>Terms</a>
          <a href="/privacy" onClick={(e) => { e.preventDefault(); onNavigate("/privacy"); }}>Privacy</a>
          <a href="/licenses" onClick={(e) => { e.preventDefault(); onNavigate("/licenses"); }}>Licenses</a>
        </nav>
      </footer>

      {toast && (
        <div role="status" className={`rp-toast ${toast.tone === "warn" ? "rp-toast--warn" : toast.tone === "danger" ? "rp-toast--danger" : ""}`}>
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button type="button" className="rp-btn rp-btn--sm rp-btn--primary" onClick={() => { toast.onAction?.(); setToast(null); }}>{toast.actionLabel}</button>
          )}
        </div>
      )}
    </div>
  );
};

export default App;
