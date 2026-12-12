document.documentElement.classList.add("axon-desktop-auth-locked");
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("axonDesktop", Object.freeze({
  isDesktop: true,
  chooseIcon: () => ipcRenderer.invoke("axon:choose-icon"),
  resetIcon: () => ipcRenderer.invoke("axon:reset-icon"),
  getInfo: () => ipcRenderer.invoke("axon:app-info"),
  getIcon: () => ipcRenderer.invoke("axon:get-icon"),
  terminalChooseFolder: () => ipcRenderer.invoke("axon:terminal-choose-folder"),
  terminalRun: (commandId, cwd) => ipcRenderer.invoke("axon:terminal-run", { commandId, cwd })
}));

function mountDesktopSettings() {
  if (!document.body) return;

  const style = document.createElement("style");
  style.id = "axon-desktop-settings-style";
  style.textContent = `
    #axon-desktop-settings-launcher { display: flex; align-items: center; gap: 10px; width: 100%; }
    #axon-desktop-settings-launcher .axon-settings-icon { width: 18px; text-align: center; font-size: 17px; }
    #axon-desktop-settings-dialog {
      width: min(420px, calc(100vw - 32px)); border: 1px solid rgba(190,130,255,.25);
      border-radius: 20px; padding: 24px; color: #f7f4ff; background: #100a19;
      box-shadow: 0 24px 90px rgba(0,0,0,.65); font: 14px system-ui;
    }
    #axon-desktop-settings-dialog::backdrop { background: rgba(0,0,0,.66); backdrop-filter: blur(5px); }
    #axon-desktop-settings-dialog h2 { margin: 0 0 7px; font-size: 20px; }
    #axon-desktop-settings-dialog p { color: #aaa0b8; line-height: 1.55; }
    #axon-desktop-settings-dialog .axon-icon-preview {
      width: 88px; height: 88px; object-fit: contain; display: block; margin: 18px auto;
      border-radius: 18px; background: #21152f; padding: 8px;
    }
    #axon-desktop-settings-dialog .axon-icon-actions { display: flex; gap: 9px; flex-wrap: wrap; }
    #axon-desktop-settings-dialog button {
      border: 1px solid rgba(190,130,255,.25); border-radius: 11px; padding: 10px 13px;
      color: #f7f4ff; background: #241337; font: 600 13px system-ui; cursor: pointer;
    }
    #axon-desktop-settings-dialog button.primary { background: #7136b9; border-color: #9455d6; }
    #axon-desktop-settings-dialog button:disabled { opacity: .55; cursor: wait; }
    #axon-desktop-settings-status { min-height: 20px; margin-bottom: 0; font-size: 12px; }
    #axon-desktop-settings-close { float: right; }
  `;
  document.head.appendChild(style);

  const launcher = document.getElementById("axon-desktop-settings-launcher") || document.createElement("button");
  launcher.id = "axon-desktop-settings-launcher";
  launcher.type = "button";
  launcher.classList.remove("hidden");
  launcher.hidden = false;
  launcher.innerHTML = '<span class="axon-settings-icon" aria-hidden="true">⚙</span><span>Settings</span>';
  launcher.title = "Axon settings";

  const dialog = document.createElement("dialog");
  dialog.id = "axon-desktop-settings-dialog";
  dialog.innerHTML = `
    <button id="axon-desktop-settings-close" type="button" aria-label="Close settings">✕</button>
    <h2>Axon desktop settings</h2>
    <p>Personalise the icon used by the Axon app window and taskbar.</p>
    <img class="axon-icon-preview" id="axon-desktop-icon-preview" alt="Current Axon app icon">
    <div class="axon-icon-actions">
      <button class="primary" id="axon-desktop-upload-icon" type="button">Upload icon</button>
      <button id="axon-desktop-reset-icon" type="button">Use default</button>
    </div>
    <p id="axon-desktop-settings-status" role="status">Choose an image to customise Axon.</p>
    <p style="font-size:11px">PNG, JPG, WebP and ICO supported. The installer shortcut icon changes when a new installer is built.</p>
    <details id="axon-desktop-account-info" style="margin-top:24px;padding-top:18px;border-top:1px solid rgba(190,130,255,.2)">
      <summary style="cursor:pointer;font-weight:700">Account &amp; Info</summary>
      <p id="axon-desktop-account-status" style="font-size:12px">Checking account…</p>
      <p style="font-size:11px">Your Google account unlocks Axon and syncs your account features.</p>
      <button id="axon-desktop-logout" type="button" style="width:100%;margin-top:8px">Log out</button>
    </details>
  `;

  const sidebarFooter = document.querySelector(".chat-sidebar-footer");
  if (!sidebarFooter) {
    console.error("Axon sidebar settings location was not found.");
    return;
  }
  if (!launcher.isConnected) sidebarFooter.appendChild(launcher);
  if (launcher.dataset.axonSettingsMounted === "true") return;
  launcher.dataset.axonSettingsMounted = "true";
  document.body.appendChild(dialog);

  const preview = dialog.querySelector("#axon-desktop-icon-preview");
  const status = dialog.querySelector("#axon-desktop-settings-status");
  const upload = dialog.querySelector("#axon-desktop-upload-icon");
  const reset = dialog.querySelector("#axon-desktop-reset-icon");
  const close = dialog.querySelector("#axon-desktop-settings-close");
  const accountStatus = dialog.querySelector("#axon-desktop-account-status");
  const logout = dialog.querySelector("#axon-desktop-logout");
  const refreshAccountInfo = () => {
    const name = document.getElementById("userName")?.textContent?.trim();
    if (accountStatus) accountStatus.textContent = name || "Not signed in";
  };
  refreshAccountInfo();
  const userNameNode = document.getElementById("userName");
  if (userNameNode && typeof MutationObserver !== "undefined") {
    new MutationObserver(refreshAccountInfo).observe(userNameNode, { childList: true, characterData: true, subtree: true });
  }
  logout.addEventListener("click", () => {
    if (!document.getElementById("userName")?.textContent?.trim()) {
      status.textContent = "No signed-in account was found.";
      return;
    }
    dialog.close();
    document.getElementById("logoutButton")?.click();
  });

  launcher.addEventListener("click", () => dialog.showModal());
  close.addEventListener("click", () => dialog.close());

  upload.addEventListener("click", async () => {
    upload.disabled = true;
    status.textContent = "Choose an image…";
    try {
      const result = await window.axonDesktop.chooseIcon();
      if (result.cancelled) {
        status.textContent = "No image selected.";
      } else if (result.ok) {
        preview.src = result.dataUrl;
        status.textContent = `Icon updated: ${result.name}`;
      } else {
        status.textContent = result.error || "Couldn't update the icon.";
      }
    } catch (error) {
      status.textContent = error.message || "Couldn't update the icon.";
    } finally {
      upload.disabled = false;
    }
  });

  reset.addEventListener("click", async () => {
    reset.disabled = true;
    try {
      const result = await window.axonDesktop.resetIcon();
      if (result.ok) {
        preview.src = result.dataUrl;
        status.textContent = "Default Axon icon restored.";
      } else {
        status.textContent = result.error || "Couldn't reset the icon.";
      }
    } catch (error) {
      status.textContent = error.message || "Couldn't reset the icon.";
    } finally {
      reset.disabled = false;
    }
  });

  window.axonDesktop.getInfo().then(info => {
    dialog.querySelector("h2").textContent = `Axon desktop settings · v${info.version}`;
  }).catch(() => {});
  window.axonDesktop.getIcon().then(icon => {
    if (icon) preview.src = icon;
  }).catch(() => {});
}


