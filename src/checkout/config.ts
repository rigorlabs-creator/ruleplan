import type { CheckoutKitConfig, CheckoutMode } from "./checkout-kit";

/**
 * Single-file RulePlan Pro Checkout & License Configuration.
 *
 * STRICT DEFAULT: CHECKOUT_MODE = "waitlist" until Counsel Gate 2 PASS and
 * Itamar's explicit written Go-Live approval + verified https://buy.polar.sh/... URL.
 * NEVER commit sandbox.polar.sh URLs or Polar API/webhook secrets.
 */
export const CHECKOUT_MODE: CheckoutMode = "waitlist";

export const RULEPLAN_PRODUCT_SLUG = "ruleplan";
export const RULEPLAN_PRODUCT_NAME = "RulePlan";
export const RULEPLAN_PRICE_USD = 29;
export const RULEPLAN_BILLING_TYPE = "one_time" as const;
export const RULEPLAN_LICENSE_WORKER_URL = "https://license.rigorlabs.dev";
export const RULEPLAN_SUPPORT_EMAIL = "support@rigorlabs.dev";
export const RULEPLAN_CHECKOUT_URL = ""; // Set ONLY to verified https://buy.polar.sh/... at Go-Live

export function createRulePlanCheckoutConfig(
  onEntitlementChange?: CheckoutKitConfig["onEntitlementChange"]
): CheckoutKitConfig {
  return {
    productSlug: RULEPLAN_PRODUCT_SLUG,
    productName: RULEPLAN_PRODUCT_NAME,
    subtitle:
      "Unlock unlimited PDF pages, trade layers, Takeoff CSV & Annotated Blueprint PDF exports.",
    priceUsd: RULEPLAN_PRICE_USD,
    billingType: RULEPLAN_BILLING_TYPE,
    freeLimits: [
      "1 PDF page & up to 3 trade layers",
      "Full scale calibration, linear, area, cutout & count tools",
      "Live cost rollup & JSON project backup",
    ],
    proFeatures: [
      "Unlimited PDF pages & trade layers",
      "Grouped Takeoff CSV & Annotated Blueprint PDF exports",
      "Custom trade presets & unlimited saved local projects",
    ],
    checkoutMode: CHECKOUT_MODE,
    checkoutUrl: RULEPLAN_CHECKOUT_URL || undefined,
    supportEmail: RULEPLAN_SUPPORT_EMAIL,
    licenseWorkerUrl: RULEPLAN_LICENSE_WORKER_URL,
    termsUrl: "/terms",
    privacyUrl: "/privacy",
    onEntitlementChange,
  };
}
