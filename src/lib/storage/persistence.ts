import { clearLicenseStorage } from "../../checkout/checkout-kit";
import { RULEPLAN_PRODUCT_SLUG } from "../../checkout/config";
import type { RulePlanProjectV1, TradePreset } from "../types";

const DB_NAME = "ruleplan-db";
const DB_VERSION = 1;
const STORE_PROJECTS = "projects";
const STORE_PRESETS = "presets";
const LS_PREFIX = "ruleplan:";
const LS_PROJECTS_FALLBACK = "ruleplan:projects_fallback";
const LS_PRESETS_FALLBACK = "ruleplan:presets_fallback";
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function hasForbiddenKeys(obj: unknown): boolean {
  if (obj === null || typeof obj !== "object") return false;
  if (Array.isArray(obj)) return obj.some((item) => hasForbiddenKeys(item));
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeys((obj as Record<string, unknown>)[key])) return true;
  }
  return false;
}

function isValidPoint(pt: unknown): boolean {
  if (!pt || typeof pt !== "object" || Array.isArray(pt)) return false;
  const p = pt as Record<string, unknown>;
  return typeof p.x === "number" && Number.isFinite(p.x) && typeof p.y === "number" && Number.isFinite(p.y);
}

export interface JsonValidationResult { ok: true; project: RulePlanProjectV1; }
export interface JsonValidationError { ok: false; error: string; }

export function serializeProjectJson(project: RulePlanProjectV1): string {
  return JSON.stringify(project, null, 2);
}

export function parseAndValidateProjectJson(rawJson: string): JsonValidationResult | JsonValidationError {
  let parsed: unknown;
  try { parsed = JSON.parse(rawJson); } catch {
    return { ok: false, error: "Invalid JSON syntax. Please select a valid .ruleplan.json file." };
  }
  if (/"(__proto__|constructor|prototype)"\s*:/.test(rawJson) || hasForbiddenKeys(parsed)) {
    return { ok: false, error: "Rejected JSON containing forbidden object keys." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Backup file must contain a JSON object." };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1) return { ok: false, error: "Unsupported project schemaVersion (expected 1)." };
  if (typeof obj.id !== "string" || !obj.id.trim() || typeof obj.name !== "string" || !obj.name.trim()) {
    return { ok: false, error: "Project must include a non-empty id and name." };
  }
  if (obj.unitSystem !== "imperial" && obj.unitSystem !== "metric") {
    return { ok: false, error: 'Project unitSystem must be "imperial" or "metric".' };
  }
  if (!obj.pdfMeta || typeof obj.pdfMeta !== "object" || Array.isArray(obj.pdfMeta)) {
    return { ok: false, error: "Missing pdfMeta metadata." };
  }
  const pdfMeta = obj.pdfMeta as Record<string, unknown>;
  if (typeof pdfMeta.filename !== "string" || typeof pdfMeta.pageCount !== "number" || !Number.isInteger(pdfMeta.pageCount) || pdfMeta.pageCount < 1) {
    return { ok: false, error: "Invalid pdfMeta filename or pageCount." };
  }
  if (!Array.isArray(obj.layers) || !Array.isArray(obj.shapes)) {
    return { ok: false, error: "Project must include layers and shapes arrays." };
  }
  for (const l of obj.layers) {
    if (!l || typeof l !== "object" || Array.isArray(l)) return { ok: false, error: "Invalid layer entry." };
    const layer = l as Record<string, unknown>;
    if (typeof layer.id !== "string" || typeof layer.name !== "string" || (layer.measureType !== "linear" && layer.measureType !== "area" && layer.measureType !== "count")) {
      return { ok: false, error: "Invalid layer id, name, or measureType." };
    }
    if (typeof layer.wastePct !== "number" || !Number.isFinite(layer.wastePct) || layer.wastePct < 0) {
      return { ok: false, error: "Layer wastePct must be a non-negative finite number." };
    }
    if (typeof layer.unitRate !== "number" || !Number.isFinite(layer.unitRate) || layer.unitRate < 0) {
      return { ok: false, error: "Layer unitRate must be a non-negative finite number." };
    }
  }
  for (const s of obj.shapes) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return { ok: false, error: "Invalid shape entry." };
    const shape = s as Record<string, unknown>;
    if (typeof shape.id !== "string" || typeof shape.layerId !== "string" || typeof shape.pageNumber !== "number" || !Number.isInteger(shape.pageNumber) || shape.pageNumber < 1) {
      return { ok: false, error: "Invalid shape metadata." };
    }
    if (shape.kind === "linear") {
      if (!Array.isArray(shape.points) || !shape.points.every(isValidPoint)) return { ok: false, error: "Linear shape contains invalid coordinates." };
    } else if (shape.kind === "area") {
      if (!Array.isArray(shape.outer) || !shape.outer.every(isValidPoint)) return { ok: false, error: "Area shape outer polygon contains invalid coordinates." };
      if (!Array.isArray(shape.cutouts) || !shape.cutouts.every((c) => Array.isArray(c) && c.every(isValidPoint))) return { ok: false, error: "Area shape cutouts contain invalid coordinates." };
    } else if (shape.kind === "count") {
      if (!isValidPoint(shape.point)) return { ok: false, error: "Count pin contains invalid coordinates." };
    } else {
      return { ok: false, error: "Unknown measurement shape kind." };
    }
  }
  if (!obj.pageCalibrations || typeof obj.pageCalibrations !== "object" || Array.isArray(obj.pageCalibrations)) {
    return { ok: false, error: "Invalid pageCalibrations map." };
  }
  for (const cal of Object.values(obj.pageCalibrations as Record<string, unknown>)) {
    if (!cal || typeof cal !== "object" || Array.isArray(cal)) return { ok: false, error: "Invalid page calibration entry." };
    const c = cal as Record<string, unknown>;
    if (typeof c.unitsPerPt !== "number" || !Number.isFinite(c.unitsPerPt) || c.unitsPerPt <= 0) return { ok: false, error: "Calibration unitsPerPt must be a positive finite number." };
    if (c.unit !== "ft" && c.unit !== "m") return { ok: false, error: 'Calibration unit must be "ft" or "m".' };
  }
  return { ok: true, project: parsed as RulePlanProjectV1 };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORE_PRESETS)) db.createObjectStore(STORE_PRESETS, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function listSavedProjects(): Promise<RulePlanProjectV1[]> {
  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_PROJECTS, "readonly");
        const req = tx.objectStore(STORE_PROJECTS).getAll();
        req.onsuccess = () => { db.close(); resolve((req.result as RulePlanProjectV1[]) ?? []); };
        req.onerror = () => { db.close(); resolve([]); };
      } catch { db.close(); resolve([]); }
    });
  }
  try {
    const raw = localStorage.getItem(LS_PROJECTS_FALLBACK);
    return raw ? (JSON.parse(raw) as RulePlanProjectV1[]) : [];
  } catch { return []; }
}

