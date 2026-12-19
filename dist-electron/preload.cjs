var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// electron/preload.ts
var preload_exports = {};
module.exports = __toCommonJS(preload_exports);
var import_electron = require("electron");
function subscribe(channel, cb) {
  const listener = (_event, payload) => cb(payload);
  import_electron.ipcRenderer.on(channel, listener);
  return () => {
    import_electron.ipcRenderer.removeListener(channel, listener);
  };
}
var api = {
  isDesktop: true,
  getRuntimeInfo: () => import_electron.ipcRenderer.invoke("raven:runtime:info"),
  minimizeWindow: () => import_electron.ipcRenderer.invoke("raven:window:minimize"),
  toggleMaximizeWindow: () => import_electron.ipcRenderer.invoke("raven:window:toggle-maximize"),
  closeWindow: () => import_electron.ipcRenderer.invoke("raven:window:close"),
  isWindowMaximized: () => import_electron.ipcRenderer.invoke("raven:window:is-maximized"),
  setTheme: (theme) => import_electron.ipcRenderer.invoke("raven:theme:set", theme),
  showWebTab: (payload) => import_electron.ipcRenderer.invoke("raven:tab:show-web", payload),
  hideWebTab: () => import_electron.ipcRenderer.invoke("raven:tab:hide-web"),
  setWebViewportBounds: (bounds) => import_electron.ipcRenderer.invoke("raven:tab:set-bounds", bounds),
  tabGoBack: (tabId) => import_electron.ipcRenderer.invoke("raven:tab:back", tabId),
  tabGoForward: (tabId) => import_electron.ipcRenderer.invoke("raven:tab:forward", tabId),
  tabReload: (tabId) => import_electron.ipcRenderer.invoke("raven:tab:reload", tabId),
  tabClose: (tabId) => import_electron.ipcRenderer.invoke("raven:tab:close", tabId),
  updatePrivacyConfig: (config) => import_electron.ipcRenderer.invoke("raven:privacy:config", config),
  clearBrowsingData: () => import_electron.ipcRenderer.invoke("raven:privacy:clear-data"),
  showDownloadInFolder: (downloadId) => import_electron.ipcRenderer.invoke("raven:download:show-in-folder", downloadId),
  search: (payload) => import_electron.ipcRenderer.invoke("raven:search:execute", payload),
  suggest: (query) => import_electron.ipcRenderer.invoke("raven:search:suggest", query),
  chatAi: (messages) => import_electron.ipcRenderer.invoke("raven:ai:chat", messages),
  translate: (payload) => import_electron.ipcRenderer.invoke("raven:ai:translate", payload),
  loadPersistedState: () => import_electron.ipcRenderer.invoke("raven:storage:load"),
  savePersistedState: (state) => import_electron.ipcRenderer.invoke("raven:storage:save", state),
  onWindowMaximized: (cb) => subscribe("raven:window:maximized", cb),
  onTrackerBlocked: (cb) => subscribe("raven:privacy:tracker-blocked", cb),
  onTabStateChanged: (cb) => subscribe("raven:tab:state", cb),
  onTabTitleUpdated: (cb) => subscribe("raven:tab:title", cb),
  onOpenNewTabRequested: (cb) => subscribe("raven:tab:open-new", cb),
  onDownloadUpdated: (cb) => subscribe("raven:download:updated", cb)
};
import_electron.contextBridge.exposeInMainWorld("ravenDesktop", api);
