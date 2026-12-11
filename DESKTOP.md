# Axon Desktop

Axon Desktop is a lightweight Electron shell around the existing Axon web app. The web app remains hosted on GitHub Pages, so website updates and connected services continue to work without bundling a second copy of the frontend.

## Run locally

Requirements: Node.js 22+ and npm.

```bash
npm install
npm start
```

By default the app opens:

`https://coolerstarfish0.github.io/my-ai/`

For local development, set `AXON_WEB_URL` to another HTTP(S) URL before starting Electron.

## Build the Windows installer

```bash
npm install
npm run dist:win
```

The NSIS installer is written to `dist/`. The desktop app checks GitHub Releases for updates when it starts.

A GitHub Actions workflow named **Build Axon Desktop** runs whenever desktop packaging files change on `main` and uploads a Windows installer artifact. To publish an update, push a tag such as `desktop-v1.0.1`; the **Release Axon Desktop** workflow creates a GitHub Release with the installer. Installed copies check for releases on launch and download updates automatically.

## Custom app icon

Open **⚙ App → Upload icon** inside the desktop app. Choose a PNG, JPG, WebP, or ICO image. Axon stores a converted copy in the current Windows user's app-data folder and updates the running app window/taskbar icon. **Use default** restores the built-in Axon icon.

The executable/installer icon and the icon embedded in an already-created desktop shortcut are build-time Windows resources. To change those permanently, replace `assets/axon-icon.svg` and rebuild the installer.

## Security notes

- The renderer has context isolation enabled, Node integration disabled, and sandboxing enabled.
- The preload exposes only the icon picker/reset and read-only app information.
- OAuth popups for the configured Firebase and Axon backend origins remain in the app. Other external links open in the default browser.
- The desktop shell does not bundle Ollama. Axon continues to use the local bridge/Ollama setup already supported by the web app.
