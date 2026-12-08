import React, { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import {
  ArrowLeft,
  Banknote,
  CreditCard,
  Download,
  FileText,
  Fuel,
  Package,
  Plus,
  Share2,
  Wallet,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { exportStandaloneDatabaseBackup } from '../../standalone/androidShareExport';
import type {
  CashbookEntry,
  CreateCashbookEntryInput,
  Product,
  Sale,
  StoreSettings,
  UserSession,
} from '../../types/pos';

interface MobileVanClosingModalProps {
  sales: Sale[];
  products: Product[];
  cashbookEntries: CashbookEntry[];
  settings: StoreSettings;
  currentUser: UserSession | null;
  onCreateCashbookEntry: (input: Omit<CreateCashbookEntryInput, 'createdBy'>) => Promise<void>;
  onClose: () => void;
}

export const MobileVanClosingModal: React.FC<MobileVanClosingModalProps> = ({
  sales,
  products,
  cashbookEntries,
  settings,
  currentUser,
  onCreateCashbookEntry,
  onClose,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;
  const today = new Date().toISOString().slice(0, 10);

  const [expenseCategory, setExpenseCategory] = useState('Fuel');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseNote, setExpenseNote] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const closing = useMemo(() => {
    const todaySales = sales.filter((s) => (s.invoiceDate || s.createdAt || '').slice(0, 10) === today);
    let cashSales = 0;
    let cardSales = 0;
    let creditSales = 0;
    let totalSales = 0;

    for (const s of todaySales) {
      totalSales += Number(s.total || 0);
      const pm = (s.paymentMethod || '').toLowerCase();
      if (pm === 'cash') cashSales += Number(s.total || 0);
      else if (pm === 'card' || pm === 'mada') cardSales += Number(s.total || 0);
      else if (pm === 'credit') creditSales += Number(s.total || 0);
      else {
        const spCash = Number((s as Sale & { cashAmount?: number }).cashAmount ?? s.amountTendered ?? 0);
        cashSales += spCash;
        cardSales += Math.max(0, Number(s.total || 0) - spCash);
      }
    }

    const todayIn = cashbookEntries.filter(
      (e) => e.direction === 'IN' && (e.entryDate || e.createdAt || '').slice(0, 10) === today
    );
    const cashCollections = todayIn
      .filter((e) => (e.paymentType || 'CASH') === 'CASH')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const bankCollections = todayIn
      .filter((e) => e.paymentType === 'BANK')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const todayExpensesList = cashbookEntries.filter(
      (e) => e.direction === 'OUT' && (e.entryDate || e.createdAt || '').slice(0, 10) === today
    );
    const totalExpenses = todayExpensesList.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const netCashToHandOver = Math.max(0, cashSales + cashCollections - totalExpenses);

    const remainingStockUnits = products.reduce((sum, p) => sum + Math.max(0, Number(p.stock || 0)), 0);
    const remainingStockValue = products.reduce(
      (sum, p) => sum + Math.max(0, Number(p.stock || 0)) * Number(p.retailPrice || 0),
      0
    );

    return {
      invoiceCount: todaySales.length,
      totalSales,
      cashSales,
      cardSales,
      creditSales,
      cashCollections,
      bankCollections,
      totalExpenses,
      todayExpensesList,
      netCashToHandOver,
      remainingStockUnits,
      remainingStockValue,
    };
  }, [sales, cashbookEntries, products, today]);

  const handleAddExpense = async () => {
    const amt = Number(expenseAmount);
    if (!Number.isFinite(amt) || amt <= 0 || savingExpense) return;
    setSavingExpense(true);
    setStatusMsg(null);
    try {
      await onCreateCashbookEntry({
        entryDate: today,
        direction: 'OUT',
        category: `Van Expense - ${expenseCategory}`,
        paymentType: 'CASH',
        accountName: 'Van Expenses',
        description: expenseNote.trim() || `${expenseCategory} expense`,
        amount: Number(amt.toFixed(dec)),
        reference: `VAN-EXP-${Date.now().toString().slice(-4)}`,
      });
      setExpenseAmount('');
      setExpenseNote('');
      setStatusMsg(isRtl ? 'تم تسجيل مصروف الفان بنجاح.' : 'Van expense recorded.');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleShareClosingSummary = async () => {
    const report = [
      `END-OF-DAY VAN CLOSING · ${today}`,
      `Store: ${settings.storeName}`,
      `Driver: ${currentUser?.displayName || currentUser?.username || 'Van Sales'}`,
      '==============================',
      `Invoices Today: ${closing.invoiceCount}`,
      `Total Sales: ${c} ${closing.totalSales.toFixed(dec)}`,
      `  • Cash Sales: ${c} ${closing.cashSales.toFixed(dec)}`,
      `  • Mada / Card: ${c} ${closing.cardSales.toFixed(dec)}`,
      `  • Credit (Ajil): ${c} ${closing.creditSales.toFixed(dec)}`,
      `Cash Collections: ${c} ${closing.cashCollections.toFixed(dec)}`,
      `Bank Collections: ${c} ${closing.bankCollections.toFixed(dec)}`,
      `Van Expenses: -${c} ${closing.totalExpenses.toFixed(dec)}`,
      '------------------------------',
      `NET CASH TO HAND OVER: ${c} ${closing.netCashToHandOver.toFixed(dec)}`,
      '------------------------------',
      `Remaining Van Stock: ${closing.remainingStockUnits} units (${c} ${closing.remainingStockValue.toFixed(dec)})`,
    ].join('\n');

    if (Capacitor.isNativePlatform()) {
      await Share.share({
        title: `Van Closing ${today}`,
        text: report,
        dialogTitle: 'Share End-of-Day Closing Report',
      });
    } else if (navigator.share) {
      await navigator.share({ title: `Van Closing ${today}`, text: report }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(report);
      setStatusMsg(isRtl ? 'تم نسخ التقرير للحافظة.' : 'Closing report copied to clipboard.');
    }
  };

  return (
    <div className="fixed inset-0 z-[150] flex flex-col bg-slate-100">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 shadow-2xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-slate-100"
          >
            <ArrowLeft className={`h-5 w-5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              {isRtl ? 'إغلاق الفان اليومي' : 'End-of-Day Van Closing'}
            </h2>
            <p className="font-mono text-[10px] text-slate-500">{today}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleShareClosingSummary()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 text-xs font-bold text-white active:bg-emerald-700"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span>{isRtl ? 'مشاركة التقرير' : 'Share Report'}</span>
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* Net Cash Handover Hero */}
        <div className="rounded-[24px] bg-gradient-to-br from-emerald-700 to-emerald-900 p-4 text-white shadow-md">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-100">
            {isRtl ? 'صافي النقد للتسليم للإدارة' : 'Net Cash to Hand Over'}
          </div>
          <div className="mt-1 font-mono text-3xl font-black tabular-nums">
            {c} {closing.netCashToHandOver.toFixed(dec)}
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-emerald-100">
            <span>{isRtl ? 'نقد المبيعات:' : 'Cash Sales:'} {closing.cashSales.toFixed(dec)}</span>
            <span>+</span>
            <span>{isRtl ? 'تحصيل:' : 'Receipts:'} {closing.cashCollections.toFixed(dec)}</span>
            <span>−</span>
            <span>{isRtl ? 'مصروفات:' : 'Expenses:'} {closing.totalExpenses.toFixed(dec)}</span>
          </div>
        </div>

        {/* Breakdown Cards */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200/70">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700">
              <CreditCard className="h-3.5 w-3.5" />
              <span>{isRtl ? 'مدى / شبكة' : 'Mada / Card'}</span>
            </div>
            <div className="mt-1 font-mono text-base font-black text-slate-900">
              {c} {closing.cardSales.toFixed(dec)}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200/70">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700">
              <FileText className="h-3.5 w-3.5" />
              <span>{isRtl ? 'مبيعات آجلة' : 'Credit Sales'}</span>
            </div>
            <div className="mt-1 font-mono text-base font-black text-slate-900">
              {c} {closing.creditSales.toFixed(dec)}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200/70">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-violet-700">
              <Wallet className="h-3.5 w-3.5" />
              <span>{isRtl ? 'تحويلات بنكية' : 'Bank Receipts'}</span>
            </div>
            <div className="mt-1 font-mono text-base font-black text-slate-900">
              {c} {closing.bankCollections.toFixed(dec)}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200/70">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
              <Package className="h-3.5 w-3.5" />
              <span>{isRtl ? 'المخزون المتبقي' : 'Closing Stock'}</span>
            </div>
            <div className="mt-1 font-mono text-base font-black text-slate-900">
              {closing.remainingStockUnits} {isRtl ? 'قطعة' : 'pcs'}
            </div>
          </div>
        </div>

        {/* Log Van Expense */}
        <section className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
            <Fuel className="h-4 w-4 text-red-600" />
            <span>{isRtl ? 'تسجيل مصروفات الفان (وقود / طعام / مواقف)' : 'Log Van Expense (Fuel / Food / Toll)'}</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['Fuel', 'Food', 'Parking', 'Maintenance', 'Other'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setExpenseCategory(cat)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  expenseCategory === cat ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[120px_1fr] gap-2">
            <input
              type="number"
              step="0.01"
              value={expenseAmount}
              onChange={(e) => setExpenseAmount(e.target.value)}
              placeholder={`${c} 0.00`}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm font-bold text-slate-900"
            />
            <input
              type="text"
              value={expenseNote}
              onChange={(e) => setExpenseNote(e.target.value)}
              placeholder={isRtl ? 'ملاحظة (اختياري)' : 'Note (optional)'}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
            />
          </div>

          <button
            type="button"
            disabled={savingExpense || !expenseAmount}
            onClick={() => void handleAddExpense()}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-red-600 text-xs font-bold text-white active:bg-red-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{savingExpense ? '...' : isRtl ? 'إضافة المصروف' : 'Add Expense'}</span>
          </button>

          {closing.todayExpensesList.length > 0 && (
            <div className="border-t border-slate-100 pt-2 space-y-1">
              {closing.todayExpensesList.map((exp) => (
                <div key={exp.id} className="flex justify-between text-xs">
                  <span className="truncate text-slate-600">{exp.description || exp.category}</span>
                  <span className="font-mono font-bold text-red-700">
                    -{c} {Number(exp.amount || 0).toFixed(dec)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {statusMsg && (
          <div className="rounded-2xl bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-800 ring-1 ring-blue-200">
            {statusMsg}
          </div>
        )}

        {/* Export Backup */}
        <button
          type="button"
          onClick={() => void exportStandaloneDatabaseBackup()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 text-sm font-extrabold text-white shadow-sm active:bg-slate-800"
        >
          <Download className="h-4 w-4" />
          <span>{isRtl ? 'تصدير نسخة قاعدة البيانات للإدارة' : 'Export & Share SQLite Backup'}</span>
        </button>
      </div>
    </div>
  );
};
