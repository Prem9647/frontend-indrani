// 80mm thermal receipt builders (KP307-UEWB — 48-character Font A ESC/POS
// layout + 80mm HTML receipt layout).
import { LOGO_PNG_DATA_URI, LOGO_RASTER_BASE64 } from "./receiptLogo.js";

const LINE_WIDTH = 48;
const RASTER_WIDTH = 576; // 80mm printable width at 203 DPI (divisible by 8 => 72 bytes)

const ESC = 0x1b;
const GS = 0x1d;

const CMD = {
  INIT: [ESC, 0x40],
  ALIGN_LEFT: [ESC, 0x61, 0x00],
  ALIGN_CENTER: [ESC, 0x61, 0x01],
  BOLD_ON: [ESC, 0x45, 0x01],
  BOLD_OFF: [ESC, 0x45, 0x00],
  SIZE_NORMAL: [GS, 0x21, 0x00],
  SIZE_DOUBLE_H: [GS, 0x21, 0x01],
  SIZE_DOUBLE_WH: [GS, 0x21, 0x11],
  FEED_GAP: [ESC, 0x4a, 0x10],
  CUT_PARTIAL: [GS, 0x56, 0x42, 0x00],
};

function sanitizeAscii(str) {
  return String(str ?? "")
    .replace(/₹/g, "Rs.")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function padRight(str, width) {
  const s = String(str ?? "");
  return s.length >= width ? s.slice(0, width) : s + " ".repeat(width - s.length);
}

function padLeft(str, width) {
  const s = String(str ?? "");
  return s.length >= width ? s.slice(0, width) : " ".repeat(width - s.length) + s;
}

function twoCol(left, right, width = LINE_WIDTH) {
  const l = sanitizeAscii(left);
  const r = sanitizeAscii(right);
  const gap = Math.max(1, width - l.length - r.length);
  if (l.length + r.length + 1 > width) {
    return `${l.slice(0, Math.max(0, width - r.length - 1))} ${r}`;
  }
  return `${l}${" ".repeat(gap)}${r}`;
}

function wrapText(text, width = LINE_WIDTH) {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word.slice(0, width);
    } else if (current.length + 1 + word.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, width);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatMoneyAscii(value) {
  return `Rs.${(Number(value) || 0).toFixed(2)}`;
}

function formatMoneyHtml(value) {
  return `₹${(Number(value) || 0).toFixed(2)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function encodeTextBytes(text) {
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    out.push(code >= 0 && code <= 127 ? code : 0x20);
  }
  return out;
}

function wrapCanvasLines(ctx, text, maxWidth) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fitFontSizeForLine(ctx, text, maxWidth, startSize, minSize, fontTemplate) {
  for (let size = startSize; size >= minSize; size -= 1) {
    const font = fontTemplate(size);
    ctx.font = font;
    if (ctx.measureText(text).width <= maxWidth) {
      return { font, size };
    }
  }
  return { font: fontTemplate(minSize), size: minSize };
}

function canvasToRasterBytes(canvas, ctx, lumThreshold = 170) {
  const width = canvas.width;
  const height = canvas.height;
  const imageData = ctx.getImageData(0, 0, width, height).data;
  const widthBytes = width / 8;
  const out = new Uint8Array(8 + widthBytes * height);
  out[0] = GS;
  out[1] = 0x76;
  out[2] = 0x30;
  out[3] = 0x00;
  out[4] = widthBytes & 0xff;
  out[5] = (widthBytes >> 8) & 0xff;
  out[6] = height & 0xff;
  out[7] = (height >> 8) & 0xff;

  let offset = 8;
  for (let py = 0; py < height; py += 1) {
    for (let bx = 0; bx < widthBytes; bx += 1) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit += 1) {
        const px = bx * 8 + bit;
        const idx = (py * width + px) * 4;
        const lum = 0.299 * imageData[idx] + 0.587 * imageData[idx + 1] + 0.114 * imageData[idx + 2];
        if (imageData[idx + 3] > 128 && lum < lumThreshold) {
          byte |= 0x80 >> bit;
        }
      }
      out[offset++] = byte;
    }
  }
  return out;
}

export function renderTitleRasterBytes(restaurantName) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const lines = String(restaurantName || "INDRANI MESS\nSEAFOOD RESTAURANT")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return null;

    const maxTextWidth = RASTER_WIDTH - 24;
    const sized = lines.map((line, index) => {
      const startSize = index === 0 ? 28 : 19;
      const minSize = index === 0 ? 18 : 13;
      const { font, size } = fitFontSizeForLine(
        ctx,
        line,
        maxTextWidth,
        startSize,
        minSize,
        (s) => `800 ${s}px "Segoe UI", Arial, sans-serif`
      );
      return { text: line, font, lineHeight: Math.round(size * 1.25) };
    });

    const totalHeight = 4 + sized.reduce((sum, e) => sum + e.lineHeight, 0) + 4;
    canvas.width = RASTER_WIDTH;
    canvas.height = totalHeight;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, RASTER_WIDTH, totalHeight);
    ctx.fillStyle = "#000000";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    let y = 4;
    for (const entry of sized) {
      ctx.font = entry.font;
      ctx.fillText(entry.text, RASTER_WIDTH / 2, y);
      y += entry.lineHeight;
    }
    return canvasToRasterBytes(canvas, ctx, 185);
  } catch {
    return null;
  }
}

export function renderGrandTotalRasterBytes(finalAmount) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const totalHeight = 40;
    canvas.width = RASTER_WIDTH;
    canvas.height = totalHeight;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, RASTER_WIDTH, totalHeight);
    ctx.fillStyle = "#000000";
    ctx.font = '800 28px "Segoe UI", Arial, sans-serif';
    ctx.textBaseline = "middle";

    ctx.textAlign = "left";
    ctx.fillText("GRAND TOTAL", 0, totalHeight / 2);

    ctx.textAlign = "right";
    ctx.fillText(formatMoneyAscii(finalAmount), RASTER_WIDTH, totalHeight / 2);

    return canvasToRasterBytes(canvas, ctx, 185);
  } catch {
    return null;
  }
}

export function renderKuralRasterBytes(kural) {
  if (!kural || typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const maxTextWidth = RASTER_WIDTH - 16;
    const entries = [];

    entries.push({
      text: `திருக்குறள் (${kural.Number ?? ""})`,
      font: 'bold 17px "Nirmala UI", "Latha", sans-serif',
      lineHeight: 24,
      align: "center",
    });

    // Keep Line 1 (4 words) and Line 2 (3 words) strictly on one line each by shrinking font if needed.
    for (const rawLine of [kural.Line1, kural.Line2]) {
      const cleanLine = String(rawLine ?? "").replace(/\s+/g, " ").trim();
      if (!cleanLine) continue;
      const { font, size } = fitFontSizeForLine(
        ctx,
        cleanLine,
        maxTextWidth,
        18,
        11,
        (s) => `bold ${s}px "Nirmala UI", "Latha", sans-serif`
      );
      entries.push({ text: cleanLine, font, lineHeight: Math.round(size * 1.45), align: "left" });
    }

    const meaning = kural.sp || kural.mv;
    if (meaning) {
      const font = 'bold italic 15px "Nirmala UI", "Latha", sans-serif';
      ctx.font = font;
      for (const line of wrapCanvasLines(ctx, `"${meaning}"`, maxTextWidth)) {
        entries.push({ text: line, font, lineHeight: 21, align: "left" });
      }
    }

    entries.push({
      text: "நன்றி! மீண்டும் வருக!",
      font: 'bold 19px "Nirmala UI", "Latha", sans-serif',
      lineHeight: 22,
      padTop: 4,
      align: "center",
    });

    const totalHeight = 6 + entries.reduce((sum, e) => sum + e.lineHeight + (e.padTop || 0), 0);
    canvas.width = RASTER_WIDTH;
    canvas.height = totalHeight;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, RASTER_WIDTH, totalHeight);
    ctx.fillStyle = "#000000";
    ctx.textBaseline = "top";

    let y = 6;
    for (const entry of entries) {
      y += entry.padTop || 0;
      ctx.font = entry.font;
      if (entry.align === "left") {
        ctx.textAlign = "left";
        ctx.fillText(entry.text, 8, y);
      } else {
        ctx.textAlign = "center";
        ctx.fillText(entry.text, RASTER_WIDTH / 2, y);
      }
      y += entry.lineHeight;
    }

    return canvasToRasterBytes(canvas, ctx, 185);
  } catch {
    return null;
  }
}

export function buildEscPosReceipt(
  receipt,
  { autoCut = true, titleRaster = null, grandTotalRaster = null, kuralRaster = null } = {}
) {
  const {
    restaurantName,
    address,
    phone,
    gstin,
    tableLabel,
    orderNumber,
    customerName,
    orderedAt,
    dateText,
    timeText,
    items = [],
    subtotal = 0,
    parcelCharge = 0,
    gstPercentage = 0,
    cgst = 0,
    sgst = 0,
    discount = 0,
    finalAmount = 0,
    kural,
    footerText,
  } = receipt;

  const bytes = [];
  const pushBytes = (...arr) => bytes.push(...arr);
  const pushLine = (line = "") => pushBytes(...encodeTextBytes(`${line}\n`));

  const dt = orderedAt ? new Date(orderedAt) : new Date();
  const dateStr = dateText || dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const timeStr = timeText || dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  pushBytes(...CMD.INIT);

  // Header
  pushBytes(...CMD.ALIGN_CENTER);
  if (LOGO_RASTER_BASE64) {
    pushBytes(...scaleRasterWidth(base64ToUint8(LOGO_RASTER_BASE64), 104));
    pushBytes(...CMD.FEED_GAP);
  }
  if (titleRaster && titleRaster.length > 0) {
    pushBytes(...titleRaster);
  } else {
    pushBytes(...CMD.BOLD_ON, ...CMD.SIZE_NORMAL);
    const titleLines = String(restaurantName || "INDRANI MESS\nSEAFOOD RESTAURANT").split(/\r?\n/);
    for (const rawLine of titleLines) {
      for (const line of wrapText(rawLine, LINE_WIDTH)) {
        pushLine(line);
      }
    }
    pushBytes(...CMD.BOLD_OFF);
  }

  for (const line of wrapText(address || "7th cross, Bharathi Park Road, Saibaba Colony, Coimbatore")) {
    pushLine(line);
  }
  if (phone) {
    const phoneLine = phone.toLowerCase().startsWith("cell") ? phone : `Cell NO: ${phone}`;
    pushLine(sanitizeAscii(phoneLine));
  } else {
    pushLine("Cell NO: +91 9940250247");
  }
  if (gstin) {
    const gstLine = gstin.toUpperCase().startsWith("GST") ? gstin : `GST IN: ${gstin}`;
    pushLine(sanitizeAscii(gstLine));
  }

  pushBytes(...CMD.ALIGN_LEFT);
  pushLine("-".repeat(LINE_WIDTH));
  pushLine(twoCol(`Table: ${tableLabel || "-"}`, `Order: #${orderNumber || "-"}`));
  pushLine(twoCol(`Date: ${dateStr}`, `Time: ${timeStr}`));
  if (customerName) {
    pushLine(`Customer: ${sanitizeAscii(customerName)}`);
  }
  pushLine("-".repeat(LINE_WIDTH));

  // Column header: 24 + 5 + 9 + 10 = 48
  pushBytes(...CMD.BOLD_ON);
  pushLine(`${padRight("ITEM", 24)}${padLeft("QTY", 5)}${padLeft("PRICE", 9)}${padLeft("AMOUNT", 10)}`);
  pushBytes(...CMD.BOLD_OFF);
  pushLine("-".repeat(LINE_WIDTH));

  for (const item of items) {
    const nameLines = wrapText(item.name || "Item", 23);
    const first = nameLines[0] || "Item";
    const qty = padLeft(String(item.quantity ?? 0), 5);
    const rate = padLeft((Number(item.baseUnitPrice) || 0).toFixed(2), 9);
    const amt = padLeft((Number(item.baseSubtotal) || 0).toFixed(2), 10);
    pushLine(`${padRight(first, 24)}${qty}${rate}${amt}`);
    for (let i = 1; i < nameLines.length; i += 1) {
      pushLine(nameLines[i]);
    }
  }

  const hasGst = Number(gstPercentage) > 0 || Number(cgst) > 0 || Number(sgst) > 0;
  const halfGstPct = Number(gstPercentage) > 0 ? Number((Number(gstPercentage) / 2).toFixed(2)) : 2.5;
  const hasDiscount = Number(discount) > 0;
  const hasParcel = Number(parcelCharge) > 0;

  if (hasGst || hasDiscount || hasParcel) {
    pushLine("-".repeat(LINE_WIDTH));
  }
  if (hasParcel) {
    pushLine(twoCol("Parcel Charge", formatMoneyAscii(parcelCharge)));
  }
  if (hasGst) {
    pushLine(twoCol("Subtotal", formatMoneyAscii(subtotal)));
    pushLine(twoCol(`CGST (${halfGstPct}%)`, formatMoneyAscii(cgst)));
    pushLine(twoCol(`SGST (${halfGstPct}%)`, formatMoneyAscii(sgst)));
  }
  if (hasDiscount) {
    pushLine(twoCol("Discount", `-${formatMoneyAscii(discount)}`));
  }

  pushLine("=".repeat(LINE_WIDTH));
  if (grandTotalRaster && grandTotalRaster.length > 0) {
    pushBytes(...grandTotalRaster);
  } else {
    pushBytes(...CMD.BOLD_ON, ...CMD.SIZE_NORMAL);
    pushLine(twoCol("GRAND TOTAL", formatMoneyAscii(finalAmount)));
    pushBytes(...CMD.BOLD_OFF);
  }
  pushLine("=".repeat(LINE_WIDTH));

  if (kuralRaster && kuralRaster.length > 0) {
    pushBytes(...CMD.ALIGN_CENTER, ...kuralRaster);
  } else if (kural) {
    pushBytes(...CMD.ALIGN_CENTER);
    pushLine(`Thirukkural (${kural.Number ?? ""})`);
    pushBytes(...CMD.ALIGN_LEFT);
    for (const line of wrapText(kural.transliteration1)) {
      pushLine(line);
    }
    for (const line of wrapText(kural.transliteration2)) {
      pushLine(line);
    }
    if (kural.Translation) {
      for (const line of wrapText(kural.Translation)) {
        pushLine(line);
      }
    }
    pushLine("-".repeat(LINE_WIDTH));
    pushBytes(...CMD.ALIGN_CENTER);
    pushLine(sanitizeAscii(footerText || "Thank You! Visit Again!"));
  } else {
    pushBytes(...CMD.ALIGN_CENTER);
    pushLine(sanitizeAscii(footerText || "Thank You! Visit Again!"));
  }
  if (autoCut) {
    pushBytes(...CMD.CUT_PARTIAL);
  }

  return new Uint8Array(bytes);
}

function scaleRasterWidth(raster, targetWidth = 160) {
  if (!raster || raster.length < 8) return raster;
  const srcWidthBytes = raster[4] | (raster[5] << 8);
  const srcW = srcWidthBytes * 8;
  const srcH = raster[6] | (raster[7] << 8);
  const dstW = Math.max(8, Math.floor(targetWidth / 8) * 8);
  if (!srcW || !srcH || dstW >= srcW) return raster;

  const dstWidthBytes = dstW / 8;
  const dstH = Math.max(1, Math.round((srcH * dstW) / srcW));
  const out = new Uint8Array(8 + dstWidthBytes * dstH);
  out[0] = GS;
  out[1] = 0x76;
  out[2] = 0x30;
  out[3] = 0x00;
  out[4] = dstWidthBytes & 0xff;
  out[5] = (dstWidthBytes >> 8) & 0xff;
  out[6] = dstH & 0xff;
  out[7] = (dstH >> 8) & 0xff;

  let offset = 8;
  for (let dy = 0; dy < dstH; dy += 1) {
    const sy0 = Math.floor((dy * srcH) / dstH);
    const sy1 = Math.max(sy0 + 1, Math.floor(((dy + 1) * srcH) / dstH));
    for (let bx = 0; bx < dstWidthBytes; bx += 1) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit += 1) {
        const dx = bx * 8 + bit;
        const sx0 = Math.floor((dx * srcW) / dstW);
        const sx1 = Math.max(sx0 + 1, Math.floor(((dx + 1) * srcW) / dstW));
        let on = false;
        for (let sy = sy0; sy < sy1 && !on; sy += 1) {
          const rowBase = 8 + sy * srcWidthBytes;
          for (let sx = sx0; sx < sx1; sx += 1) {
            if (raster[rowBase + (sx >> 3)] & (0x80 >> (sx & 7))) {
              on = true;
              break;
            }
          }
        }
        if (on) byte |= 0x80 >> bit;
      }
      out[offset++] = byte;
    }
  }
  return out;
}

