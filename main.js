"use strict";

const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { fileURLToPath } = require("node:url");

const MAX_INSPECT_BATCH = 48;
const APP_CACHE_TTL_MS = 5 * 60 * 1000;
const defaultAppCache = new Map();

const FRIENDLY_EXE_NAMES = {
  "excel.exe": "Excel",
  "et.exe": "WPS 表格",
  "winword.exe": "Word",
  "wps.exe": "WPS 文字",
  "powerpnt.exe": "PowerPoint",
  "wpp.exe": "WPS 演示",
  "wpspdf.exe": "WPS PDF",
  "chrome.exe": "Chrome",
  "msedge.exe": "Edge",
  "firefox.exe": "Firefox",
  "brave.exe": "Brave",
  "code.exe": "VS Code",
  "cursor.exe": "Cursor",
  "notepad.exe": "记事本",
  "notepad++.exe": "Notepad++",
  "acrord32.exe": "Adobe Acrobat",
  "acrobat.exe": "Adobe Acrobat",
  "foxitpdfreader.exe": "Foxit PDF",
  "explorer.exe": "资源管理器",
  "photosapp.exe": "照片",
  "mspaint.exe": "画图",
  "winrar.exe": "WinRAR",
  "7zfm.exe": "7-Zip",
  "bandizip.exe": "Bandizip",
  "py.exe": "Python",
  "python.exe": "Python",
  "pythonw.exe": "Python",
  "pycharm64.exe": "PyCharm",
  "idea64.exe": "IntelliJ IDEA",
  "sublime_text.exe": "Sublime Text",
  "typora.exe": "Typora",
  "obsidian.exe": "Obsidian",
};

