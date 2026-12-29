import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrivacyPage, TermsPage } from "../components/LegalPages";
import { assertSafeCheckoutUrl, clearLicenseStorage, initCheckoutKit, STORAGE_KEY_PREFIX } from "../checkout/checkout-kit";
import { CHECKOUT_MODE, createRulePlanCheckoutConfig } from "../checkout/config";
import { renderPolarPrivacySection, renderPolarTermsSection } from "../checkout/legal-templates";
import { VERBATIM_DISCLAIMER } from "./constants";

function walkFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full, exts));
    else if (exts.some((ext) => entry.name.endsWith(ext))) results.push(full);
  }
  return results;
}

describe("9. Checkout Kit & Legal Template Compliance (RIG-35 / RP-C5)", () => {
  it("defaults CHECKOUT_MODE to waitlist and blocks sandbox.polar.sh on ruleplan.rigorlabs.dev", () => {
    expect(CHECKOUT_MODE).toBe("waitlist");
    const cfg = createRulePlanCheckoutConfig();
    expect(cfg.checkoutMode).toBe("waitlist");
    expect(cfg.priceUsd).toBe(29);
    expect(cfg.billingType).toBe("one_time");
    expect(cfg.licenseWorkerUrl).toBe("https://license.rigorlabs.dev");
    expect(() => assertSafeCheckoutUrl("https://sandbox.polar.sh/checkout/test", "waitlist", "ruleplan.rigorlabs.dev")).toThrow(/Refusing sandbox Polar URL/);
  });

  it("rejects cross-product benefit_id with product_mismatch and clears localStorage cleanly", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ valid: false, reason: "product_mismatch" }), { status: 403, headers: { "Content-Type": "application/json" } });
    const kit = initCheckoutKit({ ...createRulePlanCheckoutConfig(), fetchImpl: mockFetch, hostname: "ruleplan.rigorlabs.dev" }, {});
    expect(await kit.validateKey("RP-OTHER-PRODUCT-KEY")).toBe(false);
    expect(kit.getState()).toBe("error_product_mismatch");
    expect(kit.isPro()).toBe(false);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}ruleplan`, JSON.stringify({ key: "TEST", product_slug: "ruleplan", benefit_id: "", last_validated_at: Date.now() }));
    clearLicenseStorage("ruleplan");
    expect(localStorage.getItem(`${STORAGE_KEY_PREFIX}ruleplan`)).toBeNull();
    kit.destroy();
  });

  it("renders verbatim Polar Terms & Privacy with zero unresolved [BRACKETED] placeholders", () => {
    const terms = renderPolarTermsSection({ productName: "RulePlan", priceUsd: 29, billingType: "one_time", activationLimit: "3 active browsers/devices" });
    expect(terms).toContain("$29 USD");
    expect(terms).toContain("RigorLabs (operated by Itamar Shubin)");
    expect(terms).toContain("support@rigorlabs.dev");
    expect(terms).not.toMatch(/\[[^\]]+\]/);
    const privacy = renderPolarPrivacySection({ productName: "RulePlan", subdomain: "ruleplan.rigorlabs.dev" });
    expect(privacy).toContain("ruleplan.rigorlabs.dev");
    expect(privacy).toContain("https://license.rigorlabs.dev");
    expect(privacy).not.toMatch(/\[[^\]]+\]/);
    const termsHtml = renderToStaticMarkup(React.createElement(TermsPage, { onNavigate: () => {} }));
    expect(termsHtml).toContain('<h3 id="refunds">4. 14-Day Refund &amp; Statutory Cancellation Policy</h3>');
    expect(termsHtml).not.toContain("{#refunds}");
    expect(termsHtml).not.toMatch(/\[[^\]]+\]/);
    const privacyHtml = renderToStaticMarkup(React.createElement(PrivacyPage, { onNavigate: () => {} }));
    expect(privacyHtml).toContain("Clear Local Data");
    expect(privacyHtml).toContain("A. Merchant of Record Payment Data");
    expect(privacyHtml).toContain("B1. License Validation");
    expect(privacyHtml).toContain("C. Your Privacy Rights");
  });
});

describe("10. Forbidden-String & Counsel Compliance Scan (RP-C1..RP-C5)", () => {
  const forbiddenTerms = [
    ["Takeoff", "Grid"].join(""),
    ["Trace", "Scale"].join(""),
    ["Blue", "beam"].join(""),
    ["Re", "vu"].join(""),
    ["Plan", "Swift"].join(""),
    ["Auto", "CAD"].join(""),
    ["On-Screen ", "Takeoff"].join(""),
    ["To", "gal"].join(""),
    ["Lemon ", "Squeezy"].join(""),
    ["lemons", "queezy"].join(""),
    ["100% ", "accurate"].join(""),
    ["bid-", "guaranteed"].join(""),
    ["engineering-", "grade"].join(""),
    ["eliminates estimating ", "errors"].join(""),
  ];

  it("contains zero forbidden brand, competitor, or claim strings across src/, public/, and dist/", () => {
    const root = process.cwd();
    const files = [
      path.join(root, "index.html"),
      ...walkFiles(path.join(root, "src"), [".ts", ".tsx", ".css"]),
      ...walkFiles(path.join(root, "public"), [".txt", ".xml", ".json", ".html"]),
      ...walkFiles(path.join(root, "dist"), [".html", ".js", ".css", ".txt", ".xml", ".json"]),
    ].filter((f) => fs.existsSync(f) && !f.endsWith(".test.ts") && !f.endsWith("pdf.worker.min.mjs"));
    const violations: string[] = [];
    for (const file of files) {
      const lower = fs.readFileSync(file, "utf8").toLowerCase();
      for (const term of forbiddenTerms) {
        if (lower.includes(term.toLowerCase())) violations.push(`${path.relative(root, file)} contains forbidden term "${term}"`);
      }
      if (!file.endsWith("checkout-kit.ts") && !file.endsWith("config.ts")) {
        if (lower.includes(["sandbox.", "polar.sh"].join(""))) violations.push(`${path.relative(root, file)} references sandbox polar URL`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("verifies verbatim RP-C2 disclaimer and clean health.json", () => {
    expect(VERBATIM_DISCLAIMER).toBe(
      "Measurements and material estimates are for planning convenience only. Always verify all dimensions, scale calibrations, and quantities against stamped architectural drawings and field conditions before ordering materials or submitting binding bids. RulePlan does not provide licensed architectural, engineering, or surveying advice."
    );
    const health = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public", "health.json"), "utf8"));
    expect(health.status).toBe("ok");
    expect(health.service).toBe("ruleplan");
    expect(health.monthly_cost_usd).toBe(0);
    expect(health.checkout_mode).toBe("waitlist");
  });
});
