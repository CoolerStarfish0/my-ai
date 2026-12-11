const { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } = require("electron");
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
  }
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
