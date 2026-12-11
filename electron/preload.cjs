document.documentElement.classList.add("axon-desktop-auth-locked");
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("axonDesktop", Object.freeze({
  isDesktop: true,
  chooseIcon: () => ipcRenderer.invoke("axon:choose-icon"),
  resetIcon: () => ipcRenderer.invoke("axon:reset-icon"),
  getInfo: () => ipcRenderer.invoke("axon:app-info"),
  getIcon: () => ipcRenderer.invoke("axon:get-icon")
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

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountDesktopSettings, { once: true });
} else {
  mountDesktopSettings();
}
