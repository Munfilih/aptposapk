import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowLeft, Image as ImageIcon, Printer } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { generateZatcaTlvBase64 } from '../../utils/zatcaQr';
import { shareBillAsPngImage, type MobilePrintTemplate } from '../../utils/receiptImageExport';
import type { StoreSettings } from '../../types/pos';

const MOBILE_TEMPLATE_STORAGE_KEY = 'aptpos_mobile_print_template_v1';

export interface MobileBillPreviewData {
  isDraftPreview?: boolean;
  receiptNumber: string;
  createdAt: string;
  customerName: string;
  customerVatNumber?: string;
  paymentMethod: string;
  cashierName: string;
  signatureDataUrl?: string;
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

function getInitialTemplate(paperWidth?: string): MobilePrintTemplate {
  try {
    const saved = localStorage.getItem(MOBILE_TEMPLATE_STORAGE_KEY);
    if (saved === '80mm' || saved === '58mm' || saved === 'A4') return saved;
  } catch {
    // ignore
  }
  if (paperWidth === '58mm') return '58mm';
  if (paperWidth === 'A4') return 'A4';
  return '80mm';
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
  const [template, setTemplate] = useState<MobilePrintTemplate>(() =>
    getInitialTemplate(settings.paperWidth)
  );

  const isB2B = Boolean(bill.customerVatNumber && /^\d{15}$/.test(bill.customerVatNumber.trim()));

  const handleSelectTemplate = (next: MobilePrintTemplate) => {
    setTemplate(next);
    try {
      localStorage.setItem(MOBILE_TEMPLATE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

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

  const handleShareImage = async () => {
    await shareBillAsPngImage(bill, settings, template);
  };

  return (
    <div className="fixed inset-0 z-[150] flex flex-col bg-slate-200/95">
      {/* Android AppBar */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3">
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
            onClick={() => void handleShareImage()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white active:bg-emerald-700"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>{isRtl ? 'مشاركة صورة' : 'Share PNG'}</span>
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

      {/* Print Template Selector Bar */}
      <div className="no-print flex shrink-0 items-center justify-center gap-1.5 border-b border-slate-300/80 bg-white/95 px-3 py-2">
        {(
          [
            { id: '80mm' as MobilePrintTemplate, label: isRtl ? 'حراري 80مم' : '80mm Thermal' },
            { id: '58mm' as MobilePrintTemplate, label: isRtl ? 'جيب 58مم' : '58mm Pocket' },
            { id: 'A4' as MobilePrintTemplate, label: isRtl ? 'فاتورة A4' : 'A4 Tax Invoice' },
          ] as const
        ).map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => handleSelectTemplate(tpl.id)}
            className={`flex-1 rounded-full py-1.5 text-[11px] font-bold transition-colors ${
              template === tpl.id
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 active:bg-slate-200'
            }`}
          >
            {tpl.label}
          </button>
        ))}
      </div>

      {/* Paper Preview Canvas */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
        {template === 'A4' ? (
          /* ── A4 FORMAL TAX INVOICE PREVIEW ─────────────────────────── */
          <div className="mx-auto w-full max-w-[420px] rounded-xl bg-white p-4 text-slate-900 shadow-lg ring-1 ring-slate-300">
            {bill.isDraftPreview && (
              <div className="mb-3 rounded-lg bg-amber-50 px-3 py-1 text-center text-[10px] font-extrabold text-amber-800 ring-1 ring-amber-200">
                {isRtl ? 'معاينة قبل الحفظ' : 'DRAFT PREVIEW — NOT SAVED YET'}
              </div>
            )}

            <div className="flex items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                {settings.storeLogoDataUrl && (
                  <img
                    src={settings.storeLogoDataUrl}
                    alt={settings.storeName}
                    className="mb-1 h-9 max-w-[110px] object-contain"
                  />
                )}
                <div className="text-sm font-black text-slate-950">{settings.storeName}</div>
                {settings.storeNameAr && (
                  <div dir="rtl" className="text-xs font-bold text-slate-800">
                    {settings.storeNameAr}
                  </div>
                )}
                {settings.address && <div className="text-[10px] text-slate-600">{settings.address}</div>}
                {settings.taxId && (
                  <div className="font-mono text-[10px] font-bold text-slate-800">VAT: {settings.taxId}</div>
                )}
              </div>
              {qrUrl && <img src={qrUrl} alt="ZATCA QR" className="h-20 w-20 shrink-0 rounded border border-slate-200 p-0.5" />}
            </div>

            <div className="my-2.5 rounded bg-slate-900 py-1 text-center text-[10px] font-extrabold uppercase tracking-wider text-white">
              {isB2B ? 'TAX INVOICE · فاتورة ضريبية' : 'SIMPLIFIED TAX INVOICE · فاتورة ضريبية مبسطة'}
            </div>

            <div className="mb-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-[10px]">
              <div className="space-y-0.5">
                <div className="font-bold text-slate-900">{bill.customerName}</div>
                {bill.customerVatNumber && <div className="font-mono text-slate-600">VAT: {bill.customerVatNumber}</div>}
                <div className="text-slate-500">{isRtl ? 'المندوب:' : 'Salesman:'} {bill.cashierName}</div>
              </div>
              <div className="space-y-0.5 text-end">
                <div className="font-mono font-extrabold text-slate-900">{bill.receiptNumber}</div>
                <div className="font-mono text-slate-600">{bill.createdAt.replace('T', ' ').slice(0, 16)}</div>
                <div className="font-bold text-blue-800">{bill.paymentMethod}</div>
              </div>
            </div>

            <table className="w-full border-collapse text-[10px]">
              <thead>
                <tr className="border-y border-slate-300 bg-slate-100 text-slate-700">
                  <th className="px-1.5 py-1.5 text-start font-extrabold">#</th>
                  <th className="px-1.5 py-1.5 text-start font-extrabold">{isRtl ? 'الصنف' : 'Item'}</th>
                  <th className="px-1.5 py-1.5 text-end font-extrabold">{isRtl ? 'كمية' : 'Qty'}</th>
                  <th className="px-1.5 py-1.5 text-end font-extrabold">{isRtl ? 'سعر' : 'Price'}</th>
                  <th className="px-1.5 py-1.5 text-end font-extrabold">{isRtl ? 'إجمالي' : 'Total'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {bill.items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="px-1.5 py-1.5 font-mono text-slate-500">{idx + 1}</td>
                    <td className="px-1.5 py-1.5">
                      <div className="font-bold text-slate-900">{item.name}</div>
                      {item.nameAr && <div dir="rtl" className="text-[9px] text-slate-500">{item.nameAr}</div>}
                    </td>
                    <td className="px-1.5 py-1.5 text-end font-mono font-semibold">{item.quantity}</td>
                    <td className="px-1.5 py-1.5 text-end font-mono">{item.unitPrice.toFixed(dec)}</td>
                    <td className="px-1.5 py-1.5 text-end font-mono font-extrabold">{item.lineTotal.toFixed(dec)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-3 flex items-end justify-between gap-3 border-t border-slate-300 pt-2.5">
              <div className="min-w-0 flex-1">
                {bill.signatureDataUrl && (
                  <div>
                    <img src={bill.signatureDataUrl} alt="POD Signature" className="h-12 max-w-[140px] object-contain" />
                    <div className="text-[9px] font-semibold text-slate-500">
                      {isRtl ? 'توقيع العميل (POD)' : 'Customer Signature (POD)'}
                    </div>
                  </div>
                )}
              </div>
              <div className="w-44 space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-600">
                  <span>{isRtl ? 'قبل الضريبة' : 'Subtotal'}</span>
                  <span className="font-mono font-semibold">{c} {bill.subtotalExclTax.toFixed(dec)}</span>
                </div>
                {bill.discountAmount > 0 && (
                  <div className="flex justify-between text-red-700">
                    <span>{isRtl ? 'خصم' : 'Discount'}</span>
                    <span className="font-mono font-semibold">-{c} {bill.discountAmount.toFixed(dec)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-700">
                  <span>VAT ({settings.taxRate ?? 15}%)</span>
                  <span className="font-mono font-semibold">{c} {bill.taxAmount.toFixed(dec)}</span>
                </div>
                <div className="flex justify-between border-t-2 border-slate-900 pt-1 text-xs font-black text-slate-950">
                  <span>{isRtl ? 'الإجمالي' : 'TOTAL'}</span>
                  <span className="font-mono">{c} {bill.total.toFixed(dec)}</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ── 80mm / 58mm THERMAL RECEIPT PREVIEW ───────────────────── */
          <div
            className={`mx-auto w-full rounded-2xl bg-white text-slate-900 shadow-lg ring-1 ring-slate-300/70 ${
              template === '58mm' ? 'max-w-[268px] p-3 text-[11px]' : 'max-w-[360px] p-4 text-xs'
            }`}
          >
            {bill.isDraftPreview && (
              <div className="mb-3 rounded-xl bg-amber-50 px-3 py-1.5 text-center text-[10px] font-extrabold text-amber-800 ring-1 ring-amber-200">
                {isRtl ? 'معاينة قبل الحفظ' : 'DRAFT PREVIEW — NOT SAVED YET'}
              </div>
            )}

            {/* Store Header */}
            <div className="text-center border-b-2 border-dashed border-slate-300 pb-3 space-y-0.5">
              {settings.storeLogoDataUrl && (
                <img
                  src={settings.storeLogoDataUrl}
                  alt={settings.storeName}
                  className="mx-auto mb-1.5 h-11 max-w-[130px] object-contain"
                />
              )}
              <div className={template === '58mm' ? 'text-sm font-black' : 'text-base font-black'}>
                {settings.storeName}
              </div>
              {settings.storeNameAr && (
                <div dir="rtl" className="text-xs font-bold text-slate-800">
                  {settings.storeNameAr}
                </div>
              )}
              {settings.address && <div className="text-[10px] text-slate-600">{settings.address}</div>}
              {settings.phone && <div className="font-mono text-[10px] text-slate-600">Tel: {settings.phone}</div>}
              {settings.taxId && (
                <div className="font-mono text-[10px] font-bold text-slate-800">
                  VAT: {settings.taxId}
                </div>
              )}
              <div className="mt-2 inline-block rounded-md bg-slate-900 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-white">
                {isB2B ? 'TAX INVOICE · فاتورة ضريبية' : 'SIMPLIFIED TAX INVOICE · فاتورة مبسطة'}
              </div>
            </div>

            {/* Metadata */}
            <div className="border-b border-dashed border-slate-300 py-2 text-[10px] space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isRtl ? 'رقم الفاتورة:' : 'Invoice #:'}</span>
                <span className="font-mono font-extrabold">{bill.receiptNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isRtl ? 'التاريخ:' : 'Date:'}</span>
                <span className="font-mono font-semibold">{bill.createdAt.replace('T', ' ').slice(0, 16)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isRtl ? 'العميل:' : 'Customer:'}</span>
                <span className="truncate font-bold">{bill.customerName}</span>
              </div>
              {bill.customerVatNumber && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isRtl ? 'ضريبي العميل:' : 'Cust VAT:'}</span>
                  <span className="font-mono font-semibold">{bill.customerVatNumber}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isRtl ? 'الدفع:' : 'Payment:'}</span>
                <span className="font-bold">{bill.paymentMethod}</span>
              </div>
            </div>

            {/* Items */}
            <div className="border-b-2 border-dashed border-slate-300 py-2">
              <div className="mb-1.5 grid grid-cols-[1fr_auto_auto] gap-2 border-b border-slate-200 pb-1 text-[9px] font-extrabold uppercase text-slate-500">
                <span>{isRtl ? 'الصنف' : 'Item'}</span>
                <span className="text-center">{isRtl ? 'كمية' : 'Qty'}</span>
                <span className="text-end">{isRtl ? 'إجمالي' : 'Total'}</span>
              </div>
              <div className="space-y-1.5">
                {bill.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_auto_auto] items-start gap-1.5">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 leading-snug">{item.name}</div>
                      {item.nameAr && (
                        <div dir="rtl" className="text-[10px] text-slate-600 leading-snug">
                          {item.nameAr}
                        </div>
                      )}
                      <div className="font-mono text-[9px] text-slate-500">
                        @ {item.unitPrice.toFixed(dec)}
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
            <div className="py-2 space-y-1">
              <div className="flex justify-between text-slate-600">
                <span>{isRtl ? 'قبل الضريبة' : 'Subtotal'}</span>
                <span className="font-mono font-semibold tabular-nums">{c} {bill.subtotalExclTax.toFixed(dec)}</span>
              </div>
              {bill.discountAmount > 0 && (
                <div className="flex justify-between text-red-700">
                  <span>{isRtl ? 'الخصم' : 'Discount'}</span>
                  <span className="font-mono font-semibold tabular-nums">-{c} {bill.discountAmount.toFixed(dec)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-700">
                <span>VAT ({settings.taxRate ?? 15}%)</span>
                <span className="font-mono font-semibold tabular-nums">{c} {bill.taxAmount.toFixed(dec)}</span>
              </div>
              <div className="mt-1 flex justify-between border-t-2 border-slate-900 pt-1.5 text-sm font-black text-slate-950">
                <span>{isRtl ? 'الإجمالي' : 'GRAND TOTAL'}</span>
                <span className="font-mono tabular-nums">{c} {bill.total.toFixed(dec)}</span>
              </div>
            </div>

            {bill.signatureDataUrl && (
              <div className="mt-2 flex flex-col items-center border-t border-dashed border-slate-300 pt-2">
                <span className="text-[9px] font-bold uppercase text-slate-500">
                  {isRtl ? 'توقيع العميل (POD)' : 'Customer Signature (POD)'}
                </span>
                <img src={bill.signatureDataUrl} alt="POD Signature" className="mt-1 h-14 max-w-[190px] object-contain" />
              </div>
            )}

            {qrUrl && (
              <div className="mt-2 flex flex-col items-center border-t border-dashed border-slate-300 pt-2.5">
                <img src={qrUrl} alt="ZATCA QR Code" className={template === '58mm' ? 'h-24 w-24' : 'h-28 w-28'} />
                <span className="mt-1 text-[9px] font-semibold text-slate-500">ZATCA E-Invoice QR</span>
              </div>
            )}

            {(settings.receiptFooter || settings.receiptFooterAr) && (
              <div className="mt-2.5 border-t border-dashed border-slate-300 pt-2 text-center text-[10px] text-slate-600 space-y-0.5">
                {settings.receiptFooter && <div>{settings.receiptFooter}</div>}
                {settings.receiptFooterAr && <div dir="rtl">{settings.receiptFooterAr}</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
