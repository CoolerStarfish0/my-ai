const { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } = require("electron");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const execFileAsync = promisify(execFile);
const crypto = require("node:crypto");
const { autoUpdater } = require("electron-updater");
const fs = require("node:fs/promises");
const path = require("node:path");

const APP_URL = process.env.AXON_WEB_URL || "https://coolerstarfish0.github.io/my-ai/";
const AUTH_ORIGINS = new Set([
  "https://accounts.google.com",
  "https://www.google.com",
  "https://google.com",
  "https://ai-ef2a5.firebaseapp.com",
  "https://5158-ai-backendpriv.vercel.app"
]);

let mainWindow;
const customIconPath = () => path.join(app.getPath("userData"), "custom-app-icon.png");
const defaultIconPath = () => app.isPackaged
  ? path.join(process.resourcesPath, "assets", "axon-icon.png")
  : path.join(__dirname, "..", "assets", "axon-icon.png");

async function currentIconPath() {
  try {
    await fs.access(customIconPath());
    return customIconPath();
  } catch {
    return defaultIconPath();
  }
}

async function applyAppIcon(filePath) {
  const image = nativeImage.createFromPath(filePath);
  if (image.isEmpty()) throw new Error("That image could not be opened.");

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setIcon(image);
  }
  if (process.platform === "darwin" && app.dock) {
    app.dock.setIcon(image);
  }
}

ipcMain.handle("axon:choose-icon", async () => {
  const options = {
    title: "Choose an Axon app icon",
    properties: ["openFile"],
    filters: [{
      name: "Image files",
      extensions: ["png", "jpg", "jpeg", "webp", "ico"]
    }]
  };
  const result = mainWindow && !mainWindow.isDestroyed()
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || !result.filePaths.length) return { cancelled: true };

  const selectedImage = nativeImage.createFromPath(result.filePaths[0]);
  if (selectedImage.isEmpty()) {
    return { ok: false, error: "Axon couldn't read that image. Try a PNG, JPG, WebP, or ICO file." };
  }

  try {
    const png = selectedImage.resize({ width: 512, height: 512 }).toPNG();
    await fs.mkdir(app.getPath("userData"), { recursive: true });
    await fs.writeFile(customIconPath(), png);
    await applyAppIcon(customIconPath());
    const preview = nativeImage.createFromBuffer(png);
    return {
      ok: true,
      name: path.basename(result.filePaths[0]),
      dataUrl: preview.toDataURL()
    };
  } catch (error) {
    return { ok: false, error: error.message || "Unable to save that icon." };
  }
});

ipcMain.handle("axon:reset-icon", async () => {
  try {
    await fs.rm(customIconPath(), { force: true });
    const iconPath = defaultIconPath();
    await applyAppIcon(iconPath);
    return {
      ok: true,
      dataUrl: nativeImage.createFromPath(iconPath).toDataURL()
    };
  } catch (error) {
    return { ok: false, error: error.message || "Unable to reset the icon." };
  }
});

ipcMain.handle("axon:get-icon", async () => {
  const iconPath = await currentIconPath();
  const image = nativeImage.createFromPath(iconPath);
  return image.isEmpty() ? null : image.toDataURL();
});


