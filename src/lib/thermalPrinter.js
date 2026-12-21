import { Linking, Platform } from "react-native";
import { storage } from "./storage";
import { printApi } from "../api/print.api";
import {
  buildEscPosReceipt,
  buildReceiptHtml,
  renderGrandTotalRasterBytes,
  renderKuralRasterBytes,
  renderTitleRasterBytes,
  uint8ToBase64,
} from "./receiptFormatter";

const STORAGE_KEY = "indhrani_printer_settings";

let activeSerialPort = null;

export function isElectronApp() {
  return Platform.OS === "web" && typeof window !== "undefined" && Boolean(window.electronPrinter?.isElectron);
}

export function isWebSerialSupported() {
  return Platform.OS === "web" && typeof navigator !== "undefined" && Boolean(navigator.serial);
}

export function getDefaultPrinterSettings() {
  let defaultMode = "serial";
  if (Platform.OS === "android") defaultMode = "android_rawbt";
  else if (isElectronApp()) defaultMode = "electron";

  return {
    autoPrint: true,
    autoCut: true,
    mode: defaultMode, // electron | serial | android_rawbt
    deviceName: "",
    serialPortName: "",
    baudRate: 9600,
    networkHost: "",
    networkPort: 9100,
  };
}

export async function loadPrinterSettings() {
  const defaults = getDefaultPrinterSettings();
  try {
    const raw = await storage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const merged = { ...defaults, ...JSON.parse(raw) };
    if (merged.mode === "network" || merged.mode === "browser") {
      merged.mode = defaults.mode;
    }
    return merged;
  } catch {
    return defaults;
  }
}

export async function savePrinterSettings(settings) {
  await storage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export async function listSystemPrinters() {
  if (!isElectronApp()) return [];
  try {
    return await window.electronPrinter.listPrinters();
  } catch {
    return [];
  }
}

export async function hasAuthorizedSerialPort() {
  if (!isWebSerialSupported()) return false;
  if (activeSerialPort) return true;
  try {
    const ports = await navigator.serial.getPorts();
    if (ports.length > 0) {
      activeSerialPort = ports[0];
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function scanElectronSerialPorts() {
  if (!isElectronApp() || !isWebSerialSupported()) return [];
  if (typeof window.electronPrinter?.beginSerialScan !== "function") return [];
  await window.electronPrinter.beginSerialScan();
  try {
    await navigator.serial.requestPort();
  } catch {
    // Expected: main process cancels requestPort after capturing the COM port list
  }
  return window.electronPrinter.finishSerialScan();
}

export async function connectSerialPort(baudRate = 9600, preferredPortName = "") {
  if (!isWebSerialSupported()) {
    throw new Error("Web Serial is only supported in Chrome, Edge, or the Indrani Mess Desktop App.");
  }
  if (isElectronApp() && preferredPortName && typeof window.electronPrinter?.setPreferredSerialPort === "function") {
    await window.electronPrinter.setPreferredSerialPort(preferredPortName);
  }
  if (activeSerialPort) {
    try {
      await activeSerialPort.close();
    } catch {
      // Ignore close error on already-closed port
    }
    activeSerialPort = null;
  }
  const port = await navigator.serial.requestPort();
  if (!port.readable && !port.writable) {
    await port.open({ baudRate: Number(baudRate) || 9600 });
  }
  activeSerialPort = port;
  return port;
}

async function resolveSerialPort(baudRate = 9600, preferredPortName = "") {
  if (activeSerialPort) return activeSerialPort;

  if (isElectronApp() && preferredPortName && typeof window.electronPrinter?.setPreferredSerialPort === "function") {
    await window.electronPrinter.setPreferredSerialPort(preferredPortName);
    const port = await navigator.serial.requestPort();
    if (!port.writable) {
      await port.open({ baudRate: Number(baudRate) || 9600 });
    }
    activeSerialPort = port;
    return port;
  }

  const ports = await navigator.serial.getPorts();
  if (ports.length > 0) {
    const port = ports[0];
    if (!port.writable) {
      await port.open({ baudRate: Number(baudRate) || 9600 });
    }
    activeSerialPort = port;
    return port;
  }

  throw new Error("No USB/Bluetooth serial port connected. Open Printer Setup and select your COM port.");
}

async function writeSerialEscPos(bytes, baudRate = 9600, preferredPortName = "") {
  if (!isWebSerialSupported()) {
    throw new Error("Web Serial is not supported in this browser. Use Chrome/Edge or Windows Printer mode.");
  }

  let port = await resolveSerialPort(baudRate, preferredPortName);
  try {
    if (!port.writable) {
      await port.open({ baudRate: Number(baudRate) || 9600 });
    }
    const writer = port.writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  } catch (err) {
    // Reconnect once if Bluetooth SPP / USB port was power-cycled or disconnected
    try {
      await port.close();
    } catch {
      // Ignore close failure
    }
    activeSerialPort = null;
    port = await resolveSerialPort(baudRate, preferredPortName);
    const writer = port.writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  }
}

function printViaBrowserIframe(html) {
  if (typeof document === "undefined") {
    throw new Error("Browser print is unavailable on this platform.");
  }
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      reject(new Error("Could not initialize browser print frame."));
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        resolve();
      }, 300);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        cleanup();
      } catch (err) {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        reject(err);
      }
    };

    iframe.onerror = () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      reject(new Error("Failed to load receipt for browser printing."));
    };
  });
}