export async function saveProjectToDb(project: RulePlanProjectV1): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_PROJECTS, "readwrite");
        tx.objectStore(STORE_PROJECTS).put(project);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      } catch { db.close(); resolve(); }
    });
    return;
  }
  try {
    const existing = await listSavedProjects();
    const next = existing.filter((p) => p.id !== project.id);
    next.push(project);
    localStorage.setItem(LS_PROJECTS_FALLBACK, JSON.stringify(next));
  } catch { /* ignore */ }
}

export async function listCustomPresets(): Promise<TradePreset[]> {
  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_PRESETS, "readonly");
        const req = tx.objectStore(STORE_PRESETS).getAll();
        req.onsuccess = () => { db.close(); resolve((req.result as TradePreset[]) ?? []); };
        req.onerror = () => { db.close(); resolve([]); };
      } catch { db.close(); resolve([]); }
    });
  }
  try {
    const raw = localStorage.getItem(LS_PRESETS_FALLBACK);
    return raw ? (JSON.parse(raw) as TradePreset[]) : [];
  } catch { return []; }
}

export async function saveCustomPreset(preset: TradePreset): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_PRESETS, "readwrite");
        tx.objectStore(STORE_PRESETS).put(preset);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      } catch { db.close(); resolve(); }
    });
    return;
  }
  try {
    const existing = await listCustomPresets();
    const next = existing.filter((p) => p.id !== preset.id);
    next.push(preset);
    localStorage.setItem(LS_PRESETS_FALLBACK, JSON.stringify(next));
  } catch { /* ignore */ }
}

export async function clearAllRulePlanLocalData(): Promise<void> {
  clearLicenseStorage(RULEPLAN_PRODUCT_SLUG);
  if (typeof localStorage !== "undefined") {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(LS_PREFIX)) toRemove.push(key);
    }
    for (const k of toRemove) localStorage.removeItem(k);
  }
  if (typeof indexedDB !== "undefined") {
    await new Promise<void>((resolve) => {
      try {
        const req = indexedDB.deleteDatabase(DB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch { resolve(); }
    });
  }
}
