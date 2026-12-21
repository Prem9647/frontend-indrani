const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronPrinter", {
  isElectron: true,
  listPrinters: () => ipcRenderer.invoke("printer:list"),
  printHtml: (html, deviceName) => ipcRenderer.invoke("printer:print-html", { html, deviceName }),
  printNetwork: (host, port, dataBase64) => ipcRenderer.invoke("printer:print-network", { host, port, dataBase64 }),
});

