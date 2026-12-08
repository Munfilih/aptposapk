import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Banknote,
  CreditCard,
  Download,
  FileText,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { MobileBillPreviewModal, type MobileBillPreviewData } from './MobileBillPreviewModal';
import type { CashbookEntry, Customer, Product, Sale, StoreSettings, UserSession } from '../../types/pos';
import { exportStandaloneDatabaseBackup } from '../../standalone/androidShareExport';

interface MobileVanDashboardProps {
  sales: Sale[];
  products: Product[];
  customers: Customer[];
  cashbookEntries: CashbookEntry[];
  settings: StoreSettings;
  currentUser: UserSession | null;
  onStartNewSale: () => void;
  onOpenCustomers: () => void;
  onOpenInventory: () => void;
  onOpenSalesHistory: () => void;
  onRefreshAll: () => Promise<void>;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MobileVanDashboard: React.FC<MobileVanDashboardProps> = ({
  sales,
  products,
  customers,
  cashbookEntries,
  settings,
  currentUser,
  onStartNewSale,
  onOpenCustomers,
  onOpenInventory,
  onOpenSalesHistory,
  onRefreshAll,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;
  const [backingUp, setBackingUp] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [previewBill, setPreviewBill] = useState<MobileBillPreviewData | null>(null);

  const today = getTodayIsoDate();

  const stats = useMemo(() => {
    const todaySales = sales.filter((s) => {
      const d = (s.invoiceDate || s.createdAt || '').slice(0, 10);
      return d === today;
    });

    let totalSales = 0;
    let cashSales = 0;
    let cardSales = 0;
    let creditSales = 0;

    for (const s of todaySales) {
      totalSales += Number(s.total || 0);
      const pm = (s.paymentMethod || '').toLowerCase();
      if (pm === 'cash') cashSales += Number(s.total || 0);
      else if (pm === 'card' || pm === 'mada') cardSales += Number(s.total || 0);
      else if (pm === 'credit') creditSales += Number(s.total || 0);
      else if (pm === 'split') {
        const splitCash = Number((s as Sale & { cashAmount?: number }).cashAmount ?? s.amountTendered ?? 0);
        const splitCard = Number((s as Sale & { cardAmount?: number }).cardAmount ?? Math.max(0, Number(s.total || 0) - splitCash));
        cashSales += splitCash;
        cardSales += splitCard;
      } else {
        creditSales += Number(s.total || 0);
      }
    }

    const todayCollections = cashbookEntries
      .filter((e) => e.direction === 'IN' && (e.entryDate || e.createdAt || '').slice(0, 10) === today)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const lowStockCount = products.filter(
      (p) => Number(p.stock ?? 0) <= Number(p.reorderLevel ?? 5)
    ).length;

    return {
      invoiceCount: todaySales.length,
      totalSales,
      cashSales,
      cardSales,
      creditSales,
      todayCollections,
      lowStockCount,
    };
  }, [sales, cashbookEntries, products, today]);

  const recentSales = useMemo(() => sales.slice(0, 6), [sales]);

  const handleBackup = async () => {
    setBackingUp(true);
    setBackupNotice(null);
    try {
      await exportStandaloneDatabaseBackup();
      setBackupNotice(isRtl ? 'تم تصدير النسخة الاحتياطية بنجاح' : 'Backup ready to share!');
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setBackingUp(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const storeTitle = isRtl
    ? settings.storeNameAr || settings.storeName || 'aptPOS VanSales'
    : settings.storeName || 'aptPOS VanSales';

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100/90 px-3.5 pb-6 pt-3 space-y-4">
      {/* Hero Summary Card */}
      <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-slate-900 via-blue-950 to-blue-900 p-4 text-white shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-blue-200/90">
              {isRtl ? 'مرحباً' : 'Welcome back'}, {currentUser?.displayName || currentUser?.username || 'Driver'}
            </div>
            <h1 className="mt-0.5 truncate text-lg font-extrabold tracking-tight">
              {storeTitle}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            aria-label={isRtl ? 'تحديث' : 'Refresh'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="mt-4 flex items-end justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-200/80">
              {isRtl ? 'مبيعات اليوم' : "Today's Van Sales"}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-black tracking-tight tabular-nums">
              {c} {stats.totalSales.toFixed(dec)}
            </div>
          </div>
          <div className="rounded-2xl bg-white/12 px-3 py-1.5 text-end backdrop-blur-xs">
            <div className="font-mono text-sm font-extrabold tabular-nums">{stats.invoiceCount}</div>
            <div className="text-[10px] text-blue-200">
              {isRtl ? 'فواتير اليوم' : 'Invoices'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onStartNewSale}
          className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white text-sm font-extrabold text-blue-900 shadow-sm transition-transform active:scale-[0.98]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>{isRtl ? 'فاتورة مبيعات جديدة' : 'Create New Van Sale'}</span>
        </button>
      </div>

      {/* 2x2 KPI Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70">
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Banknote className="h-4.5 w-4.5" />
            </span>
            <span className="text-[10px] font-bold uppercase text-emerald-700">
              {isRtl ? 'نقدي' : 'Cash'}
            </span>
          </div>
          <div className="mt-2.5 font-mono text-base font-extrabold tabular-nums text-slate-900">
            {c} {stats.cashSales.toFixed(dec)}
          </div>
          <div className="text-[11px] text-slate-500">
            {isRtl ? 'مبيعات نقدية' : 'Cash sales today'}
          </div>
        </div>

        <div className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70">
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-blue-700">
              <CreditCard className="h-4.5 w-4.5" />
            </span>
            <span className="text-[10px] font-bold uppercase text-blue-700">
              {isRtl ? 'مدى' : 'Mada'}
            </span>
          </div>
          <div className="mt-2.5 font-mono text-base font-extrabold tabular-nums text-slate-900">
            {c} {stats.cardSales.toFixed(dec)}
          </div>
          <div className="text-[11px] text-slate-500">
            {isRtl ? 'مبيعات الشبكة' : 'Card / Mada sales'}
          </div>
        </div>

        <div className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70">
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <FileText className="h-4.5 w-4.5" />
            </span>
            <span className="text-[10px] font-bold uppercase text-amber-700">
              {isRtl ? 'آجل' : 'Credit'}
            </span>
          </div>
          <div className="mt-2.5 font-mono text-base font-extrabold tabular-nums text-slate-900">
            {c} {stats.creditSales.toFixed(dec)}
          </div>
          <div className="text-[11px] text-slate-500">
            {isRtl ? 'مبيعات آجلة' : 'Credit (Ajil) today'}
          </div>
        </div>

        <div className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70">
          <div className="flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-violet-700">
              <Wallet className="h-4.5 w-4.5" />
            </span>
            <span className="text-[10px] font-bold uppercase text-violet-700">
              {isRtl ? 'تحصيل' : 'Receipts'}
            </span>
          </div>
          <div className="mt-2.5 font-mono text-base font-extrabold tabular-nums text-slate-900">
            {c} {stats.todayCollections.toFixed(dec)}
          </div>
          <div className="text-[11px] text-slate-500">
            {isRtl ? 'سندات القبض اليوم' : 'Cash collected today'}
          </div>
        </div>
      </div>

      {/* Quick Van Actions */}
      <section className="space-y-2">
        <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500">
          {isRtl ? 'إجراءات سريعة' : 'Quick Actions'}
        </h2>
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onStartNewSale}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 text-center shadow-2xs ring-1 ring-slate-200/70 active:scale-95 transition-transform"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 text-blue-700">
              <ShoppingBag className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">
              {isRtl ? 'بيع جديد' : 'New Sale'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenCustomers}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 text-center shadow-2xs ring-1 ring-slate-200/70 active:scale-95 transition-transform"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Users className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">
              {isRtl ? `العملاء (${customers.length})` : `Shops (${customers.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenInventory}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 text-center shadow-2xs ring-1 ring-slate-200/70 active:scale-95 transition-transform"
          >
            <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <Package className="h-5 w-5" />
              {stats.lowStockCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                  {stats.lowStockCount}
                </span>
              )}
            </span>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">
              {isRtl ? 'المخزون' : 'Van Stock'}
            </span>
          </button>

          <button
            type="button"
            disabled={backingUp}
            onClick={() => void handleBackup()}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 text-center shadow-2xs ring-1 ring-slate-200/70 active:scale-95 transition-transform disabled:opacity-60"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-100 text-violet-700">
              <Download className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">
              {backingUp ? '...' : isRtl ? 'نسخ احتياطي' : 'Backup'}
            </span>
          </button>
        </div>
        {backupNotice && (
          <div className="rounded-2xl bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 ring-1 ring-blue-200">
            {backupNotice}
          </div>
        )}
      </section>

      {/* Recent Invoices */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {isRtl ? 'أحدث الفواتير' : 'Recent Invoices'}
          </h2>
          <button
            type="button"
            onClick={onOpenSalesHistory}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-blue-700"
          >
            <span>{isRtl ? 'عرض الكل' : 'View All'}</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentSales.length === 0 ? (
          <div className="rounded-[22px] bg-white p-6 text-center shadow-2xs ring-1 ring-slate-200/70">
            <Receipt className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-xs font-semibold text-slate-500">
              {isRtl ? 'لا توجد فواتير مبيعات بعد' : 'No sales recorded yet today'}
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-[22px] bg-white shadow-2xs ring-1 ring-slate-200/70 divide-y divide-slate-100">
            {recentSales.map((sale) => {
              const pm = (sale.paymentMethod || 'Cash').toLowerCase();
              const badgeCls =
                pm === 'credit'
                  ? 'bg-amber-100 text-amber-800'
                  : pm === 'card' || pm === 'mada'
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-emerald-100 text-emerald-800';
              return (
                <button
                  key={sale.id}
                  type="button"
                  onClick={() => {
                    const cust = customers.find((entry) => entry.name.trim() === (sale.customerName || '').trim());
                    setPreviewBill({
                      receiptNumber: sale.receiptNumber,
                      createdAt: sale.createdAt || sale.invoiceDate || new Date().toISOString(),
                      customerName: sale.customerName || (isRtl ? 'عميل نقدي' : 'Walk-in Customer'),
                      customerVatNumber: cust?.vatNumber,
                      paymentMethod: sale.paymentMethod || 'Cash',
                      cashierName: sale.cashierName || currentUser?.displayName || 'Van Sales',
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
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start active:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-slate-900">
                        {sale.receiptNumber}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                        {sale.paymentMethod || 'Cash'}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">
                      {sale.customerName || (isRtl ? 'عميل نقدي' : 'Walk-in Customer')}
                    </div>
                  </div>
                  <div className="shrink-0 text-end">
                    <div className="font-mono text-sm font-extrabold tabular-nums text-slate-900">
                      {c} {Number(sale.total || 0).toFixed(dec)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {(sale.createdAt || '').slice(11, 16) || (sale.invoiceDate || '').slice(0, 10)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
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
