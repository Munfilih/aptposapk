import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { MobileBarcodeScannerModal } from './MobileBarcodeScannerModal';
import type {
  Product,
  PurchaseEntry,
  StoreSettings,
  Vendor,
} from '../../types/pos';

interface MobilePurchaseLine {
  product: Product;
  quantity: number;
  unitCost: number;
}

interface MobilePurchasesViewProps {
  products: Product[];
  purchases: PurchaseEntry[];
  vendors: Vendor[];
  settings: StoreSettings;
  onRefreshAll: () => Promise<void>;
}

export const MobilePurchasesView: React.FC<MobilePurchasesViewProps> = ({
  products,
  purchases,
  vendors,
  settings,
  onRefreshAll,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;
  const today = new Date().toISOString().slice(0, 10);

  const [activeTab, setActiveTab] = useState<'new' | 'history'>('new');

  // New purchase form state
  const [selectedVendorId, setSelectedVendorId] = useState<number | null>(vendors[0]?.id ?? null);
  const [vendorSheetOpen, setVendorSheetOpen] = useState(false);
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [creatingVendor, setCreatingVendor] = useState(false);

  const [invoiceNumber, setInvoiceNumber] = useState(() => `PO-${Date.now().toString().slice(-6)}`);
  const [receivedDate, setReceivedDate] = useState(today);
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'PARTIAL' | 'PENDING'>('PAID');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [includeVat, setIncludeVat] = useState(true);
  const [notes, setNotes] = useState('');

  const [productQuery, setProductQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lines, setLines] = useState<MobilePurchaseLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // History state
  const [historyQuery, setHistoryQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<PurchaseEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) || vendors[0] || null,
    [vendors, selectedVendorId]
  );

  const purchaseableProducts = useMemo(
    () => products.filter((p) => p.showInPurchase !== false),
    [products]
  );

  const matchingProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return [];
    return purchaseableProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.nameAr || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [purchaseableProducts, productQuery]);

  const addProductLine = (prod: Product) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product.id === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { product: prod, quantity: 1, unitCost: Number(prod.costPrice || 0) }];
    });
    setProductQuery('');
    setSuccessMsg(null);
  };

  const totals = useMemo(() => {
    const subtotal = lines.reduce((sum, l) => sum + l.quantity * l.unitCost, 0);
    const vatRate = includeVat ? Number(settings.taxRate ?? 15) : 0;
    const taxAmount = Number(((subtotal * vatRate) / 100).toFixed(dec));
    const total = Number((subtotal + taxAmount).toFixed(dec));
    return { subtotal: Number(subtotal.toFixed(dec)), taxAmount, total };
  }, [lines, includeVat, settings.taxRate, dec]);

  const handleQuickCreateVendor = async () => {
    if (!newVendorName.trim() || creatingVendor) return;
    setCreatingVendor(true);
    try {
      const res = await fetch('/api/vendors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newVendorName.trim(),
          phone: newVendorPhone.trim(),
        }),
      });
      const body = await res.json();
      if (res.ok && body?.id) {
        setSelectedVendorId(Number(body.id));
        setNewVendorName('');
        setNewVendorPhone('');
        setVendorSheetOpen(false);
        await onRefreshAll();
      }
    } finally {
      setCreatingVendor(false);
    }
  };

  const handleSavePurchase = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!selectedVendor) {
      setErrorMsg(isRtl ? 'يرجى اختيار مورد أولاً.' : 'Please select or create a vendor first.');
      setVendorSheetOpen(true);
      return;
    }
    if (lines.length === 0) {
      setErrorMsg(isRtl ? 'أضف منتجاً واحداً على الأقل.' : 'Add at least one product to the purchase.');
      return;
    }
    setSaving(true);
    try {
      const paidAmt =
        paymentStatus === 'PAID'
          ? totals.total
          : paymentStatus === 'PARTIAL'
            ? Math.max(0, Math.min(totals.total, Number(paidAmountInput) || 0))
            : 0;

      const res = await fetch('/api/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber: invoiceNumber.trim() || `PO-${Date.now().toString().slice(-6)}`,
          vendorId: selectedVendor.id,
          receivedDate,
          taxAmount: totals.taxAmount,
          shippingCost: 0,
          paymentStatus,
          paidAmount: paidAmt,
          notes: notes.trim(),
          updateCostPrices: true,
          items: lines.map((l) => ({
            productId: l.product.id,
            quantity: l.quantity,
            unitCost: l.unitCost,
          })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not save purchase');

      setLines([]);
      setInvoiceNumber(`PO-${Date.now().toString().slice(-6)}`);
      setPaidAmountInput('');
      setNotes('');
      setSuccessMsg(
        isRtl
          ? 'تم حفظ فاتورة المشتريات وتحديث مخزون الفان بنجاح!'
          : 'Purchase saved and van stock updated!'
      );
      await onRefreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save purchase');
    } finally {
      setSaving(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return purchases;
    return purchases.filter(
      (p) =>
        (p.invoiceNumber || '').toLowerCase().includes(q) ||
        (p.vendorName || '').toLowerCase().includes(q)
    );
  }, [purchases, historyQuery]);

  const historySummary = useMemo(() => {
    let total = 0;
    let paid = 0;
    for (const p of filteredHistory) {
      total += Number(p.total || 0);
      paid += Number(p.paidAmount || 0) + Number(p.cashbookSettledAmount || 0);
    }
    return { total, paid, due: Math.max(0, total - paid) };
  }, [filteredHistory]);

  const handleDeletePurchase = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/purchases/${confirmDelete.id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDelete(null);
        await onRefreshAll();
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-100/90">
      {/* Segmented Tab Switcher */}
      <div className="shrink-0 bg-white px-3.5 py-2.5 border-b border-slate-200/80">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('new')}
            className={`rounded-xl py-2 text-xs font-extrabold transition-colors ${
              activeTab === 'new' ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'فاتورة شراء / تحميل مخزون' : 'New Purchase / Load'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`rounded-xl py-2 text-xs font-extrabold transition-colors ${
              activeTab === 'history' ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? `السجل (${purchases.length})` : `History (${purchases.length})`}
          </button>
        </div>
      </div>

      {activeTab === 'new' ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-6 space-y-3">
            {errorMsg && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                {successMsg}
              </div>
            )}

            {/* Vendor & Invoice Card */}
            <div className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-2.5">
              <button
                type="button"
                onClick={() => setVendorSheetOpen(true)}
                className="flex w-full items-center gap-2.5 rounded-2xl bg-slate-100/90 px-3 py-2.5 text-start active:bg-slate-200/70"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Building2 className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-extrabold text-slate-900">
                    {selectedVendor
                      ? selectedVendor.name
                      : isRtl
                        ? 'اختر المورد / المستودع الرئيسي'
                        : 'Select Vendor / Warehouse'}
                  </span>
                  <span className="block truncate text-[10px] text-slate-500">
                    {selectedVendor?.phone || (isRtl ? 'اضغط لاختيار أو إضافة مورد' : 'Tap to choose or add vendor')}
                  </span>
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    {isRtl ? 'رقم الفاتورة' : 'Invoice #'}
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    {isRtl ? 'التاريخ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={receivedDate}
                    onChange={(e) => setReceivedDate(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-bold text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Product Search & Camera Scan */}
            <div className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search
                    className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                      isRtl ? 'right-3' : 'left-3'
                    }`}
                  />
                  <input
                    type="search"
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    placeholder={isRtl ? 'ابحث أو امسح باركود لإضافة صنف...' : 'Search or scan product to add...'}
                    className={`h-10 w-full rounded-full border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none ${
                      isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  aria-label="Scan barcode"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-700 text-white active:bg-blue-800"
                >
                  <ScanLine className="h-4.5 w-4.5" />
                </button>
              </div>

              {matchingProducts.length > 0 && (
                <div className="overflow-hidden rounded-2xl border border-slate-200 divide-y divide-slate-100">
                  {matchingProducts.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductLine(prod)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-start active:bg-blue-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-slate-900">{prod.name}</div>
                        <div className="text-[10px] text-slate-500">
                          {prod.sku} · {isRtl ? 'المتاح:' : 'Stock:'} {prod.stock}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-extrabold text-blue-700">
                        {c} {Number(prod.costPrice || 0).toFixed(dec)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Purchase Lines */}
            {lines.length === 0 ? (
              <div className="rounded-[22px] bg-white p-6 text-center shadow-2xs ring-1 ring-slate-200/70">
                <Package className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-500">
                  {isRtl ? 'ابحث عن الأصناف أعلاه لإضافتها لفاتورة المشتريات' : 'Search or scan items above to load into your van'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {lines.map((line) => (
                  <div
                    key={line.product.id}
                    className="rounded-2xl bg-white p-3 shadow-2xs ring-1 ring-slate-200/70 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-extrabold text-slate-900">
                          {isRtl && line.product.nameAr ? line.product.nameAr : line.product.name}
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="text-[10px] text-slate-500">{isRtl ? 'التكلفة:' : 'Cost:'}</span>
                          <input
                            type="number"
                            step="0.01"
                            value={line.unitCost}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setLines((prev) =>
                                prev.map((item) =>
                                  item.product.id === line.product.id ? { ...item, unitCost: val } : item
                                )
                              );
                            }}
                            className="h-7 w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs font-bold text-slate-900"
                          />
                        </div>
                      </div>
                      <div className="font-mono text-sm font-black text-blue-700 tabular-nums">
                        {c} {(line.quantity * line.unitCost).toFixed(dec)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => prev.filter((item) => item.product.id !== line.product.id))
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-xl bg-red-50 px-2.5 text-[11px] font-bold text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isRtl ? 'حذف' : 'Remove'}</span>
                      </button>

                      <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setLines((prev) =>
                              prev
                                .map((item) =>
                                  item.product.id === line.product.id
                                    ? { ...item, quantity: item.quantity - 1 }
                                    : item
                                )
                                .filter((item) => item.quantity > 0)
                            )
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[28px] text-center font-mono text-xs font-extrabold text-slate-900">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setLines((prev) =>
                              prev.map((item) =>
                                item.product.id === line.product.id
                                  ? { ...item, quantity: item.quantity + 1 }
                                  : item
                              )
                            )
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white shadow-2xs"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Payment & VAT Summary */}
            <div className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800">
                  {isRtl ? 'حالة الدفع' : 'Payment Status'}
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                  <input
                    type="checkbox"
                    checked={includeVat}
                    onChange={(e) => setIncludeVat(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>+{settings.taxRate ?? 15}% VAT</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'PAID' as const, label: isRtl ? 'مدفوع' : 'Paid' },
                    { id: 'PARTIAL' as const, label: isRtl ? 'جزئي' : 'Partial' },
                    { id: 'PENDING' as const, label: isRtl ? 'آجل' : 'Credit' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setPaymentStatus(st.id)}
                    className={`h-9 rounded-xl border text-xs font-bold ${
                      paymentStatus === st.id
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {paymentStatus === 'PARTIAL' && (
                <input
                  type="number"
                  step="0.01"
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  placeholder={isRtl ? 'المبلغ المدفوع' : 'Paid amount'}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm font-bold"
                />
              )}

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isRtl ? 'ملاحظات (اختياري)' : 'Notes (optional)'}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
              />

              <div className="border-t border-slate-100 pt-2 text-xs space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>{isRtl ? 'المجموع الفرعي' : 'Subtotal'}</span>
                  <span className="font-mono font-semibold">{c} {totals.subtotal.toFixed(dec)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{isRtl ? 'الضريبة' : 'VAT'}</span>
                  <span className="font-mono font-semibold">{c} {totals.taxAmount.toFixed(dec)}</span>
                </div>
                <div className="flex justify-between text-base font-black text-slate-900">
                  <span>{isRtl ? 'الإجمالي' : 'Total'}</span>
                  <span className="font-mono">{c} {totals.total.toFixed(dec)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Bottom Save Bar */}
          <div className="shrink-0 border-t border-slate-200 bg-white px-3.5 py-2.5">
            <button
              type="button"
              disabled={saving || lines.length === 0}
              onClick={() => void handleSavePurchase()}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-blue-700 text-sm font-extrabold text-white shadow-md active:bg-blue-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>
                {saving
                  ? isRtl
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : isRtl
                    ? `حفظ وتحديث المخزون · ${c} ${totals.total.toFixed(dec)}`
                    : `Save & Load Stock · ${c} ${totals.total.toFixed(dec)}`}
              </span>
            </button>
          </div>
        </>
      ) : (
        /* ── PURCHASE HISTORY TAB ──────────────────────────────────── */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 bg-white px-3.5 pt-2.5 pb-2.5 border-b border-slate-200/80 space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-slate-50 px-2.5 py-2 ring-1 ring-slate-200/70">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  {isRtl ? 'الإجمالي' : 'Total'}
                </div>
                <div className="truncate font-mono text-xs font-black text-slate-900">
                  {c} {historySummary.total.toFixed(dec)}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50 px-2.5 py-2 ring-1 ring-emerald-200/70">
                <div className="text-[10px] font-bold uppercase text-emerald-700">
                  {isRtl ? 'المدفوع' : 'Paid'}
                </div>
                <div className="truncate font-mono text-xs font-black text-emerald-900">
                  {c} {historySummary.paid.toFixed(dec)}
                </div>
              </div>
              <div className="rounded-2xl bg-amber-50 px-2.5 py-2 ring-1 ring-amber-200/70">
                <div className="text-[10px] font-bold uppercase text-amber-700">
                  {isRtl ? 'المتبقي' : 'Payable'}
                </div>
                <div className="truncate font-mono text-xs font-black text-amber-900">
                  {c} {historySummary.due.toFixed(dec)}
                </div>
              </div>
            </div>

            <div className="relative">
              <Search
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                  isRtl ? 'right-3.5' : 'left-3.5'
                }`}
              />
              <input
                type="search"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder={isRtl ? 'ابحث برقم الفاتورة أو المورد...' : 'Search invoice # or vendor...'}
                className={`h-10 w-full rounded-full border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none ${
                  isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
                }`}
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-6 space-y-2.5">
            {filteredHistory.length === 0 ? (
              <div className="rounded-3xl bg-white p-8 text-center shadow-2xs ring-1 ring-slate-200/70">
                <Receipt className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-2 text-sm font-bold text-slate-700">
                  {isRtl ? 'لا توجد فواتير مشتريات' : 'No purchase entries yet'}
                </p>
              </div>
            ) : (
              filteredHistory.map((p) => {
                const badgeCls =
                  p.paymentStatus === 'PAID'
                    ? 'bg-emerald-100 text-emerald-800'
                    : p.paymentStatus === 'PARTIAL'
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-amber-100 text-amber-800';
                return (
                  <div
                    key={p.id}
                    className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-black text-slate-900">
                            {p.invoiceNumber}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                            {p.paymentStatus}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-sm font-bold text-slate-800">
                          {p.vendorName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.receivedDate || (p.createdAt || '').slice(0, 10)} · {(p.items || []).length}{' '}
                          {isRtl ? 'أصناف' : 'items'}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <span className="font-mono text-base font-black text-blue-700 tabular-nums">
                          {c} {Number(p.total || 0).toFixed(dec)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(p)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-50 text-red-600"
                          aria-label="Delete purchase"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Vendor Picker Bottom Sheet */}
      {vendorSheetOpen && (
        <div
          className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/60"
          onClick={() => setVendorSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 className="text-base font-extrabold text-slate-900">
                {isRtl ? 'اختر أو أضف مورداً' : 'Select or Add Vendor'}
              </h3>
              <button
                type="button"
                onClick={() => setVendorSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="shrink-0 border-b border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  placeholder={isRtl ? 'اسم مورد جديد...' : 'New vendor name...'}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                />
                <input
                  type="text"
                  value={newVendorPhone}
                  onChange={(e) => setNewVendorPhone(e.target.value)}
                  placeholder={isRtl ? 'الجوال (اختياري)' : 'Phone (optional)'}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={!newVendorName.trim() || creatingVendor}
                onClick={() => void handleQuickCreateVendor()}
                className="flex h-9 w-full items-center justify-center gap-1 rounded-xl bg-emerald-600 text-xs font-bold text-white disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{creatingVendor ? '...' : isRtl ? 'إضافة مورد جديد' : 'Quick Add Vendor'}</span>
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-slate-100 px-2 py-1">
              {vendors.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelectedVendorId(v.id);
                    setVendorSheetOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-2xl px-3 py-3 text-start active:bg-slate-100 ${
                    selectedVendor?.id === v.id ? 'bg-blue-50' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900">{v.name}</div>
                    <div className="text-[11px] text-slate-500">{v.phone || v.address || 'Vendor'}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Sheet */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/60"
          onClick={() => !deleting && setConfirmDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-[28px] bg-white p-5 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {isRtl ? 'حذف فاتورة المشتريات؟' : 'Delete Purchase Entry?'}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {confirmDelete.invoiceNumber} · {confirmDelete.vendorName}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="h-11 rounded-2xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeletePurchase()}
                className="h-11 rounded-2xl bg-red-600 text-xs font-bold text-white disabled:opacity-50"
              >
                {deleting ? '...' : isRtl ? 'حذف' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {scannerOpen && (
        <MobileBarcodeScannerModal
          onScanned={(code) => {
            setScannerOpen(false);
            const found = purchaseableProducts.find(
              (p) =>
                (p.barcode || '').trim().toLowerCase() === code.trim().toLowerCase() ||
                (p.sku || '').trim().toLowerCase() === code.trim().toLowerCase()
            );
            if (found) addProductLine(found);
            else setProductQuery(code);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
};