function stripLineSuffix(rawPath) {
  if (typeof rawPath !== "string") return "";
  let s = rawPath.trim();
  if (!s) return "";
  // Strip wrapping angle brackets <...> or quotes
  if ((s.startsWith("<") && s.endsWith(">")) || (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  // Remove optional #fragment or ?query (only if not part of an existing path)
  const hashIdx = s.indexOf("#");
  if (hashIdx > 0 && !fs.existsSync(s)) {
    s = s.slice(0, hashIdx);
  }
  // Strip trailing :line or :line:col while preserving Windows drive letter (e.g. C:\foo.ts:42:5)
  const lineMatch = s.match(/^(.*?):(\d+)(?::(\d+))?$/);
  if (lineMatch && lineMatch[1].length > 2) {
    // Only strip if the full string itself doesn't exist
    if (!fs.existsSync(s)) {
      s = lineMatch[1];
    }
  }
  return s.trim();
}

function normalizeCandidatePath(rawInput, workspaceRoot) {
  if (typeof rawInput !== "string") return null;
  let candidate = stripLineSuffix(rawInput);
  if (!candidate) return null;

  // Reject web/non-file schemes
  if (/^(?:https?|mailto|tel|javascript|data|blob|about|chrome|edge):/i.test(candidate)) {
    return null;
  }

  // Handle file:// URLs
  if (/^file:/i.test(candidate)) {
    try {
      candidate = fileURLToPath(candidate);
    } catch {
      candidate = candidate.replace(/^file:\/+/i, "");
      if (/^[A-Za-z]:/.test(candidate) === false && /^[A-Za-z]:/.test("/" + candidate) === false) {
        candidate = "/" + candidate;
      }
      try {
        candidate = decodeURIComponent(candidate);
      } catch {
        // keep as-is
      }
    }
  } else if (/%[0-9A-Fa-f]{2}/.test(candidate) && !fs.existsSync(candidate)) {
    try {
      const decoded = decodeURIComponent(candidate);
      if (decoded) candidate = decoded;
    } catch {
      // ignore malformed escape sequences
    }
  }

  // Strip Windows leading slash before drive letter, e.g. /C:/foo/bar
  if (/^\/[A-Za-z]:[\\/]/.test(candidate)) {
    candidate = candidate.slice(1);
  }

  // Reject control chars or null bytes
  if (/[\x00-\x1f]/.test(candidate)) return null;

  let resolved;
  if (path.isAbsolute(candidate) || /^[A-Za-z]:[\\/]/.test(candidate) || candidate.startsWith("\\\\")) {
    resolved = path.resolve(candidate);
  } else if (workspaceRoot && typeof workspaceRoot === "string") {
    resolved = path.resolve(workspaceRoot, candidate);
  } else {
    return null;
  }

  return resolved;
}

async function getWorkspaceRoot() {
  try {
    const ws = await pi.workspace?.get?.();
    if (typeof ws === "string" && ws.trim()) return path.resolve(ws.trim());
    if (ws && typeof ws.path === "string" && ws.path.trim()) return path.resolve(ws.path.trim());
  } catch {
    // ignore
  }
  return null;
}

function computeWorkspaceRelative(absPath, workspaceRoot) {
  if (!workspaceRoot) return null;
  try {
    const rel = path.relative(workspaceRoot, absPath);
    if (!rel || rel === "." || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
      return null;
    }
    return rel.split(path.sep).join("/");
  } catch {
    return null;
  }
}

function runExecFile(command, args, timeoutMs = 1500) {
  return new Promise((resolve) => {
    try {
      execFile(
        command,
        args,
        { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
        (err, stdout) => {
          if (err) {
            resolve("");
            return;
          }
          resolve(String(stdout || ""));
        },
      );
    } catch {
      resolve("");
    }
  });
}

function parseRegValue(output, valueName) {
  if (!output) return "";
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let val = "";
    if (valueName) {
      const m = trimmed.match(new RegExp(`^${valueName}\\s+REG_[A-Z_]+\\s+(.+)$`, "i"));
      if (m) val = m[1].trim();
    } else {
      const m = trimmed.match(/^\(Default\)\s+REG_[A-Z_]+\s+(.+)$/i) || trimmed.match(/^[^\s]+\s+REG_[A-Z_]+\s+(.+)$/i);
      if (m) val = m[1].trim();
    }
    if (val && !/^\(value not set\)$/i.test(val)) return val;
  }
  return "";
}

function extractFriendlyAppNameFromCommand(cmd, progId = "") {
  if (!cmd) return "";
  const exeMatch = cmd.match(/([^\\/"']+?\.exe)\b/i);
  if (!exeMatch) return "";
  const exeLower = exeMatch[1].toLowerCase();
  // WPS Office unifies launch via wps.exe /prometheus /et | /wps | /wpp | /pdf
  if (exeLower === "wps.exe" || exeLower === "ksolaunch.exe" || exeLower === "wpsoffice.exe") {
    if (/\s\/et\b/i.test(cmd) || /^et\./i.test(progId)) return "WPS 表格";
    if (/\s\/wpp\b/i.test(cmd) || /^wpp\./i.test(progId)) return "WPS 演示";
    if (/\s\/pdf\b/i.test(cmd) || /pdf/i.test(progId)) return "WPS PDF";
    return "WPS 文字";
  }
  if (FRIENDLY_EXE_NAMES[exeLower]) return FRIENDLY_EXE_NAMES[exeLower];
  // Clean up generic executable name
  const base = exeMatch[1].replace(/\.exe$/i, "");
  if (!base || /^(rundll32|cmd|powershell|pwsh|wscript|cscript|mshta)$/i.test(base)) return "";
  return base;
}

async function detectWindowsDefaultApp(ext, isDirectory) {
  if (isDirectory) return "资源管理器";
  if (process.platform !== "win32") return "";
  const cleanExt = String(ext || "").toLowerCase();
  if (!cleanExt || !cleanExt.startsWith(".")) return "";

  const cached = defaultAppCache.get(cleanExt);
  if (cached && Date.now() - cached.ts < APP_CACHE_TTL_MS) {
    return cached.name;
  }

  let appName = "";
  try {
    // 1. UserChoice ProgId
    const userChoiceOut = await runExecFile("reg.exe", [
      "query",
      `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${cleanExt}\\UserChoice`,
      "/v",
      "ProgId",
    ]);
    let progId = parseRegValue(userChoiceOut, "ProgId");

    // 2. Fallback HKCR\<ext>
    if (!progId) {
      const hkcrExtOut = await runExecFile("reg.exe", ["query", `HKCR\\${cleanExt}`, "/ve"]);
      progId = parseRegValue(hkcrExtOut, "");
    }

    if (progId) {
      // 3. Check FriendlyAppName / ApplicationName
      const appInfoOut = await runExecFile("reg.exe", [
        "query",
        `HKCR\\${progId}\\Application`,
        "/v",
        "ApplicationName",
      ]);
      const rawAppName = parseRegValue(appInfoOut, "ApplicationName");
      if (rawAppName && !rawAppName.startsWith("@")) {
        appName = rawAppName;
      }

      // 4. Fallback shell\open\command executable name
      if (!appName) {
        const cmdOut = await runExecFile("reg.exe", ["query", `HKCR\\${progId}\\shell\\open\\command`, "/ve"]);
        const cmdStr = parseRegValue(cmdOut, "");
        appName = extractFriendlyAppNameFromCommand(cmdStr, progId);
      }

      // 5. Fallback FriendlyTypeName or ProgId heuristic
      if (!appName) {
        if (/excel/i.test(progId)) appName = "Excel";
        else if (/et\.xls/i.test(progId)) appName = "WPS 表格";
        else if (/word/i.test(progId)) appName = "Word";
        else if (/wps\.doc/i.test(progId)) appName = "WPS 文字";
        else if (/powerpoint/i.test(progId)) appName = "PowerPoint";
        else if (/edge|msedge/i.test(progId)) appName = "Edge";
        else if (/chrome/i.test(progId)) appName = "Chrome";
        else if (/firefox/i.test(progId)) appName = "Firefox";
        else if (/vscode|code\./i.test(progId)) appName = "VS Code";
      }
    }
  } catch {
    appName = "";
  }

  defaultAppCache.set(cleanExt, { name: appName, ts: Date.now() });
  return appName;
}

function normalizeWinShellPath(absPath) {
  let p = path.win32.normalize(String(absPath || "")).replace(/^\\\\\?\\/, "").replace(/"/g, "");
  // Strip trailing backslash except drive root (e.g. C:\) or UNC share root
  if (p.length > 3 && p.endsWith("\\") && !/^\\\\[^\\]+\\[^\\]+\\$/.test(p)) {
    p = p.replace(/\\+$/, "");
  }
  return p;
}

function isWinDriveRoot(winPath) {
  return /^[A-Za-z]:\\?$/.test(winPath);
}

function spawnDetached(command, args, options = {}) {
  const { extraEnv = null, verbatim = false, windowsHide = true, detached = true } = options;
  return new Promise((resolve, reject) => {
    try {
      const child = spawn(command, args, {
        detached,
        stdio: "ignore",
        windowsHide,
        windowsVerbatimArguments: verbatim,
        env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
      });
      let settled = false;
      child.once("error", (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
      child.once("spawn", () => {
        if (!settled) {
          settled = true;
          child.unref();
          resolve();
        }
      });
    } catch (err) {
      reject(err);
    }
  });
}

const WIN_EXPLORER_HELPER_PS = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "Add-Type @\"",
  "using System;",
  "using System.Runtime.InteropServices;",
  "public static class PiArtifactWinShell {",
  "  [DllImport(\"shell32.dll\", CharSet = CharSet.Unicode)] public static extern IntPtr ILCreateFromPathW(string pszPath);",
  "  [DllImport(\"shell32.dll\")] public static extern void ILFree(IntPtr pidl);",
  "  [DllImport(\"shell32.dll\")] public static extern int SHOpenFolderAndSelectItems(IntPtr pidlFolder, uint cidl, IntPtr apidl, uint dwFlags);",
  "  [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();",
  "  [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);",
  "  [DllImport(\"kernel32.dll\")] public static extern uint GetCurrentThreadId();",
  "  [DllImport(\"user32.dll\")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);",
  "  [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr hWnd);",
  "  [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);",
  "  [DllImport(\"user32.dll\")] public static extern bool BringWindowToTop(IntPtr hWnd);",
  "  [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd);",
  "  [DllImport(\"user32.dll\")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);",
  "  [DllImport(\"user32.dll\")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);",
  "  public static int RevealItem(string fullPath) {",
  "    IntPtr pidl = ILCreateFromPathW(fullPath);",
  "    if (pidl == IntPtr.Zero) return -1;",
  "    try { return SHOpenFolderAndSelectItems(pidl, 0, IntPtr.Zero, 0); } finally { ILFree(pidl); }",
  "  }",
  "  public static void ForceForeground(IntPtr hwnd) {",
  "    if (hwnd == IntPtr.Zero) return;",
  "    if (IsIconic(hwnd)) ShowWindow(hwnd, 9); else ShowWindow(hwnd, 5);",
  "    IntPtr fg = GetForegroundWindow();",
  "    uint fgPid; uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;",
  "    uint curTid = GetCurrentThreadId();",
  "    uint tgtPid; uint tgtTid = GetWindowThreadProcessId(hwnd, out tgtPid);",
  "    bool a1 = false, a2 = false;",
  "    if (fgTid != 0 && fgTid != curTid) a1 = AttachThreadInput(curTid, fgTid, true);",
  "    if (tgtTid != 0 && tgtTid != curTid) a2 = AttachThreadInput(curTid, tgtTid, true);",
  "    try {",
  "      SetWindowPos(hwnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040);",
  "      SetWindowPos(hwnd, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040);",
  "      BringWindowToTop(hwnd);",
  "      SetForegroundWindow(hwnd);",
  "      SwitchToThisWindow(hwnd, true);",
  "    } finally {",
  "      if (a2) AttachThreadInput(curTid, tgtTid, false);",
  "      if (a1) AttachThreadInput(curTid, fgTid, false);",
  "    }",
  "  }",
  "}",
  "\"@",
  "$mode = $env:PI_ARTIFACT_MODE",
  "$targetItem = $env:PI_ARTIFACT_TARGET",
  "if ($mode -eq 'reveal' -and $targetItem) {",
  "  $hr = [PiArtifactWinShell]::RevealItem($targetItem)",
  "  if ($hr -ne 0) {",
  "    Start-Process -FilePath 'explorer.exe' -ArgumentList ('/select,\"' + $targetItem + '\"')",
  "  }",
  "}",
  "$targets = @($env:PI_ARTIFACT_DIR, $env:PI_ARTIFACT_DIR_REAL) | Where-Object { $_ } | ForEach-Object { [System.IO.Path]::GetFullPath($_).TrimEnd('\\').ToLowerInvariant() } | Select-Object -Unique",
  "if (-not $targets) { exit 0 }",
  "$shell = New-Object -ComObject Shell.Application",
  "$matched = $null",
  "for ($i = 0; $i -lt 25; $i++) {",
  "  foreach ($w in @($shell.Windows())) {",
  "    try {",
  "      $url = [string]$w.LocationURL",
  "      if ($url -and $url.StartsWith('file:', [System.StringComparison]::OrdinalIgnoreCase)) {",
  "        $p = ([Uri]$url).LocalPath.TrimEnd('\\').ToLowerInvariant()",
  "        if ($targets -contains $p) { $matched = $w }",
  "      }",
  "    } catch {}",
  "  }",
  "  if ($matched) { break }",
  "  Start-Sleep -Milliseconds 100",
  "}",
  "if ($matched) { [PiArtifactWinShell]::ForceForeground([IntPtr][Int64]$matched.HWND) }",
].join("\n");
const WIN_EXPLORER_HELPER_PS_B64 = Buffer.from(WIN_EXPLORER_HELPER_PS, "utf16le").toString("base64");

function runWinExplorerHelper(mode, dirPath, targetPath = "") {
  if (process.platform !== "win32" || !dirPath) return Promise.resolve();
  const normDir = normalizeWinShellPath(dirPath);
  let realDir = normDir;
  try {
    realDir = normalizeWinShellPath(fs.realpathSync(normDir));
  } catch {
    // keep normDir
  }
  // Note: On Windows, PowerShell 5.1 aborts immediately when spawned with detached:true + stdio:"ignore".
  // Using detached:false + windowsHide:true + child.unref() executes reliably with zero console flash.
  return spawnDetached(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-InputFormat", "None", "-WindowStyle", "Hidden", "-STA", "-EncodedCommand", WIN_EXPLORER_HELPER_PS_B64],
    {
      detached: false,
      extraEnv: {
        PI_ARTIFACT_MODE: mode,
        PI_ARTIFACT_DIR: normDir,
        PI_ARTIFACT_DIR_REAL: realDir,
        PI_ARTIFACT_TARGET: targetPath ? normalizeWinShellPath(targetPath) : "",
      },
      windowsHide: true,
    },
  );
}

async function openWithDefaultOsApp(absPath, isDirectory) {
  if (process.platform === "win32") {
    const winPath = normalizeWinShellPath(absPath);
    if (isDirectory) {
      await spawnDetached("explorer.exe", [`"${winPath}"`], {
        verbatim: true,
        windowsHide: false,
      });
      runWinExplorerHelper("focus", winPath).catch(() => {});
      return;
    }
    // Passing target path via environment variable avoids PowerShell/cmd escaping pitfalls
    // (spaces, quotes, &, ^, %, #, commas, CJK characters).
    await spawnDetached(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-InputFormat",
        "None",
        "-WindowStyle",
        "Hidden",
        "-Command",
        "Start-Process -LiteralPath $env:PI_ARTIFACT_TARGET -WindowStyle Normal",
      ],
      { detached: false, extraEnv: { PI_ARTIFACT_TARGET: winPath }, windowsHide: true },
    );
    return;
  }
  if (process.platform === "darwin") {
    await spawnDetached("open", [absPath]);
    return;
  }
  await spawnDetached("xdg-open", [absPath]);
}

async function revealInOsFileManager(absPath, isDirectory) {
  if (process.platform === "win32") {
    const winPath = normalizeWinShellPath(absPath);
    if (isWinDriveRoot(winPath)) {
      const rootPath = winPath.endsWith("\\") ? winPath : `${winPath}\\`;
      await spawnDetached("explorer.exe", [`"${rootPath}"`], {
        verbatim: true,
        windowsHide: false,
      });
      runWinExplorerHelper("focus", rootPath).catch(() => {});
      return;
    }
    // Win32 SHOpenFolderAndSelectItems (Unicode PIDL API) handles spaces, commas, parentheses, and CJK
    // cleanly for both files and folders, followed by foreground activation so Explorer pops in front.
    await runWinExplorerHelper("reveal", path.win32.dirname(winPath), winPath);
    return;
  }
  if (process.platform === "darwin") {
    await spawnDetached("open", ["-R", absPath]);
    return;
  }
  const targetDir = isDirectory ? absPath : path.dirname(absPath);
  await spawnDetached("xdg-open", [targetDir]);
}

async function openWithSystemDialog(absPath, isDirectory) {
  if (isDirectory) {
    await openWithDefaultOsApp(absPath, true);
    return;
  }
  if (process.platform === "win32") {
    const winPath = normalizeWinShellPath(absPath);
    // OpenAs_RunDLL receives the entire raw tail after "shell32.dll,OpenAs_RunDLL " without outer quotes.
    await spawnDetached("rundll32.exe", ["shell32.dll,OpenAs_RunDLL", winPath], {
      verbatim: true,
      windowsHide: false,
    });
    return;
  }
  await openWithDefaultOsApp(absPath, false);
}

async function safeToast(message, level = "info") {
  try {
    await pi.ui?.showToast?.(String(message), level);
  } catch {
    // ignore if toast unavailable
  }
}

async function inspectOnePath(rawPath, workspaceRoot) {
  const absPath = normalizeCandidatePath(rawPath, workspaceRoot);
  if (!absPath) {
    return { raw: rawPath, exists: false };
  }

  let st;
  try {
    st = await fsp.stat(absPath);
  } catch {
    return { raw: rawPath, exists: false, absolutePath: absPath };
  }

  const isDirectory = st.isDirectory();
  const isFile = st.isFile();
  if (!isDirectory && !isFile) {
    return { raw: rawPath, exists: false, absolutePath: absPath };
  }

  const name = path.basename(absPath) || absPath;
  const ext = isDirectory ? "" : path.extname(name).toLowerCase();
  const parentDir = path.dirname(absPath);
  const parentName = path.basename(parentDir) || parentDir;
  const relativePath = computeWorkspaceRelative(absPath, workspaceRoot);
  const defaultApp = await detectWindowsDefaultApp(ext, isDirectory);

  return {
    raw: rawPath,
    exists: true,
    absolutePath: absPath,
    name,
    ext,
    isDirectory,
    size: isFile ? st.size : 0,
    mtimeMs: st.mtimeMs || 0,
    parentDir,
    parentName,
    inWorkspace: Boolean(relativePath),
    relativePath,
    defaultApp,
  };
}

async function handleInspectPaths(args) {
  const rawList = Array.isArray(args?.paths) ? args.paths : [];
  const uniqueRaw = [];
  const seen = new Set();
  for (const item of rawList) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    uniqueRaw.push(trimmed);
    if (uniqueRaw.length >= MAX_INSPECT_BATCH) break;
  }

  const workspaceRoot = await getWorkspaceRoot();
  const results = await Promise.all(uniqueRaw.map((raw) => inspectOnePath(raw, workspaceRoot)));
  return {
    ok: true,
    workspaceRoot,
    items: results,
  };
}

async function resolveExistingTarget(rawPath) {
  const workspaceRoot = await getWorkspaceRoot();
  const absPath = normalizeCandidatePath(rawPath, workspaceRoot);
  if (!absPath) {
    return { ok: false, error: "无效的文件路径" };
  }
  let st;
  try {
    st = await fsp.stat(absPath);
  } catch {
    return { ok: false, error: `路径不存在：${absPath}` };
  }
  return {
    ok: true,
    absPath,
    isDirectory: st.isDirectory(),
    isFile: st.isFile(),
    relativePath: computeWorkspaceRelative(absPath, workspaceRoot),
  };
}

async function handleOpenDefault(args) {
  const target = await resolveExistingTarget(args?.path);
  if (!target.ok) {
    await safeToast(target.error, "error");
    return target;
  }

  // Prefer host API for workspace files when available; fall back to OS launcher for directories or external files.
  if (target.isFile && target.relativePath && pi.fs?.openDefault) {
    try {
      await pi.fs.openDefault(target.relativePath);
      return { ok: true, method: "host.fs.openDefault", path: target.absPath };
    } catch {
      // Fall through to OS shell launcher
    }
  }

  try {
    await openWithDefaultOsApp(target.absPath, target.isDirectory);
    return { ok: true, method: "os.default", path: target.absPath };
  } catch (err) {
    const msg = `无法打开文件：${err?.message || err}`;
    await safeToast(msg, "error");
    return { ok: false, error: msg };
  }
}

async function handleRevealInFolder(args) {
  const target = await resolveExistingTarget(args?.path);
  if (!target.ok) {
    await safeToast(target.error, "error");
    return target;
  }

  // On Windows, Electron's shell.showItemInFolder (pi.fs.reveal) frequently opens behind PI-Desktop
  // without foreground activation and rejects directories/external paths; use direct explorer.exe +
  // foreground activation for consistent, reliable behavior across all local paths.
  if (process.platform !== "win32" && target.isFile && target.relativePath && pi.fs?.reveal) {
    try {
      await pi.fs.reveal(target.relativePath);
      return { ok: true, method: "host.fs.reveal", path: target.absPath };
    } catch {
      // Fall through to OS file manager
    }
  }

  try {
    await revealInOsFileManager(target.absPath, target.isDirectory);
    return { ok: true, method: "os.reveal", path: target.absPath };
  } catch (err) {
    const msg = `无法定位所在文件夹：${err?.message || err}`;
    await safeToast(msg, "error");
    return { ok: false, error: msg };
  }
}

async function handleOpenWith(args) {
  const target = await resolveExistingTarget(args?.path);
  if (!target.ok) {
    await safeToast(target.error, "error");
    return target;
  }

  try {
    await openWithSystemDialog(target.absPath, target.isDirectory);
    return { ok: true, method: "os.openWith", path: target.absPath };
  } catch (err) {
    const msg = `无法唤起系统打开方式：${err?.message || err}`;
    await safeToast(msg, "error");
    return { ok: false, error: msg };
  }
}

async function handleCopyPath(args) {
  const rawPath = typeof args?.path === "string" ? args.path.trim() : "";
  if (!rawPath) return { ok: false, error: "路径为空" };
  try {
    if (pi.clipboard?.writeText) {
      await pi.clipboard.writeText(rawPath);
    }
    await safeToast("已复制完整路径", "success");
    return { ok: true, path: rawPath };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

async function onRendererCall(method, args) {
  switch (method) {
    case "inspectPaths":
      return handleInspectPaths(args);
    case "openDefault":
      return handleOpenDefault(args);
    case "revealInFolder":
      return handleRevealInFolder(args);
    case "openWith":
      return handleOpenWith(args);
    case "copyPath":
      return handleCopyPath(args);
    default:
      return { ok: false, error: `Unknown method: ${method}` };
  }
}

async function onLoad() {
  // Renderer extension activates via manifest.renderer; no startup side effects required.
}

async function onUnload() {
  defaultAppCache.clear();
}

module.exports = {
  onLoad,
  onUnload,
  onRendererCall,
};