function base64ToUint8(base64) {
  if (typeof atob === "function") {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = String(base64).replace(/=+$/, "");
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = chars.indexOf(clean[i]);
    const c2 = chars.indexOf(clean[i + 1]);
    const c3 = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : -1;
    const c4 = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : -1;
    out.push((c1 << 2) | (c2 >> 4));
    if (c3 !== -1) out.push(((c2 & 15) << 4) | (c3 >> 2));
    if (c4 !== -1) out.push(((c3 & 3) << 6) | c4);
  }
  return new Uint8Array(out);
}

export function uint8ToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  let i = 0;
  while (i < binary.length) {
    const a = binary.charCodeAt(i++);
    const b = i < binary.length ? binary.charCodeAt(i++) : 0;
    const c = i < binary.length ? binary.charCodeAt(i++) : 0;
    const triplet = (a << 16) | (b << 8) | c;
    out +=
      chars[(triplet >> 18) & 63] +
      chars[(triplet >> 12) & 63] +
      (i - 1 > binary.length ? "=" : chars[(triplet >> 6) & 63]) +
      (i > binary.length ? "=" : chars[triplet & 63]);
  }
  return out;
}

export function buildReceiptHtml(receipt) {
  const {
    restaurantName,
    address,
    phone,
    gstin,
    tableLabel,
    orderNumber,
    customerName,
    orderedAt,
    dateText,
    timeText,
    items = [],
    subtotal = 0,
    parcelCharge = 0,
    gstPercentage = 0,
    cgst = 0,
    sgst = 0,
    discount = 0,
    finalAmount = 0,
    kural,
  } = receipt;

  const dt = orderedAt ? new Date(orderedAt) : new Date();
  const dateStr = dateText || dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const timeStr = timeText || dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  const phoneLine = phone
    ? (phone.toLowerCase().startsWith("cell") ? phone : `Cell NO: ${phone}`)
    : "Cell NO: +91 9940250247";
  const gstLine = gstin
    ? (gstin.toUpperCase().startsWith("GST") ? gstin : `GST IN: ${gstin}`)
    : "";
  const hasGst = Number(gstPercentage) > 0 || Number(cgst) > 0 || Number(sgst) > 0;
  const halfGstPct = Number(gstPercentage) > 0 ? Number((Number(gstPercentage) / 2).toFixed(2)) : 2.5;
  const hasParcel = Number(parcelCharge) > 0;

  const rowsHtml = items
    .map(
      (item) => `
      <tr>
        <td class="col-item">${escapeHtml(item.name || "Item")}</td>
        <td class="col-qty">${escapeHtml(item.quantity ?? 0)}</td>
        <td class="col-num">${(Number(item.baseUnitPrice) || 0).toFixed(2)}</td>
        <td class="col-num">${(Number(item.baseSubtotal) || 0).toFixed(2)}</td>
      </tr>`
    )
    .join("");

  const kuralMeaning = kural?.sp || kural?.mv;
  const kuralHtml = kural
    ? `
      <div class="kural">
        <div class="kural-num">திருக்குறள் (${escapeHtml(kural.Number)})</div>
        <div class="kural-line">${escapeHtml(kural.Line1)}</div>
        <div class="kural-line">${escapeHtml(kural.Line2)}</div>
        ${kuralMeaning ? `<div class="kural-meaning">"${escapeHtml(kuralMeaning)}"</div>` : ""}
      </div>`
    : "";

  const titleParts = String(restaurantName || "INDRANI MESS\nSEAFOOD RESTAURANT")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const titleHtml = titleParts.length
    ? `<div class="title">${escapeHtml(titleParts[0])}</div>${
        titleParts.length > 1
          ? `<div class="subtitle">${titleParts.slice(1).map(escapeHtml).join("<br />")}</div>`
          : ""
      }`
    : `<div class="title">INDRANI MESS</div>`;

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Bill #${escapeHtml(orderNumber)}</title>
    <style>
      @page { size: 80mm auto; margin: 0; }
      * { box-sizing: border-box; }
      body {
        margin: 0 auto;
        padding: 2mm 3mm 0;
        width: 72mm;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #111;
        font-size: 11px;
        line-height: 1.35;
      }
      .center { text-align: center; }
      .logo { display: block; margin: 0 auto 4px; width: 32px; height: auto; }
      .title { font-size: 13px; font-weight: 800; letter-spacing: 0.3px; }
      .subtitle { font-size: 9px; font-weight: 800; letter-spacing: 0.3px; color: #222; }
      .muted { font-size: 10px; color: #333; margin-top: 2px; }
      .divider { border-top: 1px dashed #333; margin: 6px 0; }
      .meta-row { display: flex; justify-content: space-between; margin-bottom: 2px; font-size: 11px; }
      .meta-label { font-size: 9px; text-transform: uppercase; color: #555; }
      .meta-val { font-weight: 600; }
      table { width: 100%; border-collapse: collapse; margin: 4px 0; }
      th {
        font-size: 10px;
        font-weight: 700;
        text-align: left;
        border-top: 1px solid #111;
        border-bottom: 1px solid #111;
        padding: 4px 0;
      }
      td { padding: 3px 0; vertical-align: top; font-size: 11px; }
      .col-item { width: 42%; padding-right: 4px; }
      .col-qty { width: 12%; text-align: center; }
      .col-num { width: 23%; text-align: right; font-family: monospace; }
      th.col-qty { text-align: center; }
      th.col-num { text-align: right; }
      .summary-row { display: flex; justify-content: space-between; margin: 2px 0; font-size: 11px; }
      .grand-total {
        display: flex;
        justify-content: space-between;
        font-size: 14px;
        font-weight: 800;
        border-top: 1px solid #111;
        border-bottom: 1px solid #111;
        padding: 5px 0;
        margin-top: 5px;
      }
      .kural { text-align: left; margin-top: 8px; padding-top: 6px; border-top: 1px dashed #555; }
      .kural-num { font-size: 8.5px; font-weight: 700; color: #444; text-align: center; }
      .kural-line { font-size: 8.5px; font-weight: 700; margin-top: 2px; white-space: nowrap; }
      .kural-meaning { font-size: 8px; font-weight: 700; font-style: italic; color: #111; margin-top: 3px; }
      .thanks { text-align: center; font-size: 11px; font-weight: 700; margin-top: 6px; margin-bottom: 0; }
    </style>
  </head>
  <body>
    <div class="center">
      <img class="logo" src="${LOGO_PNG_DATA_URI}" alt="Indrani Mess" />
      ${titleHtml}
      <div class="muted">${escapeHtml(address || "7th cross, Bharathi Park Road, Saibaba Colony, Coimbatore")}</div>
      <div class="muted">${escapeHtml(phoneLine)}</div>
      ${gstLine ? `<div class="muted">${escapeHtml(gstLine)}</div>` : ""}
    </div>
    <div class="divider"></div>
    <div class="meta-row">
      <div><div class="meta-label">Table</div><div class="meta-val">${escapeHtml(tableLabel || "—")}</div></div>
      <div style="text-align:right"><div class="meta-label">Order ID</div><div class="meta-val">#${escapeHtml(orderNumber || "—")}</div></div>
    </div>
    <div class="meta-row">
      <div><div class="meta-label">Date</div><div>${escapeHtml(dateStr)}</div></div>
      <div style="text-align:right"><div class="meta-label">Time</div><div>${escapeHtml(timeStr)}</div></div>
    </div>
    ${customerName ? `<div class="meta-row"><div><span class="meta-label">Customer:</span> <span class="meta-val">${escapeHtml(customerName)}</span></div></div>` : ""}
    <table>
      <thead>
        <tr>
          <th class="col-item">ITEM</th>
          <th class="col-qty">QTY</th>
          <th class="col-num">PRICE</th>
          <th class="col-num">AMOUNT</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${hasGst || hasParcel || Number(discount) > 0 ? '<div class="divider"></div>' : ""}
    ${hasParcel ? `<div class="summary-row"><span>Parcel Charge</span><span>${escapeHtml(formatMoneyHtml(parcelCharge))}</span></div>` : ""}
    ${
      hasGst
        ? `<div class="summary-row"><span>Subtotal</span><span>${escapeHtml(formatMoneyHtml(subtotal))}</span></div>
    <div class="summary-row"><span>CGST (${escapeHtml(halfGstPct)}%)</span><span>${escapeHtml(formatMoneyHtml(cgst))}</span></div>
    <div class="summary-row"><span>SGST (${escapeHtml(halfGstPct)}%)</span><span>${escapeHtml(formatMoneyHtml(sgst))}</span></div>`
        : ""
    }
    ${Number(discount) > 0 ? `<div class="summary-row"><span>Discount</span><span>-${escapeHtml(formatMoneyHtml(discount))}</span></div>` : ""}
    <div class="grand-total"><span>GRAND TOTAL</span><span>${escapeHtml(formatMoneyHtml(finalAmount))}</span></div>
    ${kuralHtml}
    <div class="thanks">நன்றி! மீண்டும் வருக! 🙏</div>
  </body>
</html>`;
}

