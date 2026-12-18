import React from "react";
import { createPortal } from "react-dom";

const h = React.createElement;
const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React;

const PLUGIN_ATTR = "data-pi-artifact-cards";
const LINK_KIND_ATTR = "data-pi-file-kind";
const MAX_CARDS_PER_TURN = 24;
const CACHE_TTL_EXISTS_MS = 30_000;
const CACHE_TTL_MISSING_MS = 8_000;
const BATCH_WINDOW_MS = 50;
const MAX_BATCH_SIZE = 40;

const EXT_KIND_MAP = {
  // Spreadsheets (green table)
  ".xlsx": "excel",
  ".xls": "excel",
  ".csv": "excel",
  ".xlsm": "excel",
  ".xlsb": "excel",
  ".ods": "excel",
  ".tsv": "excel",
  // HTML / Web (blue globe)
  ".html": "html",
  ".htm": "html",
  ".mhtml": "html",
  ".xhtml": "html",
  // Code (violet code brackets)
  ".json": "code",
  ".jsonc": "code",
  ".jsonl": "code",
  ".py": "code",
  ".pyw": "code",
  ".js": "code",
  ".mjs": "code",
  ".cjs": "code",
  ".ts": "code",
  ".tsx": "code",
  ".jsx": "code",
  ".css": "code",
  ".scss": "code",
  ".less": "code",
  ".xml": "code",
  ".yaml": "code",
  ".yml": "code",
  ".sql": "code",
  ".sh": "code",
  ".bash": "code",
  ".ps1": "code",
  ".bat": "code",
  ".cmd": "code",
  ".toml": "code",
  ".ini": "code",
  ".cfg": "code",
  ".conf": "code",
  ".vue": "code",
  ".svelte": "code",
  ".go": "code",
  ".rs": "code",
  ".java": "code",
  ".kt": "code",
  ".c": "code",
  ".cpp": "code",
  ".h": "code",
  ".hpp": "code",
  ".cs": "code",
  ".php": "code",
  ".rb": "code",
  ".lua": "code",
  ".r": "code",
  // Common office & media refinements
  ".pdf": "pdf",
  ".doc": "word",
  ".docx": "word",
  ".rtf": "word",
  ".odt": "word",
  ".ppt": "ppt",
  ".pptx": "ppt",
  ".odp": "ppt",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".gif": "image",
  ".webp": "image",
  ".svg": "image",
  ".bmp": "image",
  ".ico": "image",
  ".zip": "archive",
  ".rar": "archive",
  ".7z": "archive",
  ".tar": "archive",
  ".gz": "archive",
  ".piplug": "archive",
};

const KIND_LABELS_ZH = {
  excel: "表格文件",
  html: "网页文件",
  code: "代码文件",
  folder: "文件夹",
  pdf: "PDF 文档",
  word: "Word 文档",
  ppt: "演示文稿",
  image: "图片文件",
  archive: "压缩包",
  doc: "文档",
};

const KIND_LABELS_EN = {
  excel: "Spreadsheet",
  html: "Web page",
  code: "Code file",
  folder: "Folder",
  pdf: "PDF document",
  word: "Word document",
  ppt: "Presentation",
  image: "Image",
  archive: "Archive",
  doc: "Document",
};

const TEXT_DICTS = {
  zh: {
    open: "打开",
    openFolder: "打开",
    openInSidebarTooltip: "点击在侧边栏打开",
    openDirExternalFallbackToast: "侧边栏仅支持浏览当前工作区内的文件夹，已改用资源管理器打开",
    openTooltip: "用系统默认程序打开",
    openWithAppTooltip: (app) => `使用 ${app} 打开`,
    openFolderTooltip: "在资源管理器中打开文件夹",
    moreActions: "更多操作",
    revealInFolder: "打开所在文件夹",
    copyFullPath: "复制完整路径",
    openWithSystem: "用系统方式打开",
    openDirSystem: "在资源管理器中打开",
    copied: "已复制",
    statusAdded: "本轮新建",
    statusModified: "本轮修改",
  },
  en: {
    open: "Open",
    openFolder: "Open",
    openInSidebarTooltip: "Open in side panel",
    openDirExternalFallbackToast: "Side panel only browses folders in the workspace; opened in system file manager.",
    openTooltip: "Open with default app",
    openWithAppTooltip: (app) => `Open with ${app}`,
    openFolderTooltip: "Open folder",
    moreActions: "More actions",
    revealInFolder: "Open containing folder",
    copyFullPath: "Copy full path",
    openWithSystem: "Open with...",
    openDirSystem: "Open in Explorer",
    copied: "Copied",
    statusAdded: "Created this turn",
    statusModified: "Modified this turn",
  },
};

function getLocale() {
  const lang = (document.documentElement.lang || navigator.language || "zh").toLowerCase();
  return lang.startsWith("zh") ? "zh" : "en";
}

function getStrings() {
  return TEXT_DICTS[getLocale()] || TEXT_DICTS.zh;
}

function getKindLabel(kind) {
  const map = getLocale() === "zh" ? KIND_LABELS_ZH : KIND_LABELS_EN;
  return map[kind] || map.doc;
}

function svgDataUri(svg) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, " ").trim())}")`;
}