// Terminal Access is intentionally limited to read-only diagnostics. No shell is invoked.
const TERMINAL_COMMANDS = Object.freeze({
  "where": { label: "Current folder", file: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", "Get-Location | Format-List"] },
  "list": { label: "List files", file: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", "Get-ChildItem -Force | Select-Object Mode,Length,Name | Format-Table -AutoSize"] },
  "whoami": { label: "Current user", file: "whoami.exe", args: [] },
  "hostname": { label: "Device name", file: "hostname.exe", args: [] },
  "node": { label: "Node.js version", file: "node.exe", args: ["--version"] },
  "npm": { label: "npm version", file: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", "npm --version"] },
  "python": { label: "Python version", file: "python.exe", args: ["--version"] },
  "git": { label: "Git version", file: "git.exe", args: ["--version"] },
  "git-status": { label: "Git status", file: "git.exe", args: ["status", "--short", "--branch"] },
  "git-log": { label: "Recent commits", file: "git.exe", args: ["log", "-5", "--oneline"] },
  "git-diff": { label: "Change summary", file: "git.exe", args: ["diff", "--stat"] }
});

function isAxonRenderer(event) {
  try {
    return new URL(event.senderFrame.url).origin === new URL(APP_URL).origin;
  } catch {
    return false;
  }
}

ipcMain.handle("axon:terminal-choose-folder", async (event) => {
  if (!isAxonRenderer(event)) return { ok: false, error: "Untrusted renderer." };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose a terminal working folder",
    properties: ["openDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return { cancelled: true };
  return { ok: true, path: result.filePaths[0] };
});

ipcMain.handle("axon:terminal-run", async (event, payload = {}) => {
  if (!isAxonRenderer(event)) return { ok: false, error: "Untrusted renderer." };
  const command = TERMINAL_COMMANDS[String(payload.commandId || "")];
  if (!command) return { ok: false, error: "That command is not available in Terminal Access." };
  let cwd = app.getPath("home");
  try {
    const requested = typeof payload.cwd === "string" && payload.cwd.length < 2048 ? payload.cwd : cwd;
    cwd = await fs.realpath(requested);
    if (!(await fs.stat(cwd)).isDirectory()) throw new Error("Choose a folder, not a file.");
  } catch (error) {
    return { ok: false, error: "Working folder is unavailable: " + error.message };
  }
  const approval = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    title: "Approve terminal command",
    message: "Allow Axon to run this read-only command?",
    detail: command.label + "\\nFolder: " + cwd + "\\n\\nThis command is limited to inspecting device or project information.",
    buttons: ["Run command", "Cancel"],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  if (approval.response !== 0) return { cancelled: true };
  try {
    const result = await execFileAsync(command.file, command.args, {
      cwd,
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 128 * 1024,
      shell: false
    });
    return { ok: true, command: command.label, cwd, output: String(result.stdout || "") + String(result.stderr || "") };
  } catch (error) {
    return {
      ok: false,
      command: command.label,
      cwd,
      output: String(error.stdout || "") + String(error.stderr || ""),
      error: error.killed ? "Command timed out after 15 seconds." : (error.message || "Command failed.")
    };
  }
});

ipcMain.handle("axon:app-info", () => ({
  name: app.getName(),
  version: app.getVersion(),
  platform: process.platform
}));

function openExternalSafely(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return shell.openExternal(url);
    }
  } catch {
    // Ignore malformed URLs.
  }
  return Promise.resolve();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 900,
    minHeight: 640,
    show: false,
    backgroundColor: "#030207",
    title: "Axon",
    icon: defaultIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  mainWindow.once("ready-to-show", async () => {
    try {
      await applyAppIcon(await currentIconPath());
    } catch (error) {
      console.warn("Axon icon could not be applied:", error.message);
    }
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    let origin = "";
    try {
      origin = new URL(url).origin;
    } catch {
      return { action: "deny" };
    }

    // Keep the app's Google and Axon backend OAuth popups inside Electron.
    if (AUTH_ORIGINS.has(origin)) return { action: "allow" };

    openExternalSafely(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    let nextOrigin = "";
    let appOrigin = "";
    try {
      nextOrigin = new URL(url).origin;
      appOrigin = new URL(APP_URL).origin;
    } catch {
      event.preventDefault();
      return;
    }
    if (nextOrigin !== appOrigin && !AUTH_ORIGINS.has(nextOrigin)) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    console.error("Axon renderer stopped:", details.reason);
  });

  mainWindow.loadURL(APP_URL).catch(error => {
    console.error("Could not load Axon:", error);
    mainWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(
      "<main style='font:16px system-ui;background:#090510;color:#eee;padding:48px'><h1>Axon couldn't connect</h1><p>Check your internet connection, then restart Axon.</p><button onclick='location.reload()'>Try again</button></main>"
    ));
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}


let frontendFingerprint = null;
let frontendUpdatePromptOpen = false;

async function getFrontendFingerprint() {
  const checkUrl = new URL(APP_URL);
  checkUrl.searchParams.set("axon-update-check", String(Date.now()));
  const response = await fetch(checkUrl, {
    cache: "no-store",
    headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Frontend update check returned HTTP ${response.status}`);
  return crypto.createHash("sha256").update(await response.text()).digest("hex");
}

async function checkFrontendForUpdates() {
  if (!app.isPackaged || !mainWindow || mainWindow.isDestroyed() || frontendUpdatePromptOpen) return;
  try {
    const latestFingerprint = await getFrontendFingerprint();
    if (!frontendFingerprint) {
      frontendFingerprint = latestFingerprint;
      return;
    }
    if (latestFingerprint === frontendFingerprint) return;

    frontendUpdatePromptOpen = true;
    const choice = await dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "Axon update available",
      message: "A new version of the Axon interface is ready.",
      detail: "Reload Axon to apply the update. You can choose later if you're in the middle of something.",
      buttons: ["Reload now", "Later"],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });
    if (choice.response === 0 && mainWindow && !mainWindow.isDestroyed()) {
      frontendFingerprint = latestFingerprint;
      mainWindow.webContents.reload();
    }
  } catch (error) {
    console.warn("Axon frontend update check failed:", error.message);
  } finally {
    frontendUpdatePromptOpen = false;
  }
}

function startUpdateChecks() {
  if (!app.isPackaged) return;
  getFrontendFingerprint().then(value => { frontendFingerprint = value; }).catch(error => {
    console.warn("Axon could not establish frontend version:", error.message);
  });
  setInterval(checkFrontendForUpdates, 5 * 60 * 1000);
  setInterval(() => {
    autoUpdater.checkForUpdatesAndNotify().catch(error => {
      console.warn("Axon native update check failed:", error.message);
    });
  }, 4 * 60 * 60 * 1000);
}

app.setAppUserModelId("com.axon.desktop");
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.on("error", error => console.warn("Axon update check failed:", error.message));

app.whenReady().then(async () => {
  createWindow();
  if (app.isPackaged) {
    autoUpdater.checkForUpdatesAndNotify().catch(error => {
      console.warn("Axon could not check for updates:", error.message);
    });
    startUpdateChecks();
  }
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