function mountTerminalAccess() {
  if (!document.body || !window.axonDesktop?.terminalRun) return;
  const pluginContent = document.querySelector("#sidebarPluginsDetails .sidebar-modes-content");
  if (!pluginContent || document.getElementById("axon-terminal-plugin")) return;

  const style = document.createElement("style");
  style.id = "axon-terminal-access-style";
  style.textContent = `
    #axon-terminal-plugin { margin: 12px 0 16px; padding: 12px; border: 1px solid rgba(190,130,255,.2); border-radius: 12px; background: rgba(120,70,170,.08); }
    #axon-terminal-plugin .axon-terminal-plugin-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
    #axon-terminal-plugin strong { display:block; color:#f4edff; font-size:13px; }
    #axon-terminal-plugin small { display:block; color:#a99bb8; margin-top:3px; font-size:11px; line-height:1.4; }
    #axon-terminal-plugin button, #axon-terminal-dialog button, #axon-terminal-dialog select { border:1px solid rgba(190,130,255,.28); border-radius:9px; padding:8px 11px; color:#f7f4ff; background:#241337; font:600 12px system-ui; cursor:pointer; }
    #axon-terminal-plugin button[aria-pressed="true"] { background:#286747; border-color:#3a9c69; }
    #axon-terminal-open { width:100%; margin-top:10px; }
    #axon-terminal-dialog { width:min(760px,calc(100vw - 30px)); max-width:760px; border:1px solid rgba(190,130,255,.3); border-radius:18px; padding:20px; color:#f7f4ff; background:#100a19; box-shadow:0 24px 90px #000a; font:14px system-ui; }
    #axon-terminal-dialog::backdrop { background:#000b; backdrop-filter:blur(5px); }
    #axon-terminal-dialog h2 { margin:0 0 5px; font-size:20px; }
    #axon-terminal-dialog p { color:#aaa0b8; font-size:12px; line-height:1.5; }
    #axon-terminal-dialog .axon-terminal-toolbar { display:flex; flex-wrap:wrap; gap:8px; margin:14px 0; }
    #axon-terminal-dialog select { flex:1; min-width:180px; }
    #axon-terminal-dialog pre { min-height:180px; max-height:42vh; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; padding:14px; border-radius:10px; background:#08060d; color:#d9f5df; font:12px/1.55 ui-monospace,Consolas,monospace; }
    #axon-terminal-dialog .axon-terminal-folder { overflow-wrap:anywhere; }
    #axon-terminal-dialog button:disabled { opacity:.5; cursor:wait; }
  `;
  document.head.appendChild(style);

  const card = document.createElement("section");
  card.id = "axon-terminal-plugin";
  card.innerHTML = '<div class="axon-terminal-plugin-row"><div><strong>⌨ Terminal Access</strong><small>Local desktop diagnostics</small></div><button id="axon-terminal-toggle" type="button" aria-pressed="false">Off</button></div><button id="axon-terminal-open" type="button" disabled>Open terminal</button><small id="axon-terminal-plugin-status" role="status">Disabled · Enable to use local terminal tools.</small>';
  const agentPanel = pluginContent.querySelector("#axonAgentPanel");
  pluginContent.insertBefore(card, agentPanel || pluginContent.firstChild);

  const dialog = document.createElement("dialog");
  dialog.id = "axon-terminal-dialog";
  dialog.innerHTML = '<button id="axon-terminal-close" type="button" style="float:right">Close</button><h2>Terminal Access</h2><p>Axon desktop can run a small set of read-only diagnostic commands on this device. Each command requires approval in a native dialog.</p><p class="axon-terminal-folder">Working folder: <strong id="axon-terminal-folder-label"></strong></p><div class="axon-terminal-toolbar"><button id="axon-terminal-choose-folder" type="button">Choose folder</button><select id="axon-terminal-command"><option value="where">Current folder</option><option value="list">List files</option><option value="whoami">Current user</option><option value="hostname">Device name</option><option value="node">Node.js version</option><option value="npm">npm version</option><option value="python">Python version</option><option value="git">Git version</option><option value="git-status">Git status</option><option value="git-log">Recent commits</option><option value="git-diff">Change summary</option></select><button id="axon-terminal-run" type="button">Run</button></div><pre id="axon-terminal-output" aria-live="polite">Terminal is ready. Choose a command and press Run.</pre>';
  document.body.appendChild(dialog);

  const toggle = card.querySelector("#axon-terminal-toggle");
  const open = card.querySelector("#axon-terminal-open");
  const status = card.querySelector("#axon-terminal-plugin-status");
  const folderLabel = dialog.querySelector("#axon-terminal-folder-label");
  const output = dialog.querySelector("#axon-terminal-output");
  const run = dialog.querySelector("#axon-terminal-run");
  let enabled = false;
  let cwd = null;
  const refreshFolder = () => { folderLabel.textContent = cwd || "Your user home folder (default)"; };
  refreshFolder();

  toggle.addEventListener("click", () => {
    enabled = !enabled;
    toggle.setAttribute("aria-pressed", String(enabled));
    toggle.textContent = enabled ? "On" : "Off";
    open.disabled = !enabled;
    status.textContent = enabled ? "Enabled · Commands still require individual approval." : "Disabled · Terminal tools are unavailable.";
    if (!enabled && dialog.open) dialog.close();
  });
  open.addEventListener("click", () => { if (enabled) dialog.showModal(); });
  dialog.querySelector("#axon-terminal-close").addEventListener("click", () => dialog.close());
  dialog.querySelector("#axon-terminal-choose-folder").addEventListener("click", async () => {
    const result = await window.axonDesktop.terminalChooseFolder();
    if (result?.ok) { cwd = result.path; refreshFolder(); output.textContent = "Working folder updated."; }
  });
  run.addEventListener("click", async () => {
    if (!enabled) return;
    run.disabled = true;
    output.textContent = "Waiting for approval…";
    try {
      const result = await window.axonDesktop.terminalRun(dialog.querySelector("#axon-terminal-command").value, cwd);
      output.textContent = result.cancelled ? "Command cancelled." : [result.output, result.error].filter(Boolean).join("\\n") || (result.ok ? "Command completed with no output." : "Command failed.");
    } catch (error) {
      output.textContent = error.message || "Terminal command failed.";
    } finally { run.disabled = false; }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { mountDesktopSettings(); mountTerminalAccess(); }, { once: true });
} else {
  mountDesktopSettings();
  mountTerminalAccess();
}
