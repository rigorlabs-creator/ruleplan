import React, { useState } from "react";
import { renderPolarPrivacySection, renderPolarTermsSection } from "../checkout/legal-templates";
import { VERBATIM_DISCLAIMER } from "../lib/constants";
import { clearAllRulePlanLocalData } from "../lib/storage/persistence";
import { RulePlanLogo } from "./Icons";

interface LegalPageProps {
  onNavigate: (path: string) => void;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) tokens.push(text.slice(lastIndex, match.index));
    const seg = match[0];
    if (seg.startsWith("**") && seg.endsWith("**")) {
      tokens.push(<strong key={key++}>{seg.slice(2, -2)}</strong>);
    } else if (seg.startsWith("`") && seg.endsWith("`")) {
      tokens.push(<code key={key++} className="rp-mono">{seg.slice(1, -1)}</code>);
    } else if (seg.startsWith("http")) {
      const cleanUrl = seg.replace(/[.,;]+$/, "");
      const trailing = seg.slice(cleanUrl.length);
      tokens.push(<a key={key++} href={cleanUrl} target="_blank" rel="noopener noreferrer">{cleanUrl}</a>);
      if (trailing) tokens.push(trailing);
    }
    lastIndex = match.index + seg.length;
  }
  if (lastIndex < text.length) tokens.push(text.slice(lastIndex));
  return tokens;
}

function MarkdownBlocks({ markdown }: { markdown: string }) {
  const lines = markdown.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`ul-${key++}`}>
          {listItems.map((item, idx) => <li key={idx}>{renderInlineMarkdown(item)}</li>)}
        </ul>
      );
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) { flushList(); continue; }
    if (line.startsWith("- ")) { listItems.push(line.slice(2)); continue; }
    flushList();
    if (line.startsWith("## ")) {
      elements.push(<h2 key={`h2-${key++}`}>{line.slice(3).trim()}</h2>);
    } else if (line.startsWith("### ")) {
      const rawHeading = line.slice(4).trim();
      const anchorMatch = rawHeading.match(/\s*\{#([a-zA-Z0-9_-]+)\}\s*$/);
      if (anchorMatch) {
        const headingId = anchorMatch[1];
        const cleanTitle = rawHeading.replace(/\s*\{#[a-zA-Z0-9_-]+\}\s*$/, "").trim();
        elements.push(<h3 key={`h3-${key++}`} id={headingId}>{cleanTitle}</h3>);
      } else {
        elements.push(<h3 key={`h3-${key++}`}>{rawHeading}</h3>);
      }
    } else {
      elements.push(<p key={`p-${key++}`}>{renderInlineMarkdown(line)}</p>);
    }
  }
  flushList();
  return <>{elements}</>;
}

const LegalShell: React.FC<{ title: string; onNavigate: (path: string) => void; children: React.ReactNode }> = ({ title, onNavigate, children }) => (
  <div className="rp-legal-page">
    <header className="rp-legal-header">
      <a href="/" className="rp-brand" onClick={(e) => { e.preventDefault(); onNavigate("/"); }}>
        <RulePlanLogo size={22} />
        <span className="rp-brand-name">RulePlan</span>
      </a>
      <a href="/" className="rp-btn rp-btn--sm" onClick={(e) => { e.preventDefault(); onNavigate("/"); }}>
        ← Back to RulePlan
      </a>
    </header>
    <main className="rp-legal-main">
      <h1>{title}</h1>
      {children}
    </main>
    <footer className="rp-footer">
      <p className="rp-footer-disclaimer">{VERBATIM_DISCLAIMER}</p>
      <nav className="rp-footer-links" aria-label="Legal navigation">
        <a href="/terms" onClick={(e) => { e.preventDefault(); onNavigate("/terms"); }}>Terms</a>
        <a href="/privacy" onClick={(e) => { e.preventDefault(); onNavigate("/privacy"); }}>Privacy</a>
        <a href="/licenses" onClick={(e) => { e.preventDefault(); onNavigate("/licenses"); }}>Licenses</a>
      </nav>
    </footer>
  </div>
);

export const TermsPage: React.FC<LegalPageProps> = ({ onNavigate }) => {
  const polarTerms = renderPolarTermsSection({
    productName: "RulePlan",
    priceUsd: 29,
    billingType: "one_time",
    activationLimit: "3 active browsers/devices",
  });

  return (
    <LegalShell title="RulePlan Terms of Service" onNavigate={onNavigate}>
      <p style={{ color: "var(--rp-ink-muted)", fontSize: "13px" }}>
        Effective Date: December 29, 2026 · Operator: RigorLabs (operated by Itamar Shubin)
      </p>
      <h2>Scope of Service &amp; Non-Engineering Disclaimer</h2>
      <p>{VERBATIM_DISCLAIMER}</p>
      <h2>User Content Rights &amp; Local Processing Warranty</h2>
      <p>
        RulePlan processes PDF blueprints and architectural plans exclusively within your local web
        browser. By opening or annotating a PDF in RulePlan, you represent and warrant that you own
        the rights to the document or have lawful permission from the copyright holder, project
        owner, or architect to load, measure, and annotate it for estimating purposes.
      </p>
      <MarkdownBlocks markdown={polarTerms} />
    </LegalShell>
  );
};

export const PrivacyPage: React.FC<LegalPageProps> = ({ onNavigate }) => {
  const [cleared, setCleared] = useState(false);
  const polarPrivacy = renderPolarPrivacySection({ productName: "RulePlan", subdomain: "ruleplan.rigorlabs.dev" });

  const handleClearLocalData = async () => {
    await clearAllRulePlanLocalData();
    setCleared(true);
  };

  return (
    <LegalShell title="RulePlan Privacy Policy" onNavigate={onNavigate}>
      <p style={{ color: "var(--rp-ink-muted)", fontSize: "13px" }}>
        Effective Date: December 29, 2026 · Operator: RigorLabs (operated by Itamar Shubin)
      </p>
      <h2>100% Browser-Local Blueprint Processing</h2>
      <p>
        RulePlan runs entirely in your web browser. Your PDF blueprints, scale calibrations,
        measurements, trade layers, and cost estimates are <strong>never uploaded</strong> to any
        RigorLabs server or third-party cloud storage.
      </p>
      <p>
        Saved takeoff projects and custom trade presets are stored strictly on your own device using
        browser <code>IndexedDB</code> (<code>ruleplan-db</code>) and <code>localStorage</code>.
      </p>
      <MarkdownBlocks markdown={polarPrivacy} />
      <h2>Your Local Data &amp; Controls</h2>
      <p>
        You may permanently erase all locally stored RulePlan projects, custom trade presets, UI
        preferences, and cached Pro license data from this browser at any time:
      </p>
      <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "10px", alignItems: "flex-start" }}>
        <button type="button" className="rp-btn rp-btn--danger rp-btn--lg" onClick={handleClearLocalData}>
          Clear Local Data
        </button>
        {cleared && (
          <div role="status" style={{ padding: "10px 14px", borderRadius: "6px", background: "var(--rp-success-bg)", color: "var(--rp-success)", border: "1px solid #86efac", fontWeight: 600, fontSize: "13px" }}>
            Local projects, presets, and cached license data cleared.
          </div>
        )}
      </div>
    </LegalShell>
  );
};