function buildEscPosPayload(receipt, config) {
  const titleRaster = renderTitleRasterBytes(receipt.restaurantName);
  const grandTotalRaster = renderGrandTotalRasterBytes(receipt.finalAmount);
  const kuralRaster = renderKuralRasterBytes(receipt.kural);
  return buildEscPosReceipt(receipt, {
    autoCut: config.autoCut !== false,
    titleRaster,
    grandTotalRaster,
    kuralRaster,
  });
}

export async function printReceipt(receipt, settings) {
  const config = settings ?? (await loadPrinterSettings());

  switch (config.mode) {
    case "electron": {
      if (!isElectronApp()) {
        throw new Error("Silent Windows printing requires the Indrani Mess Desktop App.");
      }
      const html = buildReceiptHtml(receipt);
      return window.electronPrinter.printHtml(html, config.deviceName);
    }

    case "serial": {
      const escPosBytes = buildEscPosPayload(receipt, config);
      return writeSerialEscPos(escPosBytes, config.baudRate, config.serialPortName);
    }

    case "browser": {
      const html = buildReceiptHtml(receipt);
      return printViaBrowserIframe(html);
    }

    case "network": {
      const host = config.networkHost?.trim();
      const port = Number(config.networkPort) || 9100;
      if (!host) {
        throw new Error("Enter the printer IP address in Printer Setup.");
      }
      const base64 = uint8ToBase64(buildEscPosPayload(receipt, config));
      if (isElectronApp()) {
        return window.electronPrinter.printNetwork(host, port, base64);
      }
      return printApi.network({ host, port, dataBase64: base64 });
    }

    case "android_rawbt": {
      const base64 = uint8ToBase64(buildEscPosPayload(receipt, config));
      const url = `rawbt:base64,${base64}`;
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        throw new Error("RawBT app not found on this Android device. Install RawBT Print Service for Bluetooth/USB printing or use WiFi/LAN.");
      }
      return Linking.openURL(url);
    }

    default:
      throw new Error(`Unsupported printer mode: ${config.mode}`);
  }
}

export function buildSampleReceipt() {
  return {
    restaurantName: "INDRANI MESS\nSEAFOOD RESTAURANT",
    address: "7th cross, Bharathi Park Road, Saibaba Colony, Coimbatore",
    phone: "+91 9940250247",
    gstin: "",
    tableLabel: "1",
    orderNumber: "TEST-001",
    customerName: "Test Print",
    orderedAt: new Date().toISOString(),
    items: [
      { name: "Chicken 65", quantity: 1, baseUnitPrice: 150, baseSubtotal: 150 },
    ],
    subtotal: 150,
    gstPercentage: 0,
    cgst: 0,
    sgst: 0,
    discount: 0,
    finalAmount: 150.0,
    footerText: "Printer Test OK!",
  };
}
