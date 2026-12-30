import React from "react";
import { FREE_MAX_LAYERS, FREE_MAX_PAGES, TRADE_COLOR_PALETTE, VERBATIM_DISCLAIMER } from "../lib/constants";
import { formatCurrency } from "../lib/math/geometry";
import type { MeasureType, ProjectRollup, TradeLayer, UnitSystem } from "../lib/types";
import { ChevronDownIcon, EyeIcon, EyeOffIcon, TrashIcon } from "./Icons";

interface TradeLayersDrawerProps {
  layers: TradeLayer[];
  activeLayerId: string;
  expandedLayerId: string | null;
  rollup: ProjectRollup;
  unitSystem: UnitSystem;
  isPro: boolean;
  currentPage: number;
  pageCount: number;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSelectLayer: (layerId: string) => void;
  onToggleExpandLayer: (layerId: string) => void;
  onUpdateLayer: (layerId: string, patch: Partial<TradeLayer>) => void;
  onDeleteLayer: (layerId: string) => void;
  onAddLayer: () => void;
  onSavePreset: (layer: TradeLayer) => void;
  onOpenPro: () => void;
  onNavigate: (path: string) => void;
}

export const TradeLayersDrawer: React.FC<TradeLayersDrawerProps> = ({
  layers, activeLayerId, expandedLayerId, rollup, unitSystem, isPro, currentPage, pageCount,
  isOpenMobile, onCloseMobile, onSelectLayer, onToggleExpandLayer, onUpdateLayer, onDeleteLayer, onAddLayer, onSavePreset, onOpenPro, onNavigate,
}) => {
  const linearUnit = unitSystem === "imperial" ? "LF" : "m";
  const areaUnit = unitSystem === "imperial" ? "SF" : "m²";

  return (
    <>
      <div className={`rp-drawer-backdrop ${isOpenMobile ? "rp-drawer-backdrop--open" : ""}`} onClick={onCloseMobile} aria-hidden="true" />
      <aside className={`rp-drawer ${isOpenMobile ? "rp-drawer--open" : ""}`} aria-label="Trade layers and bid estimate">
        <div className="rp-drawer-header">
          <h2 className="rp-drawer-title">Takeoff Rollup &amp; Layers</h2>
          <button type="button" className="rp-btn rp-btn--sm rp-mobile-only" onClick={onCloseMobile} aria-label="Close layers drawer">
            Done
          </button>
        </div>

        <div className="rp-kpi-grid" aria-label="Takeoff totals">
          <div className="rp-kpi-cell">
            <span className="rp-kpi-label">Total {linearUnit}</span>
            <span className="rp-kpi-value" data-testid="kpi-linear">{rollup.totalLinear.toFixed(1)}</span>
          </div>
          <div className="rp-kpi-cell">
            <span className="rp-kpi-label">Net {areaUnit}</span>
            <span className="rp-kpi-value" data-testid="kpi-area">{rollup.totalArea.toFixed(1)}</span>
          </div>
          <div className="rp-kpi-cell">
            <span className="rp-kpi-label">Pin Count</span>
            <span className="rp-kpi-value" data-testid="kpi-count">{Math.round(rollup.totalCount)}</span>
          </div>
          <div className="rp-kpi-cell">
            <span className="rp-kpi-label">Est. Total</span>
            <span className="rp-kpi-value rp-kpi-value--accent" data-testid="kpi-total">{formatCurrency(rollup.grandTotalCost)}</span>
          </div>
        </div>

        <div className="rp-tier-bar">
          {isPro ? (
            <span style={{ color: "var(--rp-success)", fontWeight: 600 }}>Pro Plan: Unlimited Pages &amp; Layers</span>
          ) : (
            <span className="rp-tabular">
              Free Plan: {Math.min(currentPage, FREE_MAX_PAGES)}/{Math.min(pageCount, FREE_MAX_PAGES)} Page · {layers.length}/{FREE_MAX_LAYERS} Layers
            </span>
          )}
        </div>

        <div className="rp-layers-list" role="list">
          {layers.map((layer) => {
            const r = rollup.byLayer[layer.id];
            const isActive = layer.id === activeLayerId;
            const isExpanded = layer.id === expandedLayerId;
            const qtyDisplay = layer.measureType === "count"
              ? `${Math.round(r?.adjustedQty ?? 0)} ${r?.unitLabel ?? "ea"}`
              : `${(r?.adjustedQty ?? 0).toFixed(2)} ${r?.unitLabel ?? ""}`;

            return (
              <div key={layer.id} role="listitem" className={`rp-layer-card ${isActive ? "rp-layer-card--active" : ""}`}>
                <div className="rp-layer-row">
                  <button
                    type="button"
                    className="rp-layer-select-btn"
                    aria-pressed={isActive}
                    onClick={() => { onSelectLayer(layer.id); onToggleExpandLayer(layer.id); }}
                  >
                    <span className="rp-layer-dot" style={{ background: layer.color, opacity: layer.visible ? 1 : 0.35 }} aria-hidden="true" />
                    <span className="rp-layer-meta">
                      <span className="rp-layer-name">
                        {layer.name}
                        {!layer.visible && <span style={{ marginLeft: "6px", fontSize: "11px", color: "var(--rp-ink-muted)", fontWeight: 400 }}>(Hidden on canvas)</span>}
                      </span>
                      <span className="rp-layer-sub">
                        {qtyDisplay}{layer.wastePct > 0 ? ` (incl. ${layer.wastePct}% waste)` : ""}
                      </span>
                      {r?.hasCutoutOverflow && <span style={{ display: "block", fontSize: "11px", color: "var(--rp-warning)", fontWeight: 600 }}>Cutout exceeds outer polygon — clamped to 0</span>}
                    </span>
                    <span className="rp-layer-cost">{formatCurrency(r?.lineCost ?? 0)}</span>
                  </button>
                  <button
                    type="button"
                    className="rp-icon-btn rp-layer-expand-btn"
                    aria-expanded={isExpanded}
                    aria-controls={`layer-editor-${layer.id}`}
                    aria-label={isExpanded ? `Collapse ${layer.name} settings` : `Edit ${layer.name} settings`}
                    title={isExpanded ? "Collapse settings" : "Edit waste, rate & color"}
                    onClick={() => { onSelectLayer(layer.id); onToggleExpandLayer(layer.id); }}
                  >
                    <ChevronDownIcon />
                  </button>
                  <button
                    type="button"
                    className="rp-icon-btn"
                    title={layer.visible ? "Hide layer on canvas" : "Show layer on canvas"}
                    aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                    onClick={() => onUpdateLayer(layer.id, { visible: !layer.visible })}
                  >
                    {layer.visible ? <EyeIcon /> : <EyeOffIcon />}
                  </button>
                </div>

                {isExpanded && (
                  <div id={`layer-editor-${layer.id}`} className="rp-layer-editor">
                    <div className="rp-field">
                      <label htmlFor={`layer-name-${layer.id}`}>Layer Name</label>
                      <input id={`layer-name-${layer.id}`} className="rp-input" type="text" value={layer.name} onChange={(e) => onUpdateLayer(layer.id, { name: e.target.value })} />
                    </div>
                    <div className="rp-layer-editor-grid">
                      <div className="rp-field">
                        <label htmlFor={`layer-waste-${layer.id}`}>Waste %</label>
                        <input id={`layer-waste-${layer.id}`} className="rp-input rp-input--mono" type="number" min={0} max={1000} step={1} value={layer.wastePct} onChange={(e) => { const val = parseFloat(e.target.value); onUpdateLayer(layer.id, { wastePct: Number.isFinite(val) && val >= 0 ? Math.min(val, 1000) : 0 }); }} />
                      </div>
                      <div className="rp-field">
                        <label htmlFor={`layer-rate-${layer.id}`}>Unit Rate ($)</label>
                        <input id={`layer-rate-${layer.id}`} className="rp-input rp-input--mono" type="number" min={0} step={0.25} value={layer.unitRate} onChange={(e) => { const val = parseFloat(e.target.value); onUpdateLayer(layer.id, { unitRate: Number.isFinite(val) && val >= 0 ? val : 0 }); }} />
                      </div>
                    </div>
                    <div className="rp-field">
                      <label htmlFor={`layer-type-${layer.id}`}>Measure Type</label>
                      <select id={`layer-type-${layer.id}`} className="rp-input" value={layer.measureType} onChange={(e) => onUpdateLayer(layer.id, { measureType: e.target.value as MeasureType })}>
                        <option value="area">Area Polygon ({areaUnit})</option>
                        <option value="linear">Linear Run ({linearUnit})</option>
                        <option value="count">Count Pins (ea)</option>
                      </select>
                    </div>
                    <div className="rp-field">
                      <label>Color</label>
                      <div className="rp-swatches">
                        {TRADE_COLOR_PALETTE.map((token) => (
                          <button key={token.id} type="button" className={`rp-swatch ${layer.color === token.hex ? "rp-swatch--active" : ""}`} style={{ background: token.hex }} title={token.name} aria-label={`Set color ${token.name}`} onClick={() => onUpdateLayer(layer.id, { color: token.hex })} />
                        ))}
                      </div>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "4px" }}>
                      <button type="button" className="rp-btn rp-btn--sm" onClick={() => onSavePreset(layer)}>
                        Save Preset {!isPro && <span className="rp-tag rp-tag--pro">Pro</span>}
                      </button>
                      <button type="button" className="rp-btn rp-btn--sm rp-btn--danger" onClick={() => onDeleteLayer(layer.id)} disabled={layers.length <= 1}>
                        <TrashIcon size={14} /> Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="rp-drawer-footer">
          <button type="button" className="rp-btn" style={{ width: "100%" }} onClick={onAddLayer}>
            + Add Trade Layer {!isPro && layers.length >= FREE_MAX_LAYERS && <span className="rp-tag rp-tag--pro">Pro</span>}
          </button>
          <button type="button" className="rp-btn rp-btn--pro-soft rp-mobile-only" style={{ width: "100%" }} onClick={() => { onCloseMobile(); onOpenPro(); }}>
            {isPro ? "Pro Active · Manage License" : "Pro Early Access"}
          </button>
          <div className="rp-disclaimer-box">{VERBATIM_DISCLAIMER}</div>
          <nav className="rp-footer-links rp-mobile-only" aria-label="Legal links">
            <a href="/terms" onClick={(e) => { e.preventDefault(); onCloseMobile(); onNavigate("/terms"); }}>Terms</a>
            <a href="/privacy" onClick={(e) => { e.preventDefault(); onCloseMobile(); onNavigate("/privacy"); }}>Privacy</a>
            <a href="/licenses" onClick={(e) => { e.preventDefault(); onCloseMobile(); onNavigate("/licenses"); }}>Licenses</a>
          </nav>
        </div>
      </aside>
    </>
  );
};
