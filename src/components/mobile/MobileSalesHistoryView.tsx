import React, { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import {
  Eye,
  Receipt,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { MobileBillPreviewModal, type MobileBillPreviewData } from './MobileBillPreviewModal';
import type { Customer, Sale, StoreSettings } from '../../types/pos';

interface MobileSalesHistoryViewProps {
  sales: Sale[];
  customers: Customer[];
  settings: StoreSettings;
  onRefreshAll: () => Promise<void>;
}

type DateFilter = 'today' | '7d' | 'month' | 'all';
type PaymentFilter = 'all' | 'cash' | 'card' | 'credit';

function localDateKey(iso?: string): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export const MobileSalesHistoryView: React.FC<MobileSalesHistoryViewProps> = ({
  sales,
  customers,
  settings,
  onRefreshAll,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;

  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [previewBill, setPreviewBill] = useState<MobileBillPreviewData | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteSale, setConfirmDeleteSale] = useState<Sale | null>(null);

  const todayKey = getTodayKey();

  const filteredSales = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const monthPrefix = todayKey.slice(0, 7);

    return sales.filter((s) => {
      const d = localDateKey(s.invoiceDate || s.createdAt);
      if (dateFilter === 'today' && d !== todayKey) return false;
      if (dateFilter === '7d' && d < sevenDaysAgo) return false;
      if (dateFilter === 'month' && !d.startsWith(monthPrefix)) return false;

      const pm = (s.paymentMethod || 'Cash').toLowerCase();
      if (paymentFilter === 'cash' && pm !== 'cash') return false;
      if (paymentFilter === 'card' && pm !== 'card' && pm !== 'mada') return false;
      if (paymentFilter === 'credit' && pm !== 'credit') return false;

      if (!q) return true;
      return (
        (s.receiptNumber || '').toLowerCase().includes(q) ||
        (s.customerName || '').toLowerCase().includes(q) ||
        (s.items || []).some(
          (it) =>
            (it.productName || '').toLowerCase().includes(q) ||
            (it.nameAr || '').toLowerCase().includes(q)
        )
      );
    });
  }, [sales, query, dateFilter, paymentFilter, todayKey]);

  const summary = useMemo(() => {
    let total = 0;
    let vat = 0;
    for (const s of filteredSales) {
      total += Number(s.total || 0);
      vat += Number(s.taxAmount || 0);
    }
    return { count: filteredSales.length, total, vat };
  }, [filteredSales]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, { dateKey: string; total: number; items: Sale[] }>();
    for (const s of filteredSales) {
      const key = localDateKey(s.invoiceDate || s.createdAt) || 'Unknown';
      const existing = groups.get(key);
      if (existing) {
        existing.total += Number(s.total || 0);
        existing.items.push(s);
      } else {
        groups.set(key, { dateKey: key, total: Number(s.total || 0), items: [s] });
      }
    }
    return Array.from(groups.values());
  }, [filteredSales]);

  const openPreview = (sale: Sale) => {
    const cust = customers.find((entry) => entry.name.trim() === (sale.customerName || '').trim());
    setPreviewBill({
      receiptNumber: sale.receiptNumber,
      createdAt: sale.createdAt || sale.invoiceDate || new Date().toISOString(),
      customerName: sale.customerName || (isRtl ? 'عميل نقدي' : 'Walk-in Customer'),
      customerVatNumber: cust?.vatNumber,
      paymentMethod: sale.paymentMethod || 'Cash',
      cashierName: sale.cashierName || 'Van Sales',
      items: (sale.items || []).map((it) => ({
        name: it.productName,
        nameAr: it.nameAr,
        quantity: it.quantity,
        unitName: it.unitName,
        unitPrice: it.unitPrice,
        lineTotal: Number(it.lineTotal || it.unitPrice * it.quantity),
      })),
      subtotalExclTax: Number(
        Math.max(0, Number(sale.total || 0) - Number(sale.taxAmount || 0)).toFixed(dec)
      ),
      discountAmount: Number(sale.discountAmount || 0),
      taxAmount: Number(sale.taxAmount || 0),
      total: Number(sale.total || 0),
    });
  };

  const shareSale = async (sale: Sale) => {
    const text = [
      `${settings.storeName}${settings.storeNameAr ? ` / ${settings.storeNameAr}` : ''}`,
      settings.taxId ? `VAT: ${settings.taxId}` : '',
      `Invoice: ${sale.receiptNumber}`,
      `Date: ${(sale.createdAt || sale.invoiceDate || '').replace('T', ' ').slice(0, 16)}`,
      `Customer: ${sale.customerName}`,
      `Payment: ${sale.paymentMethod}`,
      '------------------------',
      ...(sale.items || []).map(
        (it) => `${it.productName} x${it.quantity} = ${c} ${Number(it.lineTotal || it.unitPrice * it.quantity).toFixed(dec)}`
      ),
      '------------------------',
      `VAT: ${c} ${Number(sale.taxAmount || 0).toFixed(dec)}`,
      `TOTAL: ${c} ${Number(sale.total || 0).toFixed(dec)}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (Capacitor.isNativePlatform()) {
      await Share.share({
        title: `Invoice ${sale.receiptNumber}`,
        text,
        dialogTitle: `Share Invoice ${sale.receiptNumber}`,
      });
    } else if (navigator.share) {
      await navigator.share({ title: `Invoice ${sale.receiptNumber}`, text }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(text);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteSale || deletingId !== null) return;
    setDeletingId(confirmDeleteSale.id);
    try {
      const res = await fetch(`/api/sales/${confirmDeleteSale.id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteSale(null);
        await onRefreshAll();
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-100/90">
      {/* Top Summary & Filters */}
      <div className="shrink-0 bg-white px-3.5 pt-3 pb-2.5 border-b border-slate-200/80 space-y-2.5">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-slate-50 px-2.5 py-2 ring-1 ring-slate-200/70">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              {isRtl ? 'الفواتير' : 'Invoices'}
            </div>
            <div className="font-mono text-base font-black text-slate-900">{summary.count}</div>
          </div>
          <div className="rounded-2xl bg-blue-50 px-2.5 py-2 ring-1 ring-blue-200/70">
            <div className="text-[10px] font-bold uppercase text-blue-700">
              {isRtl ? 'الإجمالي' : 'Total'}
            </div>
            <div className="truncate font-mono text-sm font-black text-blue-900 tabular-nums">
              {c} {summary.total.toFixed(dec)}
            </div>
          </div>
          <div className="rounded-2xl bg-emerald-50 px-2.5 py-2 ring-1 ring-emerald-200/70">
            <div className="text-[10px] font-bold uppercase text-emerald-700">
              {isRtl ? 'الضريبة' : 'VAT'}
            </div>
            <div className="truncate font-mono text-sm font-black text-emerald-900 tabular-nums">
              {c} {summary.vat.toFixed(dec)}
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search
            className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
              isRtl ? 'right-3.5' : 'left-3.5'
            }`}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isRtl ? 'ابحث برقم الفاتورة أو العميل أو الصنف...' : 'Search invoice #, shop, or item...'}
            className={`h-10 w-full rounded-full border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none ${
              isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>

        {/* Date Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'today' as DateFilter, label: isRtl ? 'اليوم' : 'Today' },
              { id: '7d' as DateFilter, label: isRtl ? '7 أيام' : '7 Days' },
              { id: 'month' as DateFilter, label: isRtl ? 'هذا الشهر' : 'This Month' },
              { id: 'all' as DateFilter, label: isRtl ? 'الكل' : 'All Dates' },
            ] as const
          ).map((df) => (
            <button
              key={df.id}
              type="button"
              onClick={() => setDateFilter(df.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
                dateFilter === df.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {df.label}
            </button>
          ))}
        </div>

        {/* Payment Method Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all' as PaymentFilter, label: isRtl ? 'كل الدفع' : 'All Payments' },
              { id: 'cash' as PaymentFilter, label: isRtl ? 'نقدي' : 'Cash' },
              { id: 'card' as PaymentFilter, label: isRtl ? 'مدى' : 'Mada / Card' },
              { id: 'credit' as PaymentFilter, label: isRtl ? 'آجل' : 'Credit' },
            ] as const
          ).map((pf) => (
            <button
              key={pf.id}
              type="button"
              onClick={() => setPaymentFilter(pf.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
                paymentFilter === pf.id
                  ? 'bg-blue-700 text-white'
                  : 'bg-blue-50/70 text-blue-800'
              }`}
            >
              {pf.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Invoice Cards */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-6 space-y-4">
        {groupedByDate.length === 0 ? (
          <div className="rounded-3xl bg-white p-8 text-center shadow-2xs ring-1 ring-slate-200/70">
            <Receipt className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">
              {isRtl ? 'لا توجد فواتير مطابقة' : 'No matching invoices'}
            </p>
          </div>
        ) : (
          groupedByDate.map((group) => (
            <section key={group.dateKey} className="space-y-2">
              <div className="flex items-center justify-between px-1.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  {group.dateKey === todayKey
                    ? isRtl
                      ? `اليوم · ${group.dateKey}`
                      : `Today · ${group.dateKey}`
                    : group.dateKey}
                </span>
                <span className="font-mono text-xs font-extrabold text-slate-700 tabular-nums">
                  {c} {group.total.toFixed(dec)}
                </span>
              </div>

              <div className="space-y-2">
                {group.items.map((sale) => {
                  const pm = (sale.paymentMethod || 'Cash').toLowerCase();
                  const badgeCls =
                    pm === 'credit'
                      ? 'bg-amber-100 text-amber-800'
                      : pm === 'card' || pm === 'mada'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-emerald-100 text-emerald-800';
                  const itemCount = (sale.items || []).reduce((sum, it) => sum + Number(it.quantity || 0), 0);

                  return (
                    <div
                      key={sale.id}
                      className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-2.5"
                    >
                      <div
                        onClick={() => openPreview(sale)}
                        className="flex items-start justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-black text-slate-900">
                              {sale.receiptNumber}
                            </span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                              {sale.paymentMethod || 'Cash'}
                            </span>
                          </div>
                          <div className="mt-1 truncate text-sm font-bold text-slate-800">
                            {sale.customerName || (isRtl ? 'عميل نقدي' : 'Walk-in Customer')}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {itemCount} {isRtl ? 'قطع' : 'items'} · {(sale.createdAt || '').slice(11, 16) || group.dateKey}
                          </div>
                        </div>
                        <div className="shrink-0 text-end">
                          <div className="font-mono text-base font-black text-blue-700 tabular-nums">
                            {c} {Number(sale.total || 0).toFixed(dec)}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            VAT {Number(sale.taxAmount || 0).toFixed(dec)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          onClick={() => openPreview(sale)}
                          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-50 text-xs font-bold text-blue-700 active:bg-blue-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{isRtl ? 'معاينة الفاتورة' : 'Preview Bill'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void shareSale(sale)}
                          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 text-xs font-bold text-emerald-700 active:bg-emerald-100"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          <span>{isRtl ? 'مشاركة' : 'Share'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSale(sale)}
                          aria-label={isRtl ? 'حذف الفاتورة' : 'Delete invoice'}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 active:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Delete Confirmation Bottom Sheet */}
      {confirmDeleteSale && (
        <div
          className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/60"
          onClick={() => !deletingId && setConfirmDeleteSale(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-[28px] bg-white p-5 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {isRtl ? 'حذف الفاتورة؟' : 'Delete Invoice?'}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {isRtl
                  ? `سيتم حذف الفاتورة ${confirmDeleteSale.receiptNumber} وإعادة الكمية إلى مخزون الفان.`
                  : `Invoice ${confirmDeleteSale.receiptNumber} (${c} ${Number(confirmDeleteSale.total || 0).toFixed(dec)}) will be deleted and stock restored.`}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteSale(null)}
                className="h-11 rounded-2xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={deletingId !== null}
                onClick={() => void handleConfirmDelete()}
                className="h-11 rounded-2xl bg-red-600 text-xs font-bold text-white active:bg-red-700 disabled:opacity-50"
              >
                {deletingId !== null ? '...' : isRtl ? 'تأكيد الحذف' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {previewBill && (
        <MobileBillPreviewModal
          bill={previewBill}
          settings={settings}
          onClose={() => setPreviewBill(null)}
        />
      )}
    </div>
  );
};
