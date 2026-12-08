import QRCode from 'qrcode';
import { exportAndShareFile } from '../standalone/androidShareExport';
import { generateZatcaTlvBase64 } from './zatcaQr';
import type { MobileBillPreviewData } from '../components/mobile/MobileBillPreviewModal';
import type { StoreSettings } from '../types/pos';

export type MobilePrintTemplate = '80mm' | '58mm' | 'A4';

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
 * Renders a crisp ZATCA Tax Invoice PNG in the chosen mobile template
 * ('80mm' Thermal, '58mm' Pocket Thermal, or 'A4' Formal Tax Invoice)
 * and opens the native Android Share Sheet (WhatsApp / Email / Drive / Gallery).
 */
export async function shareBillAsPngImage(
  bill: MobileBillPreviewData,
  settings: StoreSettings,
  template: MobilePrintTemplate = '80mm'
): Promise<void> {
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;
  const isB2B = Boolean(bill.customerVatNumber && /^\d{15}$/.test(bill.customerVatNumber.trim()));

  const isA4 = template === 'A4';
  const is58 = template === '58mm';

  const width = isA4 ? 960 : is58 ? 420 : 576;
  const pad = isA4 ? 44 : is58 ? 18 : 28;
  const scale = is58 ? 0.8 : isA4 ? 1.05 : 1;

  let estHeight = (isA4 ? 520 : 380) + bill.items.length * (isA4 ? 58 : 56) + 280;
  if (bill.signatureDataUrl) estHeight += 130;
  if (settings.receiptFooter || settings.receiptFooterAr) estHeight += 64;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = estHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D not supported');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, estHeight);
  ctx.fillStyle = '#0F172A';

  let y = isA4 ? 48 : 34;

  // Generate ZATCA QR once
  let qrImg: HTMLImageElement | null = null;
  try {
    const tlv = generateZatcaTlvBase64({
      sellerName: settings.storeName || 'aptPOS',
      vatNumber: settings.taxId || '300000000000003',
      timestamp: bill.createdAt || new Date().toISOString(),
      totalAmount: Number(bill.total || 0).toFixed(2),
      taxAmount: Number(bill.taxAmount || 0).toFixed(2),
    });
    const qrDataUrl = await QRCode.toDataURL(tlv, { width: 200, margin: 1 });
    qrImg = await loadImage(qrDataUrl);
  } catch {
    qrImg = null;
  }

  const drawDivider = (thick = false) => {
    ctx.strokeStyle = thick ? '#0F172A' : '#94A3B8';
    ctx.lineWidth = thick ? 2.5 : 1.2;
    ctx.setLineDash(thick || isA4 ? [] : [6, 5]);
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
    ctx.setLineDash([]);
    y += isA4 ? 24 : 18;
  };

  if (isA4) {
    // ── A4 FORMAL TAX INVOICE LAYOUT ──────────────────────────────────
    const headerStartY = y;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = '800 30px sans-serif';
    ctx.fillText(settings.storeName || 'aptPOS', pad, y);
    y += 32;
    if (settings.storeNameAr) {
      ctx.font = '700 22px sans-serif';
      ctx.fillStyle = '#1E293B';
      ctx.fillText(settings.storeNameAr, pad, y);
      y += 28;
    }
    ctx.font = '500 16px sans-serif';
    ctx.fillStyle = '#475569';
    if (settings.address) {
      ctx.fillText(settings.address, pad, y);
      y += 22;
    }
    if (settings.phone) {
      ctx.fillText(`Tel: ${settings.phone}`, pad, y);
      y += 22;
    }
    if (settings.taxId) {
      ctx.font = '700 16px monospace';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(`VAT / الرقم الضريبي: ${settings.taxId}`, pad, y);
      y += 24;
    }

    // QR Code top-right on A4
    if (qrImg) {
      ctx.drawImage(qrImg, width - pad - 132, headerStartY - 16, 132, 132);
    }
    y = Math.max(y, headerStartY + 130);

    // Title Banner
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(pad, y, width - pad * 2, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      isB2B ? 'TAX INVOICE · فاتورة ضريبية' : 'SIMPLIFIED TAX INVOICE · فاتورة ضريبية مبسطة',
      width / 2,
      y + 24
    );
    y += 54;

    // 2-Column Metadata Box
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, y - 16, width - pad * 2, 92);
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'left';
    ctx.font = '700 16px sans-serif';
    ctx.fillText(`Customer: ${bill.customerName}`, pad + 14, y + 10);
    ctx.font = '500 15px monospace';
    ctx.fillStyle = '#334155';
    if (bill.customerVatNumber) {
      ctx.fillText(`Customer VAT: ${bill.customerVatNumber}`, pad + 14, y + 36);
    }
    ctx.fillText(`Salesman: ${bill.cashierName}`, pad + 14, y + 60);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 16px monospace';
    ctx.fillText(`Invoice #: ${bill.receiptNumber}`, width - pad - 14, y + 10);
    ctx.font = '500 15px monospace';
    ctx.fillStyle = '#334155';
    ctx.fillText(`Date: ${bill.createdAt.replace('T', ' ').slice(0, 16)}`, width - pad - 14, y + 36);
    ctx.fillText(`Payment: ${bill.paymentMethod}`, width - pad - 14, y + 60);
    y += 100;

    // Formal Table Header
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(pad, y - 18, width - pad * 2, 34);
    ctx.fillStyle = '#0F172A';
    ctx.font = '800 15px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('#', pad + 10, y + 4);
    ctx.fillText('Item Description / الصنف', pad + 44, y + 4);
    ctx.textAlign = 'right';
    ctx.fillText('Qty', width - pad - 240, y + 4);
    ctx.fillText('Unit Price', width - pad - 125, y + 4);
    ctx.fillText('Total', width - pad - 10, y + 4);
    y += 34;

    bill.items.forEach((item, idx) => {
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 16px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(idx + 1), pad + 10, y);
      ctx.fillText(item.name, pad + 44, y, width - pad * 2 - 310);
      ctx.textAlign = 'right';
      ctx.font = '600 16px monospace';
      ctx.fillText(`${item.quantity}`, width - pad - 240, y);
      ctx.fillText(item.unitPrice.toFixed(dec), width - pad - 125, y);
      ctx.font = '800 16px monospace';
      ctx.fillText(item.lineTotal.toFixed(dec), width - pad - 10, y);
      y += 22;
      if (item.nameAr) {
        ctx.textAlign = 'left';
        ctx.font = '500 14px sans-serif';
        ctx.fillStyle = '#475569';
        ctx.fillText(item.nameAr, pad + 44, y);
        y += 20;
      }
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(width - pad, y);
      ctx.stroke();
      y += 20;
    });

    y += 8;
    // Totals Box right-aligned
    const boxX = width - pad - 340;
    const drawA4Total = (label: string, val: string, bold = false) => {
      ctx.textAlign = 'left';
      ctx.font = bold ? '800 20px sans-serif' : '600 16px sans-serif';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(label, boxX, y);
      ctx.textAlign = 'right';
      ctx.font = bold ? '800 20px monospace' : '600 16px monospace';
      ctx.fillText(val, width - pad - 10, y);
      y += bold ? 32 : 24;
    };
    drawA4Total('Subtotal (Excl. VAT):', `${c} ${bill.subtotalExclTax.toFixed(dec)}`);
    if (bill.discountAmount > 0) {
      drawA4Total('Discount:', `-${c} ${bill.discountAmount.toFixed(dec)}`);
    }
    drawA4Total(`VAT (${settings.taxRate ?? 15}%):`, `${c} ${bill.taxAmount.toFixed(dec)}`);
    y += 4;
    drawA4Total('GRAND TOTAL:', `${c} ${bill.total.toFixed(dec)}`, true);

    if (bill.signatureDataUrl) {
      try {
        const sigImg = await loadImage(bill.signatureDataUrl);
        ctx.drawImage(sigImg, pad, y - 95, 220, 80);
        ctx.textAlign = 'left';
        ctx.font = '600 13px sans-serif';
        ctx.fillStyle = '#64748B';
        ctx.fillText('Customer Signature (POD)', pad, y - 4);
      } catch {
        // ignore
      }
    }
  } else {
    // ── 80mm / 58mm THERMAL RECEIPT LAYOUT ────────────────────────────
    const drawCenter = (text: string, size: number, weight = '700', color = '#0F172A', step = 24) => {
      if (!text) return;
      ctx.font = `${weight} ${Math.round(size * scale)}px sans-serif`;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(text, width / 2, y, width - pad * 2);
      y += Math.round(step * scale);
    };

    const drawRow = (left: string, right: string, size = 18, weight = '600', mono = false, color = '#0F172A', step = 25) => {
      ctx.font = `${weight} ${Math.round(size * scale)}px ${mono ? 'monospace' : 'sans-serif'}`;
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.fillText(left, pad, y, width - pad * 2 - Math.round(145 * scale));
      ctx.textAlign = 'right';
      ctx.fillText(right, width - pad, y, Math.round(160 * scale));
      y += Math.round(step * scale);
    };

    drawCenter(settings.storeName || 'aptPOS', 26, '800', '#0F172A', 30);
    if (settings.storeNameAr) drawCenter(settings.storeNameAr, 21, '700', '#1E293B', 26);
    if (settings.address) drawCenter(settings.address, 15, '500', '#475569', 20);
    if (settings.phone) drawCenter(`Tel: ${settings.phone}`, 15, '600', '#475569', 20);
    if (settings.taxId) drawCenter(`VAT: ${settings.taxId}`, 16, '700', '#0F172A', 24);

    const badgeText = isB2B ? 'TAX INVOICE · فاتورة ضريبية' : 'SIMPLIFIED TAX INVOICE · فاتورة ضريبية مبسطة';
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(pad + 8, y - 14, width - (pad + 8) * 2, Math.round(28 * scale));
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(14 * scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, width / 2, y + Math.round(4 * scale));
    y += Math.round(28 * scale);

    drawDivider();
    drawRow('Invoice #:', bill.receiptNumber, 17, '700', true);
    drawRow('Date:', bill.createdAt.replace('T', ' ').slice(0, 16), 16, '600', true, '#334155');
    drawRow('Customer:', bill.customerName, 17, '700');
    if (bill.customerVatNumber) drawRow('Cust VAT:', bill.customerVatNumber, 15, '600', true, '#334155');
    drawRow('Payment:', bill.paymentMethod, 17, '700');
    drawDivider();

    drawRow('ITEM', 'QTY   TOTAL', 14, '800', false, '#475569', 22);
    drawDivider();

    for (const item of bill.items) {
      drawRow(item.name, `x${item.quantity}  ${item.lineTotal.toFixed(dec)}`, 17, '700', false, '#0F172A', 22);
      drawRow(
        item.nameAr || `@ ${item.unitPrice.toFixed(dec)}`,
        item.nameAr ? `@ ${item.unitPrice.toFixed(dec)}` : '',
        14,
        '500',
        false,
        '#475569',
        20
      );
      y += 4;
    }

    drawDivider(true);
    drawRow('Subtotal (Excl. VAT)', `${c} ${bill.subtotalExclTax.toFixed(dec)}`, 16, '600', true, '#334155');
    if (bill.discountAmount > 0) {
      drawRow('Discount', `-${c} ${bill.discountAmount.toFixed(dec)}`, 16, '700', true, '#B91C1C');
    }
    drawRow(`VAT (${settings.taxRate ?? 15}%)`, `${c} ${bill.taxAmount.toFixed(dec)}`, 16, '600', true, '#334155');
    y += 4;
    drawRow('GRAND TOTAL', `${c} ${bill.total.toFixed(dec)}`, 22, '800', true, '#0F172A', 30);

    if (bill.signatureDataUrl) {
      drawDivider();
      drawCenter('Customer Signature (POD)', 13, '600', '#64748B', 14);
      try {
        const sigImg = await loadImage(bill.signatureDataUrl);
        const sigW = Math.round(220 * scale);
        const sigH = Math.round(78 * scale);
        ctx.drawImage(sigImg, (width - sigW) / 2, y, sigW, sigH);
        y += sigH + 12;
      } catch {
        // ignore
      }
    }

    if (qrImg) {
      const qSize = is58 ? 145 : 175;
      y += 6;
      ctx.drawImage(qrImg, (width - qSize) / 2, y, qSize, qSize);
      y += qSize + 18;
      drawCenter('ZATCA E-Invoice QR', 13, '600', '#64748B', 20);
    }

    if (settings.receiptFooter) drawCenter(settings.receiptFooter, 14, '600', '#334155', 20);
    if (settings.receiptFooterAr) drawCenter(settings.receiptFooterAr, 14, '600', '#334155', 20);
  }

  const finalHeight = Math.min(estHeight, y + 28);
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
    `aptPOS-${template}-${safeNum}.png`,
    bytes,
    'image/png',
    `Invoice ${bill.receiptNumber} (${template})`
  );
}
