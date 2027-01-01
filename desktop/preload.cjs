"use strict";

// Only the local setup window receives this bridge. Remote workspace pages are
// loaded without a preload and have no access to Node.js or Electron APIs.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("thirteenPagesSetup", {
  getState: () => ipcRenderer.invoke("setup:get-state"),
  submit: (choice) => ipcRenderer.invoke("setup:submit", choice),
  cancel: () => ipcRenderer.invoke("setup:cancel"),
  openConfigFolder: () => ipcRenderer.invoke("setup:open-config"),
});