// Inline 14px SVG data URIs for message body local file links (zero DOM child mutation!)
const INLINE_ICON_SVGS = {
  excel: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="2.5" width="15" height="15" rx="3" fill="#DCFCE7" stroke="#16A34A" stroke-width="1.5"/><path d="M2.5 7.5h15M2.5 12.5h15M8 7.5v10" stroke="#16A34A" stroke-width="1.4"/></svg>`,
  html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7.2" fill="#DBEAFE" stroke="#2563EB" stroke-width="1.5"/><ellipse cx="10" cy="10" rx="3.4" ry="7.2" stroke="#2563EB" stroke-width="1.3"/><path d="M3.2 7.6h13.6M3.2 12.4h13.6" stroke="#2563EB" stroke-width="1.3"/></svg>`,
  code: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="3" width="15" height="14" rx="3" fill="#EDE9FE" stroke="#7C3AED" stroke-width="1.5"/><path d="M7.6 7.5L5.1 10l2.5 2.5M12.4 7.5L14.9 10l-2.5 2.5M10.8 6.8L9.2 13.2" stroke="#7C3AED" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  folder: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><path d="M2.5 5.5A1.8 1.8 0 0 1 4.3 3.7h3.4l1.7 1.8h6.3a1.8 1.8 0 0 1 1.8 1.8v7.2a1.8 1.8 0 0 1-1.8 1.8H4.3a1.8 1.8 0 0 1-1.8-1.8V5.5z" fill="#FEF3C7" stroke="#D97706" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  pdf: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><path d="M5 2.5h6.5L16 7v10.5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17.5V4A1.5 1.5 0 0 1 5 2.5z" fill="#FEE2E2" stroke="#DC2626" stroke-width="1.5" stroke-linejoin="round"/><path d="M11.5 2.5V7H16M6.5 11.5h7M6.5 14.5h5" stroke="#DC2626" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  word: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><path d="M5 2.5h6.5L16 7v10.5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17.5V4A1.5 1.5 0 0 1 5 2.5z" fill="#DBEAFE" stroke="#1D4ED8" stroke-width="1.5" stroke-linejoin="round"/><path d="M11.5 2.5V7H16M6.5 11h7M6.5 14h5" stroke="#1D4ED8" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  ppt: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="3.2" width="15" height="11.5" rx="2.2" fill="#FFEDD5" stroke="#EA580C" stroke-width="1.5"/><path d="M7 17.5h6M10 14.7v2.8M6.5 8.5h7" stroke="#EA580C" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  image: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="3" width="15" height="14" rx="2.5" fill="#CCFBF1" stroke="#0D9488" stroke-width="1.5"/><circle cx="7.2" cy="7.5" r="1.4" fill="#0D9488"/><path d="M3.5 14.5l3.8-3.8 2.8 2.6 2.2-2.2 4.2 3.4" stroke="#0D9488" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  archive: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><rect x="3" y="3" width="14" height="14" rx="2.5" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/><path d="M10 3v14M8.5 6h3M8.5 9h3M8.5 12h3" stroke="#475569" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  doc: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><path d="M5 2.5h6.5L16 7v10.5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17.5V4A1.5 1.5 0 0 1 5 2.5z" fill="#F1F5F9" stroke="#475569" stroke-width="1.5" stroke-linejoin="round"/><path d="M11.5 2.5V7H16M6.5 11h7M6.5 14h4.5" stroke="#475569" stroke-width="1.4" stroke-linecap="round"/></svg>`,
};

const INLINE_ICON_RULES = Object.entries(INLINE_ICON_SVGS)
  .map(
    ([kind, svg]) =>
      `.message-row.assistant a[${LINK_KIND_ATTR}="${kind}"]::before { background-image: ${svgDataUri(svg)}; }`,
  )
  .join("\n");

const STYLE_CSS = `
:root,
html[data-theme="dark"] {
  --pfac-card-bg: var(--ds-bg-elevated-opaque, #21242b);
  --pfac-card-bg-hover: var(--ds-tile-hover, #282c34);
  --pfac-card-border: rgba(255, 255, 255, 0.11);
  --pfac-card-border-hover: rgba(255, 255, 255, 0.22);
  --pfac-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
  --pfac-card-shadow-hover: 0 4px 12px rgba(0, 0, 0, 0.28);
  --pfac-title: var(--ds-text-primary, #f1f5f9);
  --pfac-desc: var(--ds-text-muted, #94a3b8);
  --pfac-btn-bg: rgba(255, 255, 255, 0.05);
  --pfac-btn-bg-hover: rgba(255, 255, 255, 0.11);
  --pfac-btn-border: rgba(255, 255, 255, 0.14);
  --pfac-btn-divider: rgba(255, 255, 255, 0.12);
  --pfac-btn-fg: var(--ds-text-primary, #e2e8f0);
  --pfac-menu-bg: var(--ds-bg-elevated-opaque, #252932);
  --pfac-menu-border: rgba(255, 255, 255, 0.14);
  --pfac-menu-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.28);
  --pfac-menu-hover: rgba(255, 255, 255, 0.08);
  --pfac-menu-fg: #f1f5f9;
  --pfac-menu-muted: #94a3b8;
  --pfac-ok: #10b981;
}

html[data-theme="light"],
html[data-base="light"] {
  --pfac-card-bg: #ffffff;
  --pfac-card-bg-hover: #f9fafb;
  --pfac-card-border: rgba(15, 23, 42, 0.10);
  --pfac-card-border-hover: rgba(15, 23, 42, 0.20);
  --pfac-card-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  --pfac-card-shadow-hover: 0 4px 12px rgba(15, 23, 42, 0.07);
  --pfac-title: #111827;
  --pfac-desc: #6b7280;
  --pfac-btn-bg: #ffffff;
  --pfac-btn-bg-hover: #f3f4f6;
  --pfac-btn-border: rgba(15, 23, 42, 0.13);
  --pfac-btn-divider: rgba(15, 23, 42, 0.10);
  --pfac-btn-fg: #374151;
  --pfac-menu-bg: #ffffff;
  --pfac-menu-border: rgba(15, 23, 42, 0.12);
  --pfac-menu-shadow: 0 10px 28px rgba(15, 23, 42, 0.13), 0 2px 6px rgba(15, 23, 42, 0.06);
  --pfac-menu-hover: #f3f4f6;
  --pfac-menu-fg: #1f2937;
  --pfac-menu-muted: #6b7280;
  --pfac-ok: #16a34a;
}

.pfac-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: min(100%, var(--chat-prose-max-width, 760px));
  margin: 4px 0 2px;
  box-sizing: border-box;
}

@media (max-width: 560px) {
  .pfac-grid {
    grid-template-columns: 1fr;
  }
}

.pfac-card {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 10px 11px;
  border-radius: 12px;
  background: var(--pfac-card-bg);
  border: 1px solid var(--pfac-card-border);
  box-shadow: var(--pfac-card-shadow);
  transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease;
  box-sizing: border-box;
  cursor: pointer;
}

.pfac-card:hover {
  background: var(--pfac-card-bg-hover);
  border-color: var(--pfac-card-border-hover);
  box-shadow: var(--pfac-card-shadow-hover);
  transform: translateY(-0.5px);
}

.pfac-card-main {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1 1 auto;
  min-width: 0;
  cursor: pointer;
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  text-align: left;
  font: inherit;
  color: inherit;
}

.pfac-card-main:focus-visible {
  outline: 2px solid var(--ds-focus, #3b82f6);
  outline-offset: 2px;
  border-radius: 8px;
}

.pfac-icon-badge {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pfac-icon-badge[data-kind="excel"]   { background: rgba(22, 163, 74, 0.11);  color: #16a34a; }
.pfac-icon-badge[data-kind="html"]    { background: rgba(37, 99, 235, 0.11);  color: #2563eb; }
.pfac-icon-badge[data-kind="code"]    { background: rgba(124, 58, 237, 0.11); color: #7c3aed; }
.pfac-icon-badge[data-kind="folder"]  { background: rgba(217, 119, 6, 0.12);  color: #d97706; }
.pfac-icon-badge[data-kind="pdf"]     { background: rgba(220, 38, 38, 0.11);  color: #dc2626; }
.pfac-icon-badge[data-kind="word"]    { background: rgba(29, 78, 216, 0.11);  color: #2563eb; }
.pfac-icon-badge[data-kind="ppt"]     { background: rgba(234, 88, 12, 0.11);  color: #ea580c; }
.pfac-icon-badge[data-kind="image"]   { background: rgba(13, 148, 136, 0.11); color: #0d9488; }
.pfac-icon-badge[data-kind="archive"] { background: rgba(100, 116, 139, 0.12); color: #64748b; }
.pfac-icon-badge[data-kind="doc"]     { background: rgba(100, 116, 139, 0.12); color: #64748b; }

html[data-theme="dark"] .pfac-icon-badge[data-kind="excel"]   { background: rgba(34, 197, 94, 0.16);  color: #4ade80; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="html"]    { background: rgba(59, 130, 246, 0.16); color: #60a5fa; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="code"]    { background: rgba(167, 139, 250, 0.16); color: #a78bfa; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="folder"]  { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="pdf"]     { background: rgba(248, 113, 113, 0.16); color: #f87171; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="word"]    { background: rgba(96, 165, 250, 0.16); color: #60a5fa; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="ppt"]     { background: rgba(251, 146, 60, 0.16); color: #fb923c; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="image"]   { background: rgba(45, 212, 191, 0.16); color: #2dd4bf; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="archive"] { background: rgba(148, 163, 184, 0.16); color: #cbd5e1; }
html[data-theme="dark"] .pfac-icon-badge[data-kind="doc"]     { background: rgba(148, 163, 184, 0.16); color: #cbd5e1; }

.pfac-meta {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pfac-filename {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--pfac-title);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pfac-desc {
  font-size: 11.5px;
  line-height: 1.3;
  color: var(--pfac-desc);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pfac-split {
  flex: none;
  display: inline-flex;
  align-items: stretch;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--pfac-btn-border);
  background: var(--pfac-btn-bg);
  overflow: hidden;
}

.pfac-split-primary,
.pfac-split-caret {
  appearance: none;
  border: 0;
  margin: 0;
  background: transparent;
  color: var(--pfac-btn-fg);
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background 120ms ease, color 120ms ease;
}

.pfac-split-primary {
  padding: 0 9px;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  gap: 4px;
}

.pfac-split-caret {
  width: 24px;
  padding: 0;
  border-left: 1px solid var(--pfac-btn-divider);
}

.pfac-split-primary:hover,
.pfac-split-caret:hover,
.pfac-split-caret[aria-expanded="true"] {
  background: var(--pfac-btn-bg-hover);
}

.pfac-split-primary:focus-visible,
.pfac-split-caret:focus-visible {
  outline: 2px solid var(--ds-focus, #3b82f6);
  outline-offset: -2px;
}

.pfac-split-primary[data-copied="true"] {
  color: var(--pfac-ok);
}

.pfac-menu {
  position: fixed;
  min-width: 176px;
  max-width: 260px;
  padding: 5px;
  border-radius: 10px;
  background: var(--pfac-menu-bg);
  border: 1px solid var(--pfac-menu-border);
  box-shadow: var(--pfac-menu-shadow);
  color: var(--pfac-menu-fg);
  font-family: var(--font-sans, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 12.5px;
  line-height: 1.4;
  box-sizing: border-box;
  user-select: none;
  animation: pfac-menu-in 110ms ease-out;
}

@keyframes pfac-menu-in {
  from { opacity: 0; transform: translateY(-3px) scale(0.98); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}

.pfac-menu-item {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--pfac-menu-fg);
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 7px;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 100ms ease;
}

.pfac-menu-item:hover,
.pfac-menu-item:focus-visible {
  background: var(--pfac-menu-hover);
  outline: none;
}

.pfac-menu-item-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--pfac-menu-muted);
}

.pfac-menu-item-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pfac-menu-footer {
  margin-top: 4px;
  padding: 5px 9px 3px;
  border-top: 1px solid var(--pfac-btn-divider);
  font-size: 11px;
  color: var(--pfac-menu-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Inline file-type icon before local file links inside assistant message body */
.message-row.assistant a[${LINK_KIND_ATTR}]::before {
  content: "";
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: 4px;
  vertical-align: -2.2px;
  background-repeat: no-repeat;
  background-position: center;
  background-size: contain;
  pointer-events: none;
}

${INLINE_ICON_RULES}

@media (prefers-reduced-motion: reduce) {
  .pfac-card,
  .pfac-split-primary,
  .pfac-split-caret,
  .pfac-menu {
    transition: none;
    animation: none;
  }
}
`;

function KindSvg({ kind }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 20 20",
    fill: "none",
    "aria-hidden": true,
  };
  switch (kind) {
    case "excel":
      return h(
        "svg",
        common,
        h("rect", { x: 2.5, y: 2.5, width: 15, height: 15, rx: 2.8, stroke: "currentColor", strokeWidth: 1.55 }),
        h("path", { d: "M2.5 7.5h15M2.5 12.5h15M7.8 7.5v10", stroke: "currentColor", strokeWidth: 1.4 }),
      );
    case "html":
      return h(
        "svg",
        common,
        h("circle", { cx: 10, cy: 10, r: 7.2, stroke: "currentColor", strokeWidth: 1.55 }),
        h("ellipse", { cx: 10, cy: 10, rx: 3.4, ry: 7.2, stroke: "currentColor", strokeWidth: 1.35 }),
        h("path", { d: "M3.2 7.6h13.6M3.2 12.4h13.6", stroke: "currentColor", strokeWidth: 1.35 }),
      );
    case "code":
      return h(
        "svg",
        common,
        h("path", {
          d: "M7.2 6.2L3.4 10l3.8 3.8M12.8 6.2L16.6 10l-3.8 3.8M11.2 4.8L8.8 15.2",
          stroke: "currentColor",
          strokeWidth: 1.65,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }),
      );
    case "folder":
      return h(
        "svg",
        common,
        h("path", {
          d: "M2.5 5.4A1.8 1.8 0 0 1 4.3 3.6h3.5l1.7 1.8h6.2a1.8 1.8 0 0 1 1.8 1.8v7.3a1.8 1.8 0 0 1-1.8 1.8H4.3a1.8 1.8 0 0 1-1.8-1.8V5.4z",
          stroke: "currentColor",
          strokeWidth: 1.55,
          strokeLinejoin: "round",
        }),
      );
    case "pdf":
      return h(
        "svg",
        common,
        h("path", {
          d: "M5 2.5h6.5L16 7v9.8a1.2 1.2 0 0 1-1.2 1.2H5.2A1.2 1.2 0 0 1 4 16.8V3.7A1.2 1.2 0 0 1 5.2 2.5z",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinejoin: "round",
        }),
        h("path", {
          d: "M11.5 2.5V7H16M6.8 11.5h6.4M6.8 14.3h4.2",
          stroke: "currentColor",
          strokeWidth: 1.45,
          strokeLinecap: "round",
        }),
      );
    case "word":
      return h(
        "svg",
        common,
        h("path", {
          d: "M5 2.5h6.5L16 7v9.8a1.2 1.2 0 0 1-1.2 1.2H5.2A1.2 1.2 0 0 1 4 16.8V3.7A1.2 1.2 0 0 1 5.2 2.5z",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinejoin: "round",
        }),
        h("path", {
          d: "M11.5 2.5V7H16M6.8 11h6.4M6.8 13.8h6.4M6.8 16h3.6",
          stroke: "currentColor",
          strokeWidth: 1.35,
          strokeLinecap: "round",
        }),
      );
    case "ppt":
      return h(
        "svg",
        common,
        h("rect", { x: 2.5, y: 3.2, width: 15, height: 11.2, rx: 2, stroke: "currentColor", strokeWidth: 1.55 }),
        h("path", {
          d: "M7 17.3h6M10 14.4v2.9M6.8 8.8h6.4",
          stroke: "currentColor",
          strokeWidth: 1.45,
          strokeLinecap: "round",
        }),
      );
    case "image":
      return h(
        "svg",
        common,
        h("rect", { x: 2.5, y: 3, width: 15, height: 14, rx: 2.4, stroke: "currentColor", strokeWidth: 1.55 }),
        h("circle", { cx: 7.2, cy: 7.5, r: 1.3, fill: "currentColor" }),
        h("path", {
          d: "M3.5 14.6l3.8-3.8 2.8 2.6 2.2-2.2 4.2 3.4",
          stroke: "currentColor",
          strokeWidth: 1.4,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }),
      );
    case "archive":
      return h(
        "svg",
        common,
        h("rect", { x: 3, y: 3, width: 14, height: 14, rx: 2.4, stroke: "currentColor", strokeWidth: 1.55 }),
        h("path", {
          d: "M10 3v14M8.5 6.2h3M8.5 9.2h3M8.5 12.2h3",
          stroke: "currentColor",
          strokeWidth: 1.45,
          strokeLinecap: "round",
        }),
      );
    default:
      return h(
        "svg",
        common,
        h("path", {
          d: "M5.2 2.5h6.3L16 7v9.8a1.2 1.2 0 0 1-1.2 1.2H5.2A1.2 1.2 0 0 1 4 16.8V3.7A1.2 1.2 0 0 1 5.2 2.5z",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinejoin: "round",
        }),
        h("path", {
          d: "M11.5 2.5V7H16M6.8 11.2h6.4M6.8 14.2h4.2",
          stroke: "currentColor",
          strokeWidth: 1.4,
          strokeLinecap: "round",
        }),
      );
  }
}

function ChevronDownSvg() {
  return h(
    "svg",
    { width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true },
    h("path", {
      d: "M4 6l4 4 4-4",
      stroke: "currentColor",
      strokeWidth: 1.7,
      strokeLinecap: "round",
      strokeLinejoin: "round",
    }),
  );
}

function MenuIconSvg({ name }) {
  const props = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true };
  if (name === "folder") {
    return h(
      "svg",
      props,
      h("path", {
        d: "M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.4 1.5h4.8A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7z",
        stroke: "currentColor",
        strokeWidth: 1.35,
        strokeLinejoin: "round",
      }),
    );
  }
  if (name === "copy") {
    return h(
      "svg",
      props,
      h("rect", { x: 5.5, y: 5.5, width: 8, height: 8, rx: 1.5, stroke: "currentColor", strokeWidth: 1.35 }),
      h("path", {
        d: "M10.5 5.5V3.8A1.3 1.3 0 0 0 9.2 2.5H3.8A1.3 1.3 0 0 0 2.5 3.8v5.4a1.3 1.3 0 0 0 1.3 1.3h1.7",
        stroke: "currentColor",
        strokeWidth: 1.35,
      }),
    );
  }
  return h(
    "svg",
    props,
    h("path", {
      d: "M9.5 2.5h4v4M13.5 2.5L7.5 8.5M12 9.2v3.3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.3",
      stroke: "currentColor",
      strokeWidth: 1.35,
      strokeLinecap: "round",
      strokeLinejoin: "round",
    }),
  );
}

function classifyKind(nameOrPath, isDirectory) {
  if (isDirectory) return "folder";
  const cleaned = stripLineNumber(String(nameOrPath || ""));
  if (/[\\/]$/.test(cleaned)) return "folder";
  const base = cleaned.split(/[\\/]/).pop() || cleaned;
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "doc";
  const ext = base.slice(dot).toLowerCase();
  return EXT_KIND_MAP[ext] || "doc";
}

function stripLineNumber(raw) {
  if (typeof raw !== "string") return "";
  let s = raw.trim();
  if ((s.startsWith("<") && s.endsWith(">")) || (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  const m = s.match(/^(.*?):(\d+)(?::(\d+))?$/);
  if (m && m[1].length > 2) return m[1];
  return s;
}

function isLocalLinkHref(href) {
  if (typeof href !== "string") return false;
  const s = href.trim();
  if (!s || s.startsWith("#")) return false;
  if (/^(?:https?|mailto|tel|javascript|data|blob|about|chrome|edge|vscode):/i.test(s)) return false;
  if (/^file:/i.test(s)) return true;
  if (/^[A-Za-z]:[\\/]/.test(s)) return true;
  if (/^\/[A-Za-z]:[\\/]/.test(s)) return true;
  if (s.startsWith("\\\\")) return true;
  if (s.startsWith("/") || s.startsWith("./") || s.startsWith("../")) return true;
  // Relative file path with extension (e.g. report.xlsx or out/index.html)
  if (/^[^\s<>]+\.[A-Za-z0-9]{1,8}(?::\d+(?::\d+)?)?$/.test(s)) return true;
  return false;
}

function isExcludedScratchPaste(rawPath) {
  const norm = String(rawPath || "").replace(/\\/g, "/").toLowerCase();
  return norm.includes("/.pi-desktop/scratch/") && norm.includes("/pasted/pasted-");
}

function dedupeKey(rawPath) {
  let s = stripLineNumber(String(rawPath || ""));
  if (/^file:\/+/i.test(s)) {
    s = s.replace(/^file:\/+/i, "");
  }
  if (/%[0-9A-Fa-f]{2}/.test(s)) {
    try {
      s = decodeURIComponent(s);
    } catch {
      // keep original
    }
  }
  if (/^\/[A-Za-z]:[\\/]/.test(s)) s = s.slice(1);
  return s.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

function extractBaseName(rawPath) {
  const s = stripLineNumber(String(rawPath || "")).replace(/[\\/]+$/, "");
  const parts = s.split(/[\\/]/);
  return parts[parts.length - 1] || s;
}

function stripFencedCodeBlocks(markdown) {
  if (typeof markdown !== "string" || !markdown) return "";
  const lines = markdown.split(/\r?\n/);
  const out = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  for (const line of lines) {
    const openMatch = !inFence && line.match(/^\s*(`{3,}|~{3,})/);
    if (openMatch) {
      inFence = true;
      fenceChar = openMatch[1][0];
      fenceLen = openMatch[1].length;
      out.push("");
      continue;
    }
    if (inFence) {
      const closeRe = new RegExp(`^\\s*${fenceChar === "`" ? "`" : "~"}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) {
        inFence = false;
      }
      out.push("");
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

function cleanCaption(raw) {
  if (typeof raw !== "string") return "";
  let s = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .replace(/^[\s\-—–·•:|：,，。；;、()（）\[\]【】]+/, "")
    .replace(/[\s\-—–·•:|：,，。；;、]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  if (s.length > 48) s = s.slice(0, 47).trim() + "…";
  return s;
}

function isRedundantLabel(label, rawPath) {
  const cleanLabel = cleanCaption(label).toLowerCase();
  if (!cleanLabel) return true;
  const base = extractBaseName(rawPath).toLowerCase();
  const baseNoExt = base.replace(/\.[^.]+$/, "");
  const normPath = stripLineNumber(rawPath).replace(/\//g, "\\").toLowerCase();
  if (cleanLabel === base || cleanLabel === normPath) return true;
  if (cleanLabel.startsWith(base + ":")) return true;
  if (normPath.endsWith("\\" + cleanLabel) || normPath.endsWith("/" + cleanLabel)) return true;
  if (baseNoExt.length >= 3 && cleanLabel === baseNoExt) return true;
  return false;
}

function extractLineContextCaption(line, matchStart, matchEnd) {
  const after = line.slice(matchEnd);
  // Look for explicit separator caption after the link/path: "— 说明", "- 说明", "：说明", "（说明）"
  const afterSep = after.match(/^\s*(?:—|--|–|-|：|:|\||·)\s*([^(\[\n]{2,64})/);
  if (afterSep) {
    const cap = cleanCaption(afterSep[1]);
    if (cap && !/^[A-Za-z]:[\\/]/.test(cap)) return cap;
  }
  const afterParen = after.match(/^\s*[（(]([^）)\n]{2,48})[）)]/);
  if (afterParen) {
    const cap = cleanCaption(afterParen[1]);
    if (cap && !/^[A-Za-z]:[\\/]/.test(cap)) return cap;
  }

  // Look for concise prefix label before the link/path: "- 汇总报表：[xxx](...)"
  const before = line.slice(0, matchStart).replace(/^\s*(?:[-*+•]|\d+[.)、])\s*/, "");
  const beforeColon = before.match(/^([^：:\n]{2,26})[：:]\s*$/);
  if (beforeColon) {
    const cap = cleanCaption(beforeColon[1]);
    if (cap && !/^[A-Za-z]:[\\/]/.test(cap)) return cap;
  }
  return "";
}

function parseMarkdownLinksOnLine(line) {
  const results = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    if (line[i] !== "[") {
      i += 1;
      continue;
    }
    // Skip Markdown image syntax ![alt](src)
    const isImage = i > 0 && line[i - 1] === "!";
    const closeBracket = line.indexOf("]", i + 1);
    if (closeBracket === -1 || closeBracket + 1 >= n || line[closeBracket + 1] !== "(") {
      i += 1;
      continue;
    }

    const label = line.slice(i + 1, closeBracket);
    let p = closeBracket + 2;
    while (p < n && line[p] === " ") p += 1;

    let target = "";
    let endIdx = -1;

    if (p < n && line[p] === "<") {
      const closeAngle = line.indexOf(">", p + 1);
      if (closeAngle !== -1) {
        let afterAngle = closeAngle + 1;
        while (afterAngle < n && line[afterAngle] === " ") afterAngle += 1;
        if (afterAngle < n && line[afterAngle] === ")") {
          target = line.slice(p + 1, closeAngle).trim();
          endIdx = afterAngle + 1;
        }
      }
    } else {
      let depth = 1;
      let cursor = p;
      while (cursor < n && depth > 0) {
        const ch = line[cursor];
        if (ch === "(") depth += 1;
        else if (ch === ")") {
          depth -= 1;
          if (depth === 0) break;
        }
        cursor += 1;
      }
      if (depth === 0) {
        target = line.slice(p, cursor).trim();
        // Strip optional Markdown link title: (path "title")
        const titleMatch = target.match(/^(.*?)\s+["'][^"']*["']$/);
        if (titleMatch) target = titleMatch[1].trim();
        endIdx = cursor + 1;
      }
    }

    if (endIdx !== -1 && target && !isImage) {
      results.push({ label, target, start: i, end: endIdx });
      i = endIdx;
    } else {
      i = closeBracket + 1;
    }
  }
  return results;
}

function extractCandidatesFromMarkdown(markdown) {
  const candidates = [];
  const cleanedMd = stripFencedCodeBlocks(markdown);
  const lines = cleanedMd.split(/\r?\n/);

  for (const line of lines) {
    if (!line || line.length > 4000) continue;
    const occupied = [];

    // 1. Markdown links [label](target)
    const links = parseMarkdownLinksOnLine(line);
    for (const lk of links) {
      occupied.push([lk.start, lk.end]);
      if (!isLocalLinkHref(lk.target) || isExcludedScratchPaste(lk.target)) continue;
      let desc = "";
      if (!isRedundantLabel(lk.label, lk.target)) {
        desc = cleanCaption(lk.label);
      }
      if (!desc) {
        desc = extractLineContextCaption(line, lk.start, lk.end);
      }
      candidates.push({
        rawPath: lk.target,
        desc,
        priority: 3,
      });
    }

    const overlaps = (s, e) => occupied.some(([os, oe]) => s < oe && e > os);

    // 2. Inline code spans containing absolute Windows / UNC / file:// paths
    const codeRe = /`([^`\r\n]{3,320})`/g;
    let cm;
    while ((cm = codeRe.exec(line)) !== null) {
      const start = cm.index;
      const end = cm.index + cm[0].length;
      if (overlaps(start, end)) continue;
      const inner = cm[1].trim();
      if (/^(?:[A-Za-z]:[\\/]|\\\\|file:\/\/\/)/i.test(inner) && !isExcludedScratchPaste(inner)) {
        occupied.push([start, end]);
        const desc = extractLineContextCaption(line, start, end);
        candidates.push({
          rawPath: inner,
          desc,
          priority: 2,
        });
      }
    }

    // 3a. Bare Windows file paths (supports spaces & parentheses in segments before file extension)
    const bareWinFileRe = /(?:^|[\s(>「【（:：])([A-Za-z]:[\\/][^\r\n<>"'`，。；：！？、》】）|]{1,250}?\.(?:[A-Za-z][A-Za-z0-9]{0,7}|7z)(?::\d+(?::\d+)?)?)(?=[\s<>"'`，。；：！？、》】）|)\](（]|$)/g;
    let bm;
    while ((bm = bareWinFileRe.exec(line)) !== null) {
      const rawCandidate = bm[1].replace(/[.,;:!?)\]}'"]+$/, "").trim();
      const start = bm.index + bm[0].indexOf(bm[1]);
      const end = start + rawCandidate.length;
      if (overlaps(start, end)) continue;
      if (!rawCandidate || rawCandidate.length < 4 || isExcludedScratchPaste(rawCandidate)) continue;
      occupied.push([start, end]);
      const desc = extractLineContextCaption(line, start, end);
      candidates.push({
        rawPath: rawCandidate,
        desc,
        priority: 1,
      });
    }

    // 3b. Bare Windows directory paths without extension (no spaces)
    const bareWinDirRe = /(?:^|[\s(>「【（:：])([A-Za-z]:[\\/][^\s<>"'`，。；：！？、》】）|]{2,260})/g;
    while ((bm = bareWinDirRe.exec(line)) !== null) {
      const rawCandidate = bm[1].replace(/[.,;:!?)\]}'"]+$/, "");
      const start = bm.index + bm[0].indexOf(bm[1]);
      const end = start + rawCandidate.length;
      if (overlaps(start, end)) continue;
      if (!rawCandidate || rawCandidate.length < 4 || isExcludedScratchPaste(rawCandidate)) continue;
      occupied.push([start, end]);
      const desc = extractLineContextCaption(line, start, end);
      candidates.push({
        rawPath: rawCandidate,
        desc,
        priority: 1,
      });
    }
  }

  return candidates;
}

function extractCandidatesFromRowDom(rowEl) {
  if (!rowEl) return [];
  const results = [];
  // (DOM turn-changes & rendered local links)

  // A. Built-in turn-changes rows (Write / Edit snapshots in this exact assistant turn)
  const changeRows = rowEl.querySelectorAll(".turn-changes-row");
  for (const btn of changeRows) {
    const status = btn.getAttribute("data-status") || "";
    const rolledBack = btn.hasAttribute("data-rolled-back");
    if (status === "deleted" || rolledBack) continue;
    const pathEl = btn.querySelector(".turn-changes-path");
    const rawPath = (pathEl?.textContent || "").trim();
    if (!rawPath || isExcludedScratchPaste(rawPath)) continue;
    results.push({
      rawPath,
      desc: "",
      status,
      priority: 4,
    });
  }

  // B. Rendered local links inside assistant message body (excluding our own cards)
  const anchors = rowEl.querySelectorAll(".prose-chat a[href], .message-bubble a[href]");
  for (const a of anchors) {
    if (a.closest(`[${PLUGIN_ATTR}]`)) continue;
    const href = (a.getAttribute("href") || "").trim();
    if (!isLocalLinkHref(href) || isExcludedScratchPaste(href)) continue;
    const text = (a.textContent || "").trim();
    const desc = !isRedundantLabel(text, href) ? cleanCaption(text) : "";
    results.push({
      rawPath: href,
      desc,
      priority: 2,
    });
  }

  return results;
}

function mergeCandidateLists(lists) {
  const byKey = new Map();
  for (const list of lists) {
    for (const item of list) {
      const key = dedupeKey(item.rawPath);
      if (!key) continue;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { ...item });
      } else {
        if (!existing.desc && item.desc) {
          existing.desc = item.desc;
        } else if (item.desc && existing.desc && item.priority > existing.priority) {
          existing.desc = item.desc;
        }
        if (item.status && !existing.status) {
          existing.status = item.status;
        }
      }
    }
  }
  return [...byKey.values()].slice(0, MAX_CARDS_PER_TURN);
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function buildFallbackDescription(item) {
  const kindLabel = getKindLabel(item.kind);
  const parts = [];
  if (item.status === "added") parts.push(getStrings().statusAdded);
  else if (item.status === "modified") parts.push(getStrings().statusModified);
  else parts.push(kindLabel);

  if (item.isDirectory) {
    if (item.parentName) parts.push(item.parentName);
  } else {
    const sizeText = formatFileSize(item.size);
    if (sizeText) parts.push(sizeText);
    else if (item.parentName) parts.push(item.parentName);
  }
  return parts.join(" · ");
}

const FILE_MANAGER_VIEW = { pluginId: "pi.file-manager", viewId: "manager" };
const BROWSER_VIEW = { pluginId: "pi.browser", viewId: "browser" };

function isWorkPanelStore(candidate) {
  if (!candidate || (typeof candidate !== "object" && typeof candidate !== "function")) return false;
  if (typeof candidate.getState !== "function") return false;
  try {
    const state = candidate.getState();
    return Boolean(
      state &&
        typeof state === "object" &&
        typeof state.openWorkPanelTab === "function" &&
        typeof state.openFileInWorkPanel === "function",
    );
  } catch {
    return false;
  }
}

function getReactFiberFromDom(domNode) {
  if (!domNode || typeof domNode !== "object") return null;
  for (const key of Object.keys(domNode)) {
    if (key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$")) {
      return domNode[key];
    }
  }
  return null;
}

function findStoreInFiberHooks(fiber) {
  let hook = fiber?.memoizedState;
  let guard = 0;
  while (hook && guard < 300) {
    guard += 1;
    const ms = hook.memoizedState;
    if (Array.isArray(ms) && ms.length >= 2 && Array.isArray(ms[1])) {
      for (const dep of ms[1]) {
        if (isWorkPanelStore(dep)) return dep;
      }
    } else if (isWorkPanelStore(ms)) {
      return ms;
    }
    if (ms && typeof ms === "object" && "current" in ms && isWorkPanelStore(ms.current)) {
      return ms.current;
    }
    hook = hook.next;
  }
  return null;
}

function normalizeComparePath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function matchWorkspaceRoot(absPath, workspace) {
  if (!absPath || !workspace) return { inWorkspace: false, isRoot: false, primaryRelativePath: null };
  const targetPosix = String(absPath).replace(/\\/g, "/").replace(/\/+$/, "");
  const targetNorm = targetPosix.toLowerCase();
  if (!targetNorm) return { inWorkspace: false, isRoot: false, primaryRelativePath: null };

  const primaryRoot = typeof workspace.path === "string" ? workspace.path : "";
  if (primaryRoot) {
    const primaryPosix = String(primaryRoot).replace(/\\/g, "/").replace(/\/+$/, "");
    const primaryNorm = primaryPosix.toLowerCase();
    if (primaryNorm) {
      if (targetNorm === primaryNorm) {
        return { inWorkspace: true, isRoot: true, primaryRelativePath: "" };
      }
      if (targetNorm.startsWith(primaryNorm + "/")) {
        return {
          inWorkspace: true,
          isRoot: false,
          primaryRelativePath: targetPosix.slice(primaryPosix.length + 1),
        };
      }
    }
  }

  if (Array.isArray(workspace.roots)) {
    for (const r of workspace.roots) {
      const rp = typeof r === "string" ? r : r?.path;
      if (!rp) continue;
      const rootNorm = normalizeComparePath(rp);
      if (!rootNorm) continue;
      if (targetNorm === rootNorm) return { inWorkspace: true, isRoot: true, primaryRelativePath: null };
      if (targetNorm.startsWith(rootNorm + "/")) return { inWorkspace: true, isRoot: false, primaryRelativePath: null };
    }
  }
  return { inWorkspace: false, isRoot: false, primaryRelativePath: null };
}

function isSessionScratchPath(absPath) {
  return /[\\/]\.pi-desktop[\\/]scratch[\\/]/i.test(String(absPath || ""));
}

function hasWorkPanelPluginView(pluginViews, ref) {
  return (
    Array.isArray(pluginViews) &&
    pluginViews.some(
      (v) => v && v.placement !== "sidebar" && v.pluginId === ref.pluginId && v.viewId === ref.viewId,
    )
  );
}

function tryClickMatchingRowLink(cardEl, target) {
  const rowEl = cardEl?.closest?.(".message-row.assistant");
  if (!rowEl || !target?.absolutePath) return false;
  const targetKey = dedupeKey(target.absolutePath);
  const targetRelKey = target.relativePath ? dedupeKey(target.relativePath) : "";
  const anchors = rowEl.querySelectorAll(".prose-chat a[href], .message-bubble a[href]");
  for (const a of anchors) {
    if (a.closest(`[${PLUGIN_ATTR}]`)) continue;
    const href = (a.getAttribute("href") || "").trim();
    if (!isLocalLinkHref(href)) continue;
    const key = dedupeKey(href);
    if (key && (key === targetKey || (targetRelKey && key === targetRelKey))) {
      a.click();
      return true;
    }
  }
  return false;
}

let disposeAll = null;

export function onLoad(pi) {
  const disposers = [];
  const pathMetaCache = new Map(); // rawPath -> { data, ts }
  const dirAbsPaths = new Set(); // normalized absolute directory paths for inline icon upgrade
  const pendingWaiters = new Map(); // rawPath -> Array<(meta) => void>
  let batchTimer = null;
  let activeMenuCloser = null;
  let linkObserver = null;
  let decorateTimer = null;
  let cachedHostStore = null;
  let unloaded = false;

  const callPlugin = (method, args = {}) => pi.dispatch("plugin.call", { method, args });

  function findHostStore(startEl) {
    if (isWorkPanelStore(cachedHostStore)) return cachedHostStore;
    const visited = new Set();

    if (startEl) {
      let fiber = getReactFiberFromDom(startEl);
      let steps = 0;
      while (fiber && steps < 200) {
        steps += 1;
        if (visited.has(fiber)) break;
        visited.add(fiber);
        const found = findStoreInFiberHooks(fiber);
        if (found) {
          cachedHostStore = found;
          return found;
        }
        fiber = fiber.return;
      }
    }

    const rootEl = document.getElementById("root") || document.body?.firstElementChild;
    if (rootEl) {
      let rootFiber = getReactFiberFromDom(rootEl);
      if (!rootFiber && rootEl.firstElementChild) {
        rootFiber = getReactFiberFromDom(rootEl.firstElementChild);
      }
      if (rootFiber) {
        const queue = [rootFiber];
        let inspected = 0;
        while (queue.length > 0 && inspected < 400) {
          const node = queue.shift();
          if (!node || visited.has(node)) continue;
          visited.add(node);
          inspected += 1;
          const found = findStoreInFiberHooks(node);
          if (found) {
            cachedHostStore = found;
            return found;
          }
          if (node.child) queue.push(node.child);
          if (node.sibling) queue.push(node.sibling);
        }
      }
    }

    return null;
  }

  async function openInSidePanel(target, cardEl) {
    if (!target?.absolutePath) return { ok: false, error: "empty path" };

    const store = findHostStore(cardEl);
    if (!store) {
      if (tryClickMatchingRowLink(cardEl, target)) {
        return { ok: true, method: "dom.linkClick" };
      }
      await callPlugin("openDefault", { path: target.absolutePath }).catch(() => {});
      return { ok: true, method: "fallback.openDefault" };
    }

    let state = store.getState();
    if (!state || !state.activeSessionId || state.workspace?.remote) {
      await callPlugin("openDefault", { path: target.absolutePath }).catch(() => {});
      return { ok: true, method: "fallback.remoteOrNoSession" };
    }

    const wsMatch = matchWorkspaceRoot(target.absolutePath, state.workspace);
    const inAnyWorkspace = wsMatch.inWorkspace;
    const liveLocation = wsMatch.primaryRelativePath || target.absolutePath;
    const inScratch = isSessionScratchPath(target.absolutePath);
    const isHtml = !target.isDirectory && /\.html?$/i.test(target.ext || target.absolutePath || "");
    // 1. HTML files inside workspace or session scratch -> live preview in built-in sidebar browser
    if (isHtml && (inAnyWorkspace || inScratch)) {
      if (!hasWorkPanelPluginView(state.pluginViews, BROWSER_VIEW) && typeof state.refreshPluginViews === "function") {
        try {
          await state.refreshPluginViews();
          state = store.getState();
        } catch {
          // ignore
        }
      }
      if (hasWorkPanelPluginView(state.pluginViews, BROWSER_VIEW) && typeof state.openUrlInWorkPanel === "function") {
        state.openUrlInWorkPanel(target.absolutePath);
        return { ok: true, method: "sidebar.browser" };
      }
    }

    let hasFileManager = hasWorkPanelPluginView(state.pluginViews, FILE_MANAGER_VIEW);
    if (!hasFileManager && typeof state.refreshPluginViews === "function") {
      try {
        await state.refreshPluginViews();
        state = store.getState();
        hasFileManager = hasWorkPanelPluginView(state.pluginViews, FILE_MANAGER_VIEW);
      } catch {
        // ignore
      }
    }

    // 2. Directories
    if (target.isDirectory) {
      if (inAnyWorkspace && hasFileManager && typeof state.openWorkPanelTab === "function") {
        const tab = {
          id: "plugin:pi.file-manager/manager",
          kind: "plugin",
          resource: "pi.file-manager/manager",
        };
        if (!wsMatch.isRoot) {
          tab.location = liveLocation;
        }
        state.openWorkPanelTab(tab);
        return { ok: true, method: "sidebar.fileManagerDir" };
      }
      // Side panel cannot browse directories outside the active workspace; open in system file manager with notice
      const strings = getStrings();
      try {
        if (typeof state.showToast === "function") {
          state.showToast(strings.openDirExternalFallbackToast, { variant: "info" });
        }
      } catch {
        // ignore
      }
      await callPlugin("openDefault", { path: target.absolutePath }).catch(() => {});
      return { ok: true, method: "fallback.externalDir" };
    }

    // 3. Regular files (workspace & external/scratch files via File Manager rich preview)
    if (hasFileManager && typeof state.openWorkPanelTab === "function") {
      state.openWorkPanelTab({
        id: "plugin:pi.file-manager/manager",
        kind: "plugin",
        resource: "pi.file-manager/manager",
        location: liveLocation,
      });
      return { ok: true, method: inAnyWorkspace ? "sidebar.fileManager" : "sidebar.fileManagerExternal" };
    }

    // 4. Built-in WorkPanel file viewer fallback (when File Manager plugin is disabled)
    if (typeof state.openFileInWorkPanel === "function") {
      state.openFileInWorkPanel(liveLocation);
      return { ok: true, method: "sidebar.fileViewer" };
    }

    await callPlugin("openDefault", { path: target.absolutePath }).catch(() => {});
    return { ok: true, method: "fallback.openDefault" };
  }
  function getCachedMeta(rawPath) {
    const entry = pathMetaCache.get(rawPath);
    if (!entry) return null;
    const ttl = entry.data?.exists ? CACHE_TTL_EXISTS_MS : CACHE_TTL_MISSING_MS;
    if (Date.now() - entry.ts > ttl) {
      pathMetaCache.delete(rawPath);
      return null;
    }
    return entry.data;
  }

  function flushBatch() {
    batchTimer = null;
    if (unloaded || pendingWaiters.size === 0) return;

    const allPaths = [...pendingWaiters.keys()];
    const batch = allPaths.slice(0, MAX_BATCH_SIZE);
    const waitersForBatch = new Map();
    for (const p of batch) {
      waitersForBatch.set(p, pendingWaiters.get(p) || []);
      pendingWaiters.delete(p);
    }

    if (pendingWaiters.size > 0 && !batchTimer) {
      batchTimer = setTimeout(flushBatch, 140);
    }

    callPlugin("inspectPaths", { paths: batch })
      .then((res) => {
        const items = Array.isArray(res?.items) ? res.items : [];
        const byRaw = new Map();
        for (const it of items) {
          if (it && typeof it.raw === "string") {
            byRaw.set(it.raw, it);
            pathMetaCache.set(it.raw, { data: it, ts: Date.now() });
            if (it.exists && it.isDirectory && it.absolutePath) {
              dirAbsPaths.add(dedupeKey(it.absolutePath));
            }
          }
        }
        for (const [raw, callbacks] of waitersForBatch) {
          const meta = byRaw.get(raw) || { raw, exists: false };
          for (const cb of callbacks) {
            try {
              cb(meta);
            } catch {
              // ignore
            }
          }
        }
        scheduleDecorateLinks();
      })
      .catch(() => {
        for (const [raw, callbacks] of waitersForBatch) {
          const fallback = { raw, exists: false };
          for (const cb of callbacks) {
            try {
              cb(fallback);
            } catch {
              // ignore
            }
          }
        }
      });
  }

  function inspectPathsBatched(rawPaths) {
    return new Promise((resolve) => {
      if (!rawPaths || rawPaths.length === 0) {
        resolve(new Map());
        return;
      }
      const results = new Map();
      let remaining = 0;

      const finishOne = (raw, meta) => {
        results.set(raw, meta);
        remaining -= 1;
        if (remaining <= 0) resolve(results);
      };

      const toFetch = [];
      for (const raw of rawPaths) {
        const cached = getCachedMeta(raw);
        if (cached) {
          results.set(raw, cached);
        } else {
          toFetch.push(raw);
        }
      }

      if (toFetch.length === 0) {
        resolve(results);
        return;
      }

      remaining = toFetch.length;
      for (const raw of toFetch) {
        let list = pendingWaiters.get(raw);
        if (!list) {
          list = [];
          pendingWaiters.set(raw, list);
        }
        list.push((meta) => finishOne(raw, meta));
      }

      if (!batchTimer) {
        batchTimer = setTimeout(flushBatch, BATCH_WINDOW_MS);
      }
    });
  }

  // Inline local file link icon decorator (non-destructive: sets data-pi-file-kind only)
  function decorateLocalLinksNow() {
    if (unloaded) return;
    const anchors = document.querySelectorAll(".message-row.assistant a[href]");
    for (const a of anchors) {
      if (a.closest(`[${PLUGIN_ATTR}]`)) continue;
      const href = (a.getAttribute("href") || "").trim();
      if (!isLocalLinkHref(href)) {
        if (a.hasAttribute(LINK_KIND_ATTR)) a.removeAttribute(LINK_KIND_ATTR);
        continue;
      }
      const key = dedupeKey(href);
      const isDir = dirAbsPaths.has(key) || /[\\/]$/.test(stripLineNumber(href));
      const kind = classifyKind(href, isDir);
      if (a.getAttribute(LINK_KIND_ATTR) !== kind) {
        a.setAttribute(LINK_KIND_ATTR, kind);
      }
    }
  }

  function scheduleDecorateLinks() {
    if (unloaded || decorateTimer) return;
    decorateTimer = setTimeout(() => {
      decorateTimer = null;
      decorateLocalLinksNow();
    }, 80);
  }

  function startLinkObserver() {
    decorateLocalLinksNow();
    if (typeof MutationObserver === "undefined" || !document.body) return;
    linkObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList" && m.addedNodes.length > 0) {
          scheduleDecorateLinks();
          return;
        }
      }
    });
    linkObserver.observe(document.body, { childList: true, subtree: true });
  }

  function FloatingActionMenu({ anchorRect, anchorElRef, item, onClose, onAction }) {
    const strings = getStrings();
    const layerRef = useRef(null);
    const menuRef = useRef(null);
    const [layerEl, setLayerEl] = useState(null);
    const [pos, setPos] = useState({ left: anchorRect.right - 184, top: anchorRect.bottom + 6 });

    useEffect(() => {
      const layer = pi.ui.openLayer();
      layerRef.current = layer;
      setLayerEl(layer.element);
      return () => {
        try {
          layer.close();
        } catch {
          // ignore
        }
        layerRef.current = null;
      };
    }, []);

    useLayoutEffect(() => {
      if (!layerEl || !menuRef.current) return;
      const rect = menuRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = anchorRect.right - rect.width;
      if (left < 8) left = 8;
      if (left + rect.width > vw - 8) left = Math.max(8, vw - rect.width - 8);

      let top = anchorRect.bottom + 6;
      if (top + rect.height > vh - 8 && anchorRect.top - rect.height - 6 >= 8) {
        top = anchorRect.top - rect.height - 6;
      }
      setPos({ left: Math.round(left), top: Math.round(top) });
    }, [layerEl, anchorRect]);

    useEffect(() => {
      const handlePointerDown = (e) => {
        if (menuRef.current && menuRef.current.contains(e.target)) return;
        if (anchorElRef?.current && anchorElRef.current.contains(e.target)) return;
        onClose();
      };
      const handleKeyDown = (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      };
      const handleDismiss = () => onClose();

      // Defer attaching outside-click listener so opening click doesn't immediately close it
      const tid = setTimeout(() => {
        document.addEventListener("pointerdown", handlePointerDown, true);
        document.addEventListener("keydown", handleKeyDown, true);
        window.addEventListener("resize", handleDismiss);
        window.addEventListener("scroll", handleDismiss, true);
      }, 0);

      return () => {
        clearTimeout(tid);
        document.removeEventListener("pointerdown", handlePointerDown, true);
        document.removeEventListener("keydown", handleKeyDown, true);
        window.removeEventListener("resize", handleDismiss);
        window.removeEventListener("scroll", handleDismiss, true);
      };
    }, [onClose, anchorElRef]);

    if (!layerEl) return null;

    const menuNode = h(
      "div",
      {
        ref: menuRef,
        className: "pfac-menu",
        role: "menu",
        [PLUGIN_ATTR]: "menu",
        style: { left: `${pos.left}px`, top: `${pos.top}px` },
      },
      h(
        "button",
        {
          type: "button",
          role: "menuitem",
          className: "pfac-menu-item",
          onClick: () => {
            onClose();
            onAction("reveal", item);
          },
        },
        h("span", { className: "pfac-menu-item-icon" }, h(MenuIconSvg, { name: "folder" })),
        h("span", { className: "pfac-menu-item-label" }, strings.revealInFolder),
      ),
      h(
        "button",
        {
          type: "button",
          role: "menuitem",
          className: "pfac-menu-item",
          onClick: () => {
            onClose();
            onAction("copy", item);
          },
        },
        h("span", { className: "pfac-menu-item-icon" }, h(MenuIconSvg, { name: "copy" })),
        h("span", { className: "pfac-menu-item-label" }, strings.copyFullPath),
      ),
      h(
        "button",
        {
          type: "button",
          role: "menuitem",
          className: "pfac-menu-item",
          onClick: () => {
            onClose();
            onAction("openWith", item);
          },
        },
        h("span", { className: "pfac-menu-item-icon" }, h(MenuIconSvg, { name: "openWith" })),
        h(
          "span",
          { className: "pfac-menu-item-label" },
          item.isDirectory ? strings.openDirSystem : strings.openWithSystem,
        ),
      ),
      item.defaultApp
        ? h(
            "div",
            { className: "pfac-menu-footer", title: item.absolutePath },
            getLocale() === "zh" ? `默认应用：${item.defaultApp}` : `Default app: ${item.defaultApp}`,
          )
        : null,
    );

    return createPortal(menuNode, layerEl);
  }

  function ArtifactCard({ item }) {
    const strings = getStrings();
    const [menuRect, setMenuRect] = useState(null);
    const [copied, setCopied] = useState(false);
    const copiedTimerRef = useRef(null);
    const cardMainRef = useRef(null);
    const splitRef = useRef(null);

    const closeMenu = useCallback(() => {
      setMenuRect(null);
    }, []);

    useEffect(() => {
      return () => {
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      };
    }, []);

    const handleAction = useCallback(async (action, target, sourceEl = null) => {
      if (action === "sidebar") {
        await openInSidePanel(target, sourceEl || cardMainRef.current).catch(() => {});
        return;
      }
      if (action === "open") {
        await callPlugin("openDefault", { path: target.absolutePath }).catch(() => {});
        return;
      }
      if (action === "reveal") {
        await callPlugin("revealInFolder", { path: target.absolutePath }).catch(() => {});
        return;
      }
      if (action === "openWith") {
        await callPlugin("openWith", { path: target.absolutePath }).catch(() => {});
        return;
      }
      if (action === "copy") {
        let ok = false;
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(target.absolutePath);
            ok = true;
          }
        } catch {
          // fallback to plugin host clipboard
        }
        if (!ok) {
          await callPlugin("copyPath", { path: target.absolutePath }).catch(() => {});
        } else {
          // Still invoke copyPath toast/fallback lightly or just show local feedback
          callPlugin("copyPath", { path: target.absolutePath }).catch(() => {});
        }
        setCopied(true);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setCopied(false), 1600);
      }
    }, []);

    const toggleMenu = useCallback(
      (e) => {
        e.stopPropagation();
        if (menuRect) {
          setMenuRect(null);
          activeMenuCloser = null;
          return;
        }
        if (activeMenuCloser && activeMenuCloser !== closeMenu) {
          try {
            activeMenuCloser();
          } catch {
            // ignore
          }
        }
        const rect = (splitRef.current || e.currentTarget).getBoundingClientRect();
        activeMenuCloser = closeMenu;
        setMenuRect(rect);
      },
      [menuRect, closeMenu],
    );

    const cardTooltip = `${item.absolutePath}\n${strings.openInSidebarTooltip}`;
    const primaryTooltip = item.isDirectory
      ? strings.openFolderTooltip
      : item.defaultApp
        ? strings.openWithAppTooltip(item.defaultApp)
        : strings.openTooltip;

    return h(
      "div",
      {
        className: "pfac-card",
        [PLUGIN_ATTR]: "card",
        onClick: (e) => {
          if (e.target?.closest?.(".pfac-split, .pfac-card-main")) return;
          handleAction("sidebar", item, cardMainRef.current || e.currentTarget);
        },
      },
      h(
        "button",
        {
          ref: cardMainRef,
          type: "button",
          className: "pfac-card-main",
          title: cardTooltip,
          onClick: (e) => {
            e.stopPropagation();
            handleAction("sidebar", item, e.currentTarget);
          },
        },
        h(
          "span",
          { className: "pfac-icon-badge", "data-kind": item.kind, "aria-hidden": true },
          h(KindSvg, { kind: item.kind }),
        ),
        h(
          "span",
          { className: "pfac-meta" },
          h("span", { className: "pfac-filename" }, item.name),
          h("span", { className: "pfac-desc", title: item.description }, item.description),
        ),
      ),
      h(
        "div",
        { ref: splitRef, className: "pfac-split" },
        h(
          "button",
          {
            type: "button",
            className: "pfac-split-primary",
            "data-copied": copied ? "true" : undefined,
            title: primaryTooltip,
            onClick: (e) => {
              e.stopPropagation();
              handleAction("open", item);
            },
          },
          copied ? strings.copied : item.isDirectory ? strings.openFolder : strings.open,
        ),
        h(
          "button",
          {
            type: "button",
            className: "pfac-split-caret",
            "aria-label": strings.moreActions,
            "aria-haspopup": "menu",
            "aria-expanded": Boolean(menuRect),
            title: strings.moreActions,
            onClick: toggleMenu,
          },
          h(ChevronDownSvg),
        ),
      ),
      menuRect
        ? h(FloatingActionMenu, {
            anchorRect: menuRect,
            anchorElRef: splitRef,
            item,
            onClose: () => {
              if (activeMenuCloser === closeMenu) activeMenuCloser = null;
              closeMenu();
            },
            onAction: handleAction,
          })
        : null,
    );
  }

  function TurnArtifactsExtra(props) {
    const content = typeof props?.message?.content === "string" ? props.message.content : "";
    const messageId = props?.messageId || props?.message?.id || "";
    const anchorRef = useRef(null);
    const [cards, setCards] = useState([]);

    const mdCandidates = useMemo(() => extractCandidatesFromMarkdown(content), [content]);

    useEffect(() => {
      let alive = true;
      const rowEl = anchorRef.current?.closest?.(".message-row.assistant") || null;
      const domCandidates = extractCandidatesFromRowDom(rowEl);
      const merged = mergeCandidateLists([domCandidates, mdCandidates]);

      if (merged.length === 0) {
        setCards([]);
        return undefined;
      }

      const rawPaths = merged.map((c) => c.rawPath);
      inspectPathsBatched(rawPaths).then((metaMap) => {
        if (!alive) return;
        const verified = [];
        const seenAbs = new Set();

        for (const cand of merged) {
          const meta = metaMap.get(cand.rawPath);
          if (!meta || !meta.exists || !meta.absolutePath) continue;
          const absKey = dedupeKey(meta.absolutePath);
          if (seenAbs.has(absKey)) continue;
          seenAbs.add(absKey);

          const kind = classifyKind(meta.name || meta.absolutePath, meta.isDirectory);
          const built = {
            id: absKey,
            rawPath: cand.rawPath,
            absolutePath: meta.absolutePath,
            inWorkspace: Boolean(meta.inWorkspace),
            relativePath: meta.relativePath || null,
            name: meta.name || extractBaseName(meta.absolutePath),
            ext: meta.ext || "",
            isDirectory: Boolean(meta.isDirectory),
            size: meta.size || 0,
            parentName: meta.parentName || "",
            defaultApp: meta.defaultApp || "",
            status: cand.status || "",
            kind,
          };
          const statusLabel =
            cand.status === "added"
              ? getStrings().statusAdded
              : cand.status === "modified"
                ? getStrings().statusModified
                : "";
          built.description = cand.desc
            ? statusLabel && !cand.desc.includes(statusLabel)
              ? `${statusLabel} · ${cand.desc}`
              : cand.desc
            : buildFallbackDescription(built);
          verified.push(built);
        }

        setCards(verified);
      });

      return () => {
        alive = false;
      };
    }, [messageId, mdCandidates]);

    if (cards.length === 0) {
      // Lightweight invisible anchor so we can still locate `.message-row.assistant` for DOM `.turn-changes-row`
      return h("span", { ref: anchorRef, style: { display: "none" }, [PLUGIN_ATTR]: "anchor" });
    }

    return h(
      "div",
      {
        ref: anchorRef,
        className: "pfac-grid",
        [PLUGIN_ATTR]: "grid",
        role: "region",
        "aria-label": getLocale() === "zh" ? "本轮文件产物" : "Turn file artifacts",
      },
      cards.map((item) => h(ArtifactCard, { key: item.id, item })),
    );
  }

  disposers.push(pi.ui.injectStyle(STYLE_CSS));
  disposers.push(
    pi.slots.register({
      slot: "entryExtra",
      component: TurnArtifactsExtra,
    }),
  );

  startLinkObserver();

  disposeAll = () => {
    unloaded = true;
    if (batchTimer) {
      clearTimeout(batchTimer);
      batchTimer = null;
    }
    if (decorateTimer) {
      clearTimeout(decorateTimer);
      decorateTimer = null;
    }
    if (linkObserver) {
      try {
        linkObserver.disconnect();
      } catch {
        // ignore
      }
      linkObserver = null;
    }
    if (activeMenuCloser) {
      try {
        activeMenuCloser();
      } catch {
        // ignore
      }
      activeMenuCloser = null;
    }
    for (const a of document.querySelectorAll(`a[${LINK_KIND_ATTR}]`)) {
      a.removeAttribute(LINK_KIND_ATTR);
    }
    for (const d of disposers.splice(0)) {
      try {
        d();
      } catch {
        // ignore
      }
    }
    cachedHostStore = null;
    pendingWaiters.clear();
    pathMetaCache.clear();
    dirAbsPaths.clear();
  };
}

export function onUnload() {
  disposeAll?.();
  disposeAll = null;
}
