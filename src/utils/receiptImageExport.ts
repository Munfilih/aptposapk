import QRCode from 'qrcode';
import { exportAndShareFile } from '../standalone/androidShareExport';
import { generateZatcaTlvBase64 } from './zatcaQr';
import type { MobileBillPreviewData } from '../components/mobile/MobileBillPreviewModal';
import type { StoreSettings } from '../types/pos';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Renders a crisp 80mm-style thermal ZATCA Tax Invoice as a high-DPI PNG image
 * and opens the native Android Share Sheet (WhatsApp / Email / Drive / Gallery).
 */
export async function shareBillAsPngImage(
  bill: MobileBillPreviewData,
  settings: StoreSettings
): Promise<void> {
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;
  const isB2B = Boolean(bill.customerVatNumber && /^\d{15}$/.test(bill.customerVatNumber.trim()));

  const width = 576; // Standard 80mm thermal width @ 203dpi
  const pad = 28;
  const lineH = 26;

  // Estimate canvas height dynamically
  let estHeight = 360 + bill.items.length * 56 + 260;
  if (bill.signatureDataUrl) estHeight += 130;
  if (settings.receiptFooter || settings.receiptFooterAr) estHeight += 64;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = estHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D not supported');

  // White paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, estHeight);
  ctx.fillStyle = '#0F172A';

  let y = 34;
  const drawCenter = (text: string, font: string, color = '#0F172A', step = lineH) => {
    if (!text) return;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, width / 2, y, width - pad * 2);
    y += step;
  };

  const drawRow = (left: string, right: string, font = '600 18px sans-serif', color = '#0F172A', step = 25) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(left, pad, y, width - pad * 2 - 150);
    ctx.textAlign = 'right';
    ctx.fillText(right, width - pad, y, 170);
    y += step;
  };

  const drawDivider = (thick = false) => {
    ctx.strokeStyle = thick ? '#0F172A' : '#94A3B8';
    ctx.lineWidth = thick ? 2.5 : 1.2;
    ctx.setLineDash(thick ? [] : [6, 5]);
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
    ctx.setLineDash([]);
    y += 20;
  };

  // Header
  drawCenter(settings.storeName || 'aptPOS', '800 28px sans-serif', '#0F172A', 32);
  if (settings.storeNameAr) {
    drawCenter(settings.storeNameAr, '700 22px sans-serif', '#1E293B', 28);
  }
  if (settings.address) {
    drawCenter(settings.address, '500 16px sans-serif', '#475569', 22);
  }
  if (settings.phone) {
    drawCenter(`Tel: ${settings.phone}`, '600 16px monospace', '#475569', 22);
  }
  if (settings.taxId) {
    drawCenter(`VAT: ${settings.taxId}`, '700 17px monospace', '#0F172A', 26);
  }

  // Invoice Type Pill
  const badgeText = isB2B ? 'TAX INVOICE · فاتورة ضريبية' : 'SIMPLIFIED TAX INVOICE · فاتورة ضريبية مبسطة';
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(pad + 20, y - 16, width - (pad + 20) * 2, 30);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, width / 2, y + 4);
  y += 30;

  drawDivider();

  // Metadata
  drawRow('Invoice #:', bill.receiptNumber, '700 18px monospace');
  drawRow('Date:', bill.createdAt.replace('T', ' ').slice(0, 16), '600 17px monospace', '#334155');
  drawRow('Customer:', bill.customerName, '700 18px sans-serif');
  if (bill.customerVatNumber) {
    drawRow('Customer VAT:', bill.customerVatNumber, '600 16px monospace', '#334155');
  }
  drawRow('Payment:', bill.paymentMethod, '700 18px sans-serif');
  drawRow('Salesman:', bill.cashierName, '600 16px sans-serif', '#475569');

  drawDivider();

  // Items Header
  drawRow('ITEM', 'QTY   TOTAL', '800 15px sans-serif', '#475569', 24);
  drawDivider();

  // Items
  for (const item of bill.items) {
    drawRow(
      item.name,
      `x${item.quantity}   ${item.lineTotal.toFixed(dec)}`,
      '700 18px sans-serif',
      '#0F172A',
      24
    );
    if (item.nameAr) {
      drawRow(
        item.nameAr,
        `@ ${item.unitPrice.toFixed(dec)}`,
        '500 15px sans-serif',
        '#475569',
        22
      );
    } else {
      drawRow(
        `@ ${item.unitPrice.toFixed(dec)} ${item.unitName ? `/${item.unitName}` : ''}`,
        '',
        '500 15px monospace',
        '#64748B',
        22
      );
    }
    y += 4;
  }

  drawDivider(true);

  // Totals
  drawRow('Subtotal (Excl. VAT)', `${c} ${bill.subtotalExclTax.toFixed(dec)}`, '600 18px monospace', '#334155');
  if (bill.discountAmount > 0) {
    drawRow('Discount', `-${c} ${bill.discountAmount.toFixed(dec)}`, '700 18px monospace', '#B91C1C');
  }
  drawRow(`VAT (${settings.taxRate ?? 15}%)`, `${c} ${bill.taxAmount.toFixed(dec)}`, '600 18px monospace', '#334155');
  y += 4;
  drawRow('GRAND TOTAL', `${c} ${bill.total.toFixed(dec)}`, '800 24px monospace', '#0F172A', 32);

  // Customer POD Signature (if captured)
  if (bill.signatureDataUrl) {
    drawDivider();
    drawCenter('Customer Signature (POD)', '600 14px sans-serif', '#64748B', 14);
    try {
      const sigImg = await loadImage(bill.signatureDataUrl);
      const sigW = 240;
      const sigH = 85;
      ctx.drawImage(sigImg, (width - sigW) / 2, y, sigW, sigH);
      y += sigH + 14;
    } catch {
      // ignore signature load error
    }
  }

  // ZATCA QR Code
  try {
    const tlv = generateZatcaTlvBase64({
      sellerName: settings.storeName || 'aptPOS',
      vatNumber: settings.taxId || '300000000000003',
      timestamp: bill.createdAt || new Date().toISOString(),
      totalAmount: Number(bill.total || 0).toFixed(2),
      taxAmount: Number(bill.taxAmount || 0).toFixed(2),
    });
    const qrDataUrl = await QRCode.toDataURL(tlv, { width: 200, margin: 1 });
    const qrImg = await loadImage(qrDataUrl);
    y += 6;
    ctx.drawImage(qrImg, (width - 180) / 2, y, 180, 180);
    y += 196;
    drawCenter('ZATCA E-Invoice QR', '600 14px sans-serif', '#64748B', 22);
  } catch {
    // ignore QR generation failure
  }

  if (settings.receiptFooter) {
    drawCenter(settings.receiptFooter, '600 15px sans-serif', '#334155', 22);
  }
  if (settings.receiptFooterAr) {
    drawCenter(settings.receiptFooterAr, '600 15px sans-serif', '#334155', 22);
  }

  // Trim canvas to exact final height
  const finalHeight = Math.min(estHeight, y + 24);
  const trimmed = document.createElement('canvas');
  trimmed.width = width;
  trimmed.height = finalHeight;
  const tctx = trimmed.getContext('2d');
  if (tctx) {
    tctx.drawImage(canvas, 0, 0, width, finalHeight, 0, 0, width, finalHeight);
  }
  const pngUrl = (tctx ? trimmed : canvas).toDataURL('image/png');
  const bytes = dataUrlToUint8Array(pngUrl);
  const safeNum = bill.receiptNumber.replace(/[^A-Za-z0-9_-]/g, '_');
  await exportAndShareFile(
    `aptPOS-Bill-${safeNum}.png`,
    bytes,
    'image/png',
    `Invoice ${bill.receiptNumber}`
  );
}
