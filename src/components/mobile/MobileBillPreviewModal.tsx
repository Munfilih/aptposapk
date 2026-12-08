import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import QRCode from 'qrcode';
import { ArrowLeft, Printer, Share2 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { generateZatcaTlvBase64 } from '../../utils/zatcaQr';
import type { StoreSettings } from '../../types/pos';

export interface MobileBillPreviewData {
  isDraftPreview?: boolean;
  receiptNumber: string;
  createdAt: string;
  customerName: string;
  customerVatNumber?: string;
  paymentMethod: string;
  cashierName: string;
  items: Array<{
    name: string;
    nameAr?: string;
    quantity: number;
    unitName?: string;
    unitPrice: number;
    lineTotal: number;
  }>;
  subtotalExclTax: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
}

interface MobileBillPreviewModalProps {
  bill: MobileBillPreviewData;
  settings: StoreSettings;
  onClose: () => void;
}

export const MobileBillPreviewModal: React.FC<MobileBillPreviewModalProps> = ({
  bill,
  settings,
  onClose,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;
  const [qrUrl, setQrUrl] = useState('');

  const isB2B = Boolean(bill.customerVatNumber && /^\d{15}$/.test(bill.customerVatNumber.trim()));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const tlv = generateZatcaTlvBase64({
          sellerName: settings.storeName || 'aptPOS',
          vatNumber: settings.taxId || '300000000000003',
          timestamp: bill.createdAt || new Date().toISOString(),
          totalAmount: Number(bill.total || 0).toFixed(2),
          taxAmount: Number(bill.taxAmount || 0).toFixed(2),
        });
        const dataUrl = await QRCode.toDataURL(tlv, { width: 170, margin: 1 });
        if (active) setQrUrl(dataUrl);
      } catch {
        if (active) setQrUrl('');
      }
    })();
    return () => {
      active = false;
    };
  }, [bill, settings.storeName, settings.taxId]);

  const handleShare = async () => {
    const text = [
      `${settings.storeName}${settings.storeNameAr ? ` / ${settings.storeNameAr}` : ''}`,
      settings.taxId ? `VAT: ${settings.taxId}` : '',
      isB2B ? 'TAX INVOICE / فاتورة ضريبية' : 'SIMPLIFIED TAX INVOICE / فاتورة ضريبية مبسطة',
      `Invoice: ${bill.receiptNumber}`,
      `Date: ${bill.createdAt.replace('T', ' ').slice(0, 16)}`,
      `Customer: ${bill.customerName}`,
      `Payment: ${bill.paymentMethod}`,
      '----------------------------',
      ...bill.items.map(
        (it) => `${it.name} (${it.quantity} × ${it.unitPrice.toFixed(dec)}) = ${c} ${it.lineTotal.toFixed(dec)}`
      ),
      '----------------------------',
      bill.discountAmount > 0 ? `Discount: -${c} ${bill.discountAmount.toFixed(dec)}` : '',
      `VAT: ${c} ${bill.taxAmount.toFixed(dec)}`,
      `TOTAL: ${c} ${bill.total.toFixed(dec)}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (Capacitor.isNativePlatform()) {
      await Share.share({
        title: `Bill ${bill.receiptNumber}`,
        text,
        dialogTitle: `Share Bill ${bill.receiptNumber}`,
      });
    } else if (navigator.share) {
      await navigator.share({ title: `Bill ${bill.receiptNumber}`, text }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(text);
    }
  };

  return (
    <div className="fixed inset-0 z-[150] flex flex-col bg-slate-200/95">
      {/* Android AppBar */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-300/80 bg-white px-3 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'رجوع' : 'Back'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 active:bg-slate-100"
          >
            <ArrowLeft className={`h-5 w-5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-slate-900">
              {bill.isDraftPreview
                ? isRtl
                  ? 'معاينة الفاتورة (مسودة)'
                  : 'Bill Preview (Draft)'
                : isRtl
                  ? 'معاينة الفاتورة'
                  : 'Bill Preview'}
            </h2>
            <p className="truncate font-mono text-[10px] text-slate-500">{bill.receiptNumber}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white active:bg-emerald-700"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{isRtl ? 'مشاركة' : 'Share'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-900 px-3 text-xs font-bold text-white active:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{isRtl ? 'طباعة' : 'Print'}</span>
          </button>
        </div>
      </header>

      {/* Thermal Receipt Paper Sheet */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-4">
        <div className="mx-auto w-full max-w-[360px] rounded-2xl bg-white p-4 text-slate-900 shadow-lg ring-1 ring-slate-300/70">
          {bill.isDraftPreview && (
            <div className="mb-3 rounded-xl bg-amber-50 px-3 py-1.5 text-center text-[11px] font-extrabold text-amber-800 ring-1 ring-amber-200">
              {isRtl ? 'معاينة قبل الحفظ — لم يتم إصدار الفاتورة بعد' : 'DRAFT PREVIEW — NOT SAVED YET'}
            </div>
          )}

          {/* Store Header */}
          <div className="text-center border-b-2 border-dashed border-slate-300 pb-3 space-y-0.5">
            {settings.storeLogoDataUrl && (
              <img
                src={settings.storeLogoDataUrl}
                alt={settings.storeName}
                className="mx-auto mb-1.5 h-12 max-w-[140px] object-contain"
              />
            )}
            <div className="text-base font-black text-slate-950">{settings.storeName}</div>
            {settings.storeNameAr && (
              <div dir="rtl" className="text-sm font-bold text-slate-800">
                {settings.storeNameAr}
              </div>
            )}
            {settings.address && (
              <div className="text-[11px] text-slate-600">{settings.address}</div>
            )}
            {settings.phone && (
              <div className="font-mono text-[11px] text-slate-600">Tel: {settings.phone}</div>
            )}
            {settings.taxId && (
              <div className="font-mono text-[11px] font-bold text-slate-800">
                VAT / الرقم الضريبي: {settings.taxId}
              </div>
            )}
            <div className="mt-2 inline-block rounded-md bg-slate-900 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white">
              {isB2B ? 'TAX INVOICE · فاتورة ضريبية' : 'SIMPLIFIED TAX INVOICE · فاتورة ضريبية مبسطة'}
            </div>
          </div>

          {/* Invoice Metadata */}
          <div className="border-b border-dashed border-slate-300 py-2.5 text-[11px] space-y-1">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{isRtl ? 'رقم الفاتورة:' : 'Invoice #:'}</span>
              <span className="font-mono font-extrabold">{bill.receiptNumber}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{isRtl ? 'التاريخ:' : 'Date:'}</span>
              <span className="font-mono font-semibold">
                {bill.createdAt.replace('T', ' ').slice(0, 16)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{isRtl ? 'العميل:' : 'Customer:'}</span>
              <span className="truncate font-bold">{bill.customerName}</span>
            </div>
            {bill.customerVatNumber && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isRtl ? 'ضريبي العميل:' : 'Customer VAT:'}</span>
                <span className="font-mono font-semibold">{bill.customerVatNumber}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{isRtl ? 'الدفع:' : 'Payment:'}</span>
              <span className="font-bold">{bill.paymentMethod}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{isRtl ? 'المندوب:' : 'Salesman:'}</span>
              <span className="font-semibold">{bill.cashierName}</span>
            </div>
          </div>

          {/* Items Table */}
          <div className="border-b-2 border-dashed border-slate-300 py-2.5">
            <div className="mb-1.5 grid grid-cols-[1fr_auto_auto] gap-2 border-b border-slate-200 pb-1 text-[10px] font-extrabold uppercase text-slate-500">
              <span>{isRtl ? 'الصنف' : 'Item'}</span>
              <span className="text-center">{isRtl ? 'الكمية' : 'Qty'}</span>
              <span className="text-end">{isRtl ? 'الإجمالي' : 'Total'}</span>
            </div>
            <div className="space-y-2">
              {bill.items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_auto_auto] items-start gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 leading-snug">{item.name}</div>
                    {item.nameAr && (
                      <div dir="rtl" className="text-[11px] text-slate-600 leading-snug">
                        {item.nameAr}
                      </div>
                    )}
                    <div className="font-mono text-[10px] text-slate-500">
                      @ {item.unitPrice.toFixed(dec)} {item.unitName ? `/${item.unitName}` : ''}
                    </div>
                  </div>
                  <span className="font-mono font-bold text-slate-800">×{item.quantity}</span>
                  <span className="font-mono font-extrabold text-slate-950 tabular-nums">
                    {item.lineTotal.toFixed(dec)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="py-2.5 text-xs space-y-1">
            <div className="flex justify-between text-slate-600">
              <span>{isRtl ? 'المجموع قبل الضريبة' : 'Subtotal (Excl. VAT)'}</span>
              <span className="font-mono font-semibold tabular-nums">
                {c} {bill.subtotalExclTax.toFixed(dec)}
              </span>
            </div>
            {bill.discountAmount > 0 && (
              <div className="flex justify-between text-red-700">
                <span>{isRtl ? 'الخصم' : 'Discount'}</span>
                <span className="font-mono font-semibold tabular-nums">
                  -{c} {bill.discountAmount.toFixed(dec)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-700">
              <span>{isRtl ? `ضريبة القيمة المضافة (${settings.taxRate ?? 15}%)` : `VAT (${settings.taxRate ?? 15}%)`}</span>
              <span className="font-mono font-semibold tabular-nums">
                {c} {bill.taxAmount.toFixed(dec)}
              </span>
            </div>
            <div className="mt-1.5 flex justify-between border-t-2 border-slate-900 pt-2 text-base font-black text-slate-950">
              <span>{isRtl ? 'الإجمالي النهائي' : 'GRAND TOTAL'}</span>
              <span className="font-mono tabular-nums">
                {c} {bill.total.toFixed(dec)}
              </span>
            </div>
          </div>

          {/* ZATCA QR */}
          {qrUrl && (
            <div className="mt-2 flex flex-col items-center border-t border-dashed border-slate-300 pt-3">
              <img src={qrUrl} alt="ZATCA QR Code" className="h-32 w-32" />
              <span className="mt-1 text-[10px] font-semibold text-slate-500">
                ZATCA E-Invoice QR · رمز الفاتورة الإلكترونية
              </span>
            </div>
          )}

          {/* Footer */}
          {(settings.receiptFooter || settings.receiptFooterAr) && (
            <div className="mt-3 border-t border-dashed border-slate-300 pt-2.5 text-center text-[11px] text-slate-600 space-y-0.5">
              {settings.receiptFooter && <div>{settings.receiptFooter}</div>}
              {settings.receiptFooterAr && <div dir="rtl">{settings.receiptFooterAr}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
