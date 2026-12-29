# RulePlan — Browser-Local PDF Blueprint Takeoff & Floorplan Estimator

Live URL: https://ruleplan.rigorlabs.dev  
Stack: React 19 + TypeScript + Vite + `pdfjs-dist` (Apache-2.0, locally bundled worker) + `pdf-lib` (MIT) · Hosted on Cloudflare Pages Free Tier (`$0.00/mo`).

## Features
- **100% Browser-Local PDF Processing:** Confidential blueprints never leave your device.
- **Built-In Sample Residential Floorplan:** Programmatically generated (`pdf-lib`) 100% RigorLabs-authored `1/4" = 1'-0"` residential plan with 3 pre-loaded trade layers and live `$4,876.88` rollup.
- **Scale Calibration:** 2-point known distance calibration + standard Imperial (`1/8"`, `3/16"`, `1/4"`, `1/2"`) and Metric (`1:50`, `1:100`) presets.
- **Precision Drafting Tools:** Linear polylines with `Shift` 45°/90° orthogonal snap, Shoelace area polygons with inner cutout deductions, and numbered count pins.
- **Exports & Persistence:** Free JSON project backup (`.ruleplan.json`) & `IndexedDB` local persistence; Pro (`$29 USD` one-time, Polar.sh MoR) Takeoff Summary CSV and Annotated Blueprint PDF exports.

## Development & Tests
```bash
npm install
npm run build
npm test
```

## Disclaimer
Measurements and material estimates are for planning convenience only. Always verify all dimensions, scale calibrations, and quantities against stamped architectural drawings and field conditions before ordering materials or submitting binding bids. RulePlan does not provide licensed architectural, engineering, or surveying advice.