export const LicensesPage: React.FC<LegalPageProps> = ({ onNavigate }) => (
  <LegalShell title="Open Source Licenses & Notices" onNavigate={onNavigate}>
    <p>
      RulePlan is built with permissive open-source software packages bundled locally at build time
      (zero unpinned CDN scripts; zero GPL/AGPL/LGPL/SSPL/BUSL dependencies).
    </p>
    <div className="rp-license-block">
      <strong>pdfjs-dist (4.10.38)</strong> — Apache License 2.0 (Mozilla Foundation)
      <pre className="rp-license-pre">{`Apache License, Version 2.0
Copyright Mozilla and individual contributors

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0

NOTICE:
This product includes PDF.js software developed by Mozilla (https://mozilla.github.io/pdf.js/).
The pdf.worker.min.mjs worker script is bundled locally with RulePlan.`}</pre>
    </div>
    <div className="rp-license-block">
      <strong>pdf-lib (1.17.1)</strong> — MIT License (Andrew Dillon)
      <pre className="rp-license-pre">{`MIT License
Copyright (c) 2019 Andrew Dillon

Permission is hereby granted, free of charge, to any person obtaining a copy of this software
and associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software.`}</pre>
    </div>
    <div className="rp-license-block">
      <strong>RigorLabs checkout-kit &amp; legal-templates</strong> — MIT License (RigorLabs)
      <pre className="rp-license-pre">{`MIT License
Copyright (c) 2026 RigorLabs (operated by Itamar Shubin)
Zero-dependency frontend checkout, license verification, and legal template utilities.`}</pre>
    </div>
    <div className="rp-license-block">
      <strong>react &amp; react-dom (19.0.0)</strong> — MIT License (Meta Platforms, Inc.)
      <pre className="rp-license-pre">{`MIT License
Copyright (c) Meta Platforms, Inc. and affiliates.`}</pre>
    </div>
    <div className="rp-license-block">
      <strong>vite (6.1.1) &amp; @vitejs/plugin-react (4.3.4)</strong> — MIT License (Evan You &amp; Vite Contributors)
    </div>
  </LegalShell>
);
