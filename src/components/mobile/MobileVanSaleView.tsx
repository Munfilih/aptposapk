import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import QRCode from 'qrcode';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  LayoutGrid,
  List,
  Minus,
  Package,
  Plus,
  Printer,
  ScanLine,
  Search,
  Share2,
  ShoppingBag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { ProductImage } from '../ProductImage';
import { CustomerFormModal } from '../CustomerFormModal';
import { MobileBillPreviewModal, type MobileBillPreviewData } from './MobileBillPreviewModal';
import { MobileBarcodeScannerModal } from './MobileBarcodeScannerModal';
import { MobileSignaturePad } from './MobileSignaturePad';
import { shareBillAsPngImage } from '../../utils/receiptImageExport';
import { calculateSalesTax } from '../../utils/salesTax';
import { generateZatcaTlvBase64 } from '../../utils/zatcaQr';
import type {
  CashbookEntry,
  Customer,
  PaymentMethod,
  Product,
  Sale,
  StoreSettings,
  UserSession,
} from '../../types/pos';

interface MobileCartLine {
  lineId: string;
  product: Product;
  quantity: number;
  unitPrice: number;
  unitName: string;
  unitsPerBase: number;
  unitId?: string;
}

interface MobileVanSaleViewProps {
  products: Product[];
  sales: Sale[];
  cashbookEntries: CashbookEntry[];
  customers: Customer[];
  settings: StoreSettings;
  currentUser: UserSession | null;
  preselectedCustomerName?: string | null;
  onPreselectedCustomerHandled?: () => void;
  onSaleCompleted: () => Promise<void>;
  onRefreshCustomers: () => Promise<void>;
}

export const MobileVanSaleView: React.FC<MobileVanSaleViewProps> = ({
  products,
  sales,
  cashbookEntries,
  customers,
  settings,
  currentUser,
  preselectedCustomerName,
  onPreselectedCustomerHandled,
  onSaleCompleted,
  onRefreshCustomers,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;
  const defaultCustomerName = settings.defaultCustomer || (isRtl ? 'عميل نقدي' : 'Walk-in Customer');

  const [customerName, setCustomerName] = useState(defaultCustomerName);
  const [shopSheetOpen, setShopSheetOpen] = useState(false);
  const [shopQuery, setShopQuery] = useState('');
  const [createShopOpen, setCreateShopOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [cart, setCart] = useState<MobileCartLine[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [discountValue, setDiscountValue] = useState('');
  const [cashTendered, setCashTendered] = useState('');
  const [cardTendered, setCardTendered] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [completedQrDataUrl, setCompletedQrDataUrl] = useState<string>('');
  const [completedSignatureUrl, setCompletedSignatureUrl] = useState<string>('');
  const [podSignature, setPodSignature] = useState<string>('');
  const [previewBill, setPreviewBill] = useState<MobileBillPreviewData | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanToast, setScanToast] = useState<string | null>(null);

  const handleBarcodeScanned = (rawCode: string) => {
    setScannerOpen(false);
    const code = rawCode.trim().toLowerCase();
    if (!code) return;
    const found = saleableProducts.find(
      (p) =>
        (p.barcode || '').trim().toLowerCase() === code ||
        (p.sku || '').trim().toLowerCase() === code ||
        (p.additionalBarcodes || []).some((ab) => (ab.barcode || '').trim().toLowerCase() === code) ||
        (p.multiUnits || []).some((mu) => (mu.barcode || '').trim().toLowerCase() === code)
    );
    if (found) {
      addProductToCart(found);
      setScanToast(isRtl ? `تمت الإضافة: ${found.nameAr || found.name}` : `Added: ${found.name}`);
      setTimeout(() => setScanToast(null), 2200);
    } else {
      setSearchQuery(rawCode);
      setScanToast(isRtl ? `لم يتم العثور على الباركود: ${rawCode}` : `Barcode not found: ${rawCode}`);
      setTimeout(() => setScanToast(null), 2600);
    }
  };

  useEffect(() => {
    if (preselectedCustomerName) {
      setCustomerName(preselectedCustomerName);
      onPreselectedCustomerHandled?.();
    }
  }, [preselectedCustomerName, onPreselectedCustomerHandled]);

  const matchedCustomer = useMemo(
    () => customers.find((cust) => cust.name.trim() === customerName.trim()) || null,
    [customers, customerName]
  );

  const isB2B = Boolean(
    matchedCustomer?.vatNumber && /^\d{15}$/.test(matchedCustomer.vatNumber.trim())
  );

  const matchedCustomerDue = useMemo(() => {
    if (!matchedCustomer) return 0;
    const key = matchedCustomer.name.trim().toLowerCase();
    let due = 0;
    for (const s of sales) {
      if ((s.customerName || '').trim().toLowerCase() !== key) continue;
      const pm = (s.paymentMethod || '').toLowerCase();
      const paid = pm === 'credit' ? 0 : Math.min(Number(s.total || 0), Number(s.amountTendered ?? s.total ?? 0));
      due += Math.max(0, Number(s.total || 0) - paid);
    }
    for (const e of cashbookEntries) {
      if (e.direction === 'IN' && (e.accountName || '').trim().toLowerCase() === key) {
        due = Math.max(0, due - Number(e.amount || 0));
      }
    }
    return due;
  }, [matchedCustomer, sales, cashbookEntries]);

  const saleableProducts = useMemo(
    () => products.filter((p) => p.showInSales !== false),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of saleableProducts) {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    }
    return ['ALL', ...Array.from(set)];
  }, [saleableProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return saleableProducts.filter((p) => {
      if (selectedCategory !== 'ALL' && (p.category || '').trim() !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.nameAr || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [saleableProducts, selectedCategory, searchQuery]);

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<number, number>();
    for (const line of cart) {
      map.set(line.product.id, (map.get(line.product.id) || 0) + line.quantity);
    }
    return map;
  }, [cart]);

  const addProductToCart = (product: Product) => {
    if (!settings.allowNegativeStock && product.stock <= 0) return;
    const defaultUnit = product.unit || 'ea';
    const lineId = `${product.id}:base`;
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.lineId === lineId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          lineId,
          product,
          quantity: 1,
          unitPrice: product.retailPrice,
          unitName: defaultUnit,
          unitsPerBase: 1,
        },
      ];
    });
  };

  const adjustLineQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.lineId === lineId ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const updateLinePrice = (lineId: string, newPrice: number) => {
    if (!Number.isFinite(newPrice) || newPrice < 0) return;
    setCart((prev) =>
      prev.map((l) => (l.lineId === lineId ? { ...l, unitPrice: newPrice } : l))
    );
  };

  const switchLineUnit = (lineId: string, unitChoice: string) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.lineId !== lineId) return l;
        if (unitChoice === 'base') {
          return {
            ...l,
            unitName: l.product.unit || 'ea',
            unitsPerBase: 1,
            unitId: undefined,
            unitPrice: l.product.retailPrice,
          };
        }
        const mu = (l.product.multiUnits || []).find((u) => String(u.id || u.name) === unitChoice);
        if (!mu) return l;
        return {
          ...l,
          unitName: mu.name,
          unitsPerBase: mu.unitsPerBase || 1,
          unitId: mu.id,
          unitPrice: mu.price ?? l.product.retailPrice * (mu.unitsPerBase || 1),
        };
      })
    );
  };

  const totalUnits = useMemo(() => cart.reduce((sum, l) => sum + l.quantity, 0), [cart]);

  const totals = useMemo(() => {
    const disc = Math.max(0, Number(discountValue) || 0);
    const lines = cart.map((l) => ({
      amount: l.unitPrice * l.quantity,
      taxRate: l.product.taxRate ?? settings.taxRate ?? 15,
    }));
    const taxCalc = calculateSalesTax(lines, disc, settings.taxType || 'inclusive');
    const gross = lines.reduce((s, l) => s + l.amount, 0);
    const total =
      (settings.taxType || 'inclusive') === 'inclusive'
        ? Math.max(0, gross - disc)
        : Math.max(0, gross - disc + taxCalc.taxAmount);
    return {
      gross,
      discountAmount: disc,
      taxAmount: taxCalc.taxAmount,
      total: Number(total.toFixed(dec)),
    };
  }, [cart, discountValue, settings.taxRate, settings.taxType, dec]);

  const handleCompleteSale = async () => {
    if (cart.length === 0 || submitting) return;
    setErrorMsg(null);

    if (paymentMethod === 'Credit' && !matchedCustomer) {
      setErrorMsg(
        isRtl
          ? 'يرجى اختيار محل / عميل مسجل للفاتورة الآجلة.'
          : 'Please select a registered Shop / Customer for Credit (Ajil) sales.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const cashAmt =
        paymentMethod === 'Cash'
          ? Number(cashTendered || totals.total)
          : paymentMethod === 'Split'
            ? Number(cashTendered || 0)
            : 0;
      const cardAmt =
        paymentMethod === 'Card'
          ? totals.total
          : paymentMethod === 'Split'
            ? Number(cardTendered || Math.max(0, totals.total - cashAmt))
            : 0;
      const amountTendered =
        paymentMethod === 'Credit' ? 0 : paymentMethod === 'Cash' ? Math.max(cashAmt, totals.total) : totals.total;

      const payload = {
        cashierName: currentUser?.displayName || currentUser?.username || 'Van Sales',
        customerName: customerName || defaultCustomerName,
        customerId: matchedCustomer?.id ?? null,
        items: cart.map((l) => ({
          productId: l.product.id,
          sku: l.product.sku,
          name: l.product.name,
          nameAr: l.product.nameAr || '',
          unitName: l.unitName,
          unitsPerBase: l.unitsPerBase,
          unitId: l.unitId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          costPrice: l.product.costPrice,
          taxRate: l.product.taxRate ?? settings.taxRate ?? 15,
          lineTotal: Number((l.unitPrice * l.quantity).toFixed(dec)),
        })),
        discountType: 'fixed' as const,
        discountValue: totals.discountAmount,
        paymentMethod,
        amountTendered,
        cashAmount: cashAmt,
        cardAmount: cardAmt,
      };

      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Could not save invoice');
      }

      const savedSale = body as Sale;
      setCompletedSale(savedSale);
      setCompletedSignatureUrl(podSignature);
      setPodSignature('');
      setCheckoutOpen(false);
      setCart([]);
      setDiscountValue('');
      setCashTendered('');
      setCardTendered('');

      try {
        const qrPayload = generateZatcaTlvBase64({
          sellerName: settings.storeName || 'aptPOS',
          vatNumber: settings.taxId || '300000000000003',
          timestamp: savedSale.createdAt || new Date().toISOString(),
          totalAmount: Number(savedSale.total || totals.total).toFixed(2),
          taxAmount: Number(savedSale.taxAmount || totals.taxAmount).toFixed(2),
        });
        const dataUrl = await QRCode.toDataURL(qrPayload, { width: 180, margin: 1 });
        setCompletedQrDataUrl(dataUrl);
      } catch {
        setCompletedQrDataUrl('');
      }

      await onSaleCompleted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save invoice');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareReceiptText = async (sale: Sale) => {
    const lines = [
      `${settings.storeName}${settings.storeNameAr ? ` / ${settings.storeNameAr}` : ''}`,
      settings.taxId ? `VAT: ${settings.taxId}` : '',
      `Invoice: ${sale.receiptNumber}`,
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
        text: lines,
        dialogTitle: `Share Invoice ${sale.receiptNumber}`,
      });
    } else if (navigator.share) {
      await navigator.share({ title: `Invoice ${sale.receiptNumber}`, text: lines }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(lines);
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-slate-100/90">
      {/* 1. Pinned Shop / Customer Selector */}
      <div className="shrink-0 bg-white px-3 pt-2.5 pb-2 shadow-2xs border-b border-slate-200/80 space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShopQuery('');
              setShopSheetOpen(true);
            }}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl bg-slate-100/90 px-3 py-2 text-start active:bg-slate-200/70"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
              <UserIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-xs font-extrabold text-slate-900">
                  {customerName}
                </span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                    isB2B ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isB2B ? 'B2B' : 'B2C'}
                </span>
              </span>
              <span className="block truncate text-[10px] text-slate-500">
                {matchedCustomer?.phone
                  ? `${matchedCustomer.phone}${matchedCustomer.vatNumber ? ` · VAT ${matchedCustomer.vatNumber}` : ''}`
                  : isRtl
                    ? 'اضغط لاختيار المحل / العميل'
                    : 'Tap to switch shop / customer'}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setCreateShopOpen(true)}
            aria-label={isRtl ? 'إضافة محل جديد' : 'Add new shop'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 ring-1 ring-blue-200 active:bg-blue-100"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        {/* Search & Grid/List Toggle */}
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                isRtl ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  const exact = saleableProducts.find(
                    (p) =>
                      p.barcode?.toLowerCase() === searchQuery.trim().toLowerCase() ||
                      p.sku?.toLowerCase() === searchQuery.trim().toLowerCase()
                  );
                  if (exact) {
                    e.preventDefault();
                    addProductToCart(exact);
                    setSearchQuery('');
                  }
                }
              }}
              placeholder={isRtl ? 'ابحث بالاسم أو الباركود أو SKU...' : 'Search product, SKU, or barcode...'}
              className={`h-10 w-full rounded-full border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none ${
                isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label={isRtl ? 'مسح الباركود بالكاميرا' : 'Scan barcode with camera'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-700 text-white shadow-xs active:bg-blue-800"
          >
            <ScanLine className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))}
            aria-label="Toggle view"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
          >
            {viewMode === 'grid' ? <List className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
          </button>
        </div>

        {scanToast && (
          <div className="rounded-xl bg-slate-900 px-3 py-1.5 text-center text-[11px] font-bold text-white shadow-xs">
            {scanToast}
          </div>
        )}

        {/* Category Filter Pills */}
        {categories.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 active:bg-slate-200'
                  }`}
                >
                  {cat === 'ALL' ? (isRtl ? 'الكل' : 'All Items') : cat}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Product Grid / List */}
      <div className={`min-h-0 flex-1 overflow-y-auto px-3 pt-3 ${cart.length > 0 ? 'pb-24' : 'pb-6'}`}>
        {filteredProducts.length === 0 ? (
          <div className="rounded-3xl bg-white p-8 text-center shadow-2xs ring-1 ring-slate-200/70">
            <Package className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">
              {isRtl ? 'لا توجد أصناف مطابقة' : 'No products found'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {isRtl ? 'أضف منتجات من تبويب مخزون الفان' : 'Add products from the Van Stock tab'}
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-3 gap-2">
            {filteredProducts.map((prod) => {
              const qty = cartQtyByProductId.get(prod.id) || 0;
              const outOfStock = !settings.allowNegativeStock && prod.stock <= 0;
              return (
                <button
                  key={prod.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addProductToCart(prod)}
                  className={`relative flex flex-col overflow-hidden rounded-[18px] bg-white p-2 text-start shadow-2xs transition-transform active:scale-[0.97] ${
                    qty > 0
                      ? 'ring-2 ring-blue-600'
                      : 'ring-1 ring-slate-200/70'
                  } ${outOfStock ? 'opacity-50' : ''}`}
                >
                  {qty > 0 && (
                    <span className="absolute right-1.5 top-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-700 px-1 text-[10px] font-extrabold text-white shadow-sm">
                      ×{qty}
                    </span>
                  )}
                  <div className="mb-1.5 flex h-18 w-full items-center justify-center overflow-hidden rounded-xl bg-white">
                    {prod.imagePath || prod.imageData ? (
                      <ProductImage
                        imagePath={prod.imagePath}
                        imageData={prod.imageData}
                        alt={prod.name}
                        className="h-full w-full object-contain p-0.5"
                      />
                    ) : (
                      <Package className="h-6 w-6 text-slate-300" />
                    )}
                  </div>
                  <div className="line-clamp-2 text-[11px] font-bold leading-tight text-slate-900">
                    {isRtl && prod.nameAr ? prod.nameAr : prod.name}
                  </div>
                  {prod.nameAr && !isRtl && (
                    <div dir="rtl" className="truncate text-[9px] text-slate-500">
                      {prod.nameAr}
                    </div>
                  )}
                  <div className="mt-auto flex flex-col gap-0.5 pt-1.5">
                    <span className="truncate font-mono text-xs font-black text-blue-700 tabular-nums">
                      {c} {prod.retailPrice.toFixed(dec)}
                    </span>
                    <span
                      className={`w-fit rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                        prod.stock <= 0
                          ? 'bg-red-50 text-red-600'
                          : prod.stock <= prod.reorderLevel
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {prod.stock} {prod.unit || 'ea'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="overflow-hidden rounded-[22px] bg-white shadow-2xs ring-1 ring-slate-200/70 divide-y divide-slate-100">
            {filteredProducts.map((prod) => {
              const qty = cartQtyByProductId.get(prod.id) || 0;
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => addProductToCart(prod)}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-start active:bg-slate-50"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white">
                    {prod.imagePath || prod.imageData ? (
                      <ProductImage
                        imagePath={prod.imagePath}
                        imageData={prod.imageData}
                        alt={prod.name}
                        className="h-full w-full object-contain p-0.5"
                      />
                    ) : (
                      <Package className="h-5 w-5 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-slate-900">
                      {isRtl && prod.nameAr ? prod.nameAr : prod.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {prod.sku} · {prod.stock} {prod.unit || 'ea'}
                    </div>
                  </div>
                  <div className="shrink-0 text-end">
                    <div className="font-mono text-sm font-extrabold text-blue-700 tabular-nums">
                      {c} {prod.retailPrice.toFixed(dec)}
                    </div>
                    {qty > 0 && (
                      <span className="mt-0.5 inline-block rounded-full bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white">
                        ×{qty}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Floating Bottom Cart Bar */}
      {cart.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 px-3">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setCheckoutOpen(true);
            }}
            className="pointer-events-auto flex h-14 w-full items-center justify-between rounded-2xl bg-blue-700 px-4 text-white shadow-xl ring-1 ring-blue-900/15 transition-transform active:scale-[0.98]"
          >
            <span className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 font-mono text-sm font-black">
                {totalUnits}
              </span>
              <span className="text-start">
                <span className="block text-sm font-extrabold leading-tight">
                  {isRtl ? 'عرض السلة والدفع' : 'View Cart & Checkout'}
                </span>
                <span className="block text-[10px] text-blue-100">
                  {cart.length} {isRtl ? 'أصناف' : 'items'} · {customerName}
                </span>
              </span>
            </span>
            <span className="font-mono text-base font-black tabular-nums">
              {c} {totals.total.toFixed(dec)}
            </span>
          </button>
        </div>
      )}

      {/* 4. Android Checkout Bottom Sheet */}
      {checkoutOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-end justify-center bg-slate-950/60"
          onClick={() => !submitting && setCheckoutOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-slate-50 shadow-2xl"
          >
            <div className="flex shrink-0 flex-col items-center border-b border-slate-200 bg-white px-4 pb-3 pt-2.5">
              <span className="mb-2 h-1 w-10 rounded-full bg-slate-300" />
              <div className="flex w-full items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {isRtl ? 'مراجعة الفاتورة والدفع' : 'Checkout & Payment'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {customerName} · {isB2B ? 'B2B Tax Invoice' : 'B2C Simplified'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3">
              {errorMsg && (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  {errorMsg}
                </div>
              )}

              {/* Cart Lines */}
              <div className="space-y-2">
                {cart.map((line) => (
                  <div
                    key={line.lineId}
                    className="rounded-2xl bg-white p-3 shadow-2xs ring-1 ring-slate-200/70 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-extrabold text-slate-900">
                          {isRtl && line.product.nameAr ? line.product.nameAr : line.product.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2">
                          <span className="text-[10px] text-slate-500">
                            {isRtl ? 'السعر:' : 'Price:'}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(e) => updateLinePrice(line.lineId, Number(e.target.value))}
                            className="h-7 w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs font-bold text-blue-700"
                          />
                          {line.product.multiUnits && line.product.multiUnits.length > 0 && (
                            <select
                              value={line.unitId ? String(line.unitId) : 'base'}
                              onChange={(e) => switchLineUnit(line.lineId, e.target.value)}
                              className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-semibold text-slate-700"
                            >
                              <option value="base">{line.product.unit || 'ea'}</option>
                              {line.product.multiUnits.map((mu) => (
                                <option key={mu.id || mu.name} value={String(mu.id || mu.name)}>
                                  {mu.name} (×{mu.unitsPerBase})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                      <div className="font-mono text-sm font-black text-slate-900 tabular-nums">
                        {c} {(line.unitPrice * line.quantity).toFixed(dec)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                      <button
                        type="button"
                        onClick={() => adjustLineQty(line.lineId, -line.quantity)}
                        className="inline-flex h-8 items-center gap-1 rounded-xl bg-red-50 px-2.5 text-[11px] font-bold text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isRtl ? 'حذف' : 'Remove'}</span>
                      </button>

                      <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-0.5">
                        <button
                          type="button"
                          onClick={() => adjustLineQty(line.lineId, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[28px] text-center font-mono text-xs font-extrabold text-slate-900">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustLineQty(line.lineId, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white shadow-2xs"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Payment Method Cards */}
              <div className="rounded-2xl bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-2.5">
                <div className="text-xs font-extrabold text-slate-800">
                  {isRtl ? 'طريقة الدفع' : 'Payment Method'}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'Cash' as PaymentMethod, label: isRtl ? 'نقدي' : 'Cash', icon: Banknote, active: 'bg-emerald-600 text-white border-emerald-600' },
                      { id: 'Card' as PaymentMethod, label: isRtl ? 'مدى / شبكة' : 'Mada / Card', icon: CreditCard, active: 'bg-blue-700 text-white border-blue-700' },
                      { id: 'Credit' as PaymentMethod, label: isRtl ? 'آجل (ذمم)' : 'Credit (Ajil)', icon: FileText, active: 'bg-amber-600 text-white border-amber-600' },
                    ] as const
                  ).map((pm) => {
                    const PIcon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`flex flex-col items-center gap-1 rounded-2xl border py-2.5 text-[11px] font-bold transition-all ${
                          active ? pm.active : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        <PIcon className="h-4 w-4" />
                        <span>{pm.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Discount & Cash Received */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      {isRtl ? `الخصم (${c})` : `Discount (${c})`}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      placeholder="0.00"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm font-bold text-slate-900"
                    />
                  </div>
                  {paymentMethod === 'Cash' && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        {isRtl ? 'المبلغ المستلم' : 'Cash Received'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        placeholder={totals.total.toFixed(dec)}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm font-bold text-slate-900"
                      />
                    </div>
                  )}
                </div>

                {/* Credit Limit Guard Warning */}
                {paymentMethod === 'Credit' && matchedCustomer && (matchedCustomer.creditLimit ?? 0) > 0 && (
                  <div
                    className={`rounded-xl px-3 py-2 text-[11px] font-bold ${
                      matchedCustomerDue + totals.total > (matchedCustomer.creditLimit ?? 0)
                        ? 'bg-red-50 text-red-700 ring-1 ring-red-200'
                        : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                    }`}
                  >
                    {matchedCustomerDue + totals.total > (matchedCustomer.creditLimit ?? 0)
                      ? isRtl
                        ? `تنبيه: تجاوز الحد الائتماني (${c} ${(matchedCustomer.creditLimit ?? 0).toFixed(dec)}) — المستحق بعد الفاتورة: ${c} ${(matchedCustomerDue + totals.total).toFixed(dec)}`
                        : `Credit Limit Warning: New due (${c} ${(matchedCustomerDue + totals.total).toFixed(dec)}) exceeds limit (${c} ${(matchedCustomer.creditLimit ?? 0).toFixed(dec)})`
                      : isRtl
                        ? `الحد الائتماني المتبقي: ${c} ${Math.max(0, (matchedCustomer.creditLimit ?? 0) - matchedCustomerDue - totals.total).toFixed(dec)}`
                        : `Remaining Credit Limit: ${c} ${Math.max(0, (matchedCustomer.creditLimit ?? 0) - matchedCustomerDue - totals.total).toFixed(dec)}`}
                  </div>
                )}

                {/* Customer Digital Signature (POD) for Credit / Delivery */}
                {paymentMethod === 'Credit' && (
                  <MobileSignaturePad value={podSignature} onChange={setPodSignature} />
                )}

                {/* Totals Breakdown */}
                <div className="space-y-1 border-t border-slate-100 pt-2.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>{isRtl ? 'ضريبة القيمة المضافة' : 'VAT'}</span>
                    <span className="font-mono font-semibold">{c} {totals.taxAmount.toFixed(dec)}</span>
                  </div>
                  <div className="flex justify-between text-base font-black text-slate-900">
                    <span>{isRtl ? 'الإجمالي النهائي' : 'Grand Total'}</span>
                    <span className="font-mono">{c} {totals.total.toFixed(dec)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => {
                    setPreviewBill({
                      isDraftPreview: true,
                      receiptNumber: 'PREVIEW',
                      createdAt: new Date().toISOString(),
                      customerName: customerName || defaultCustomerName,
                      customerVatNumber: matchedCustomer?.vatNumber,
                      paymentMethod,
                      cashierName: currentUser?.displayName || currentUser?.username || 'Van Sales',
                      signatureDataUrl: podSignature || undefined,
                      items: cart.map((l) => ({
                        name: l.product.name,
                        nameAr: l.product.nameAr,
                        quantity: l.quantity,
                        unitName: l.unitName,
                        unitPrice: l.unitPrice,
                        lineTotal: Number((l.unitPrice * l.quantity).toFixed(dec)),
                      })),
                      subtotalExclTax: Number(Math.max(0, totals.total - totals.taxAmount).toFixed(dec)),
                      discountAmount: totals.discountAmount,
                      taxAmount: totals.taxAmount,
                      total: totals.total,
                    });
                  }}
                  className="flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-slate-300 bg-slate-50 px-4 text-xs font-extrabold text-slate-800 active:bg-slate-100 disabled:opacity-50"
                >
                  <Eye className="h-4 w-4 text-blue-700" />
                  <span>{isRtl ? 'معاينة' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => void handleCompleteSale()}
                  className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-700 text-sm font-extrabold text-white shadow-md active:bg-blue-800 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span className="truncate">
                    {submitting
                      ? isRtl
                        ? 'جاري الحفظ...'
                        : 'Completing...'
                      : isRtl
                        ? `إتمام · ${c} ${totals.total.toFixed(dec)}`
                        : `Complete · ${c} ${totals.total.toFixed(dec)}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Completed Sale Receipt Sheet (ZATCA QR + WhatsApp Share + Print) */}
      {completedSale && (
        <div className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/70">
          <div className="w-full rounded-t-[28px] bg-white p-5 shadow-2xl space-y-4">
            <div className="flex flex-col items-center text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </span>
              <h3 className="mt-2 text-lg font-extrabold text-slate-900">
                {isRtl ? 'تم حفظ الفاتورة بنجاح!' : 'Invoice Completed!'}
              </h3>
              <p className="font-mono text-xs font-bold text-slate-500">
                {completedSale.receiptNumber} · {completedSale.paymentMethod}
              </p>
              <div className="mt-1 font-mono text-2xl font-black text-blue-700 tabular-nums">
                {c} {Number(completedSale.total || 0).toFixed(dec)}
              </div>
              {completedQrDataUrl && (
                <img
                  src={completedQrDataUrl}
                  alt="ZATCA QR"
                  className="mt-3 h-32 w-32 rounded-2xl border border-slate-200 p-1.5"
                />
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  const cust = customers.find((entry) => entry.name.trim() === (completedSale.customerName || '').trim());
                  setPreviewBill({
                    receiptNumber: completedSale.receiptNumber,
                    createdAt: completedSale.createdAt || new Date().toISOString(),
                    customerName: completedSale.customerName || defaultCustomerName,
                    customerVatNumber: cust?.vatNumber,
                    paymentMethod: completedSale.paymentMethod || 'Cash',
                    cashierName: completedSale.cashierName || currentUser?.displayName || 'Van Sales',
                    signatureDataUrl: completedSignatureUrl || undefined,
                    items: (completedSale.items || []).map((it) => ({
                      name: it.productName,
                      nameAr: it.nameAr,
                      quantity: it.quantity,
                      unitName: it.unitName,
                      unitPrice: it.unitPrice,
                      lineTotal: Number(it.lineTotal || it.unitPrice * it.quantity),
                    })),
                    subtotalExclTax: Number(
                      Math.max(0, Number(completedSale.total || 0) - Number(completedSale.taxAmount || 0)).toFixed(dec)
                    ),
                    discountAmount: Number(completedSale.discountAmount || 0),
                    taxAmount: Number(completedSale.taxAmount || 0),
                    total: Number(completedSale.total || 0),
                  });
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800 active:bg-slate-100"
              >
                <Eye className="h-4 w-4 text-blue-700" />
                <span>{isRtl ? 'معاينة' : 'Preview'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const cust = customers.find((entry) => entry.name.trim() === (completedSale.customerName || '').trim());
                  void shareBillAsPngImage(
                    {
                      receiptNumber: completedSale.receiptNumber,
                      createdAt: completedSale.createdAt || new Date().toISOString(),
                      customerName: completedSale.customerName || defaultCustomerName,
                      customerVatNumber: cust?.vatNumber,
                      paymentMethod: completedSale.paymentMethod || 'Cash',
                      cashierName: completedSale.cashierName || currentUser?.displayName || 'Van Sales',
                      signatureDataUrl: completedSignatureUrl || undefined,
                      items: (completedSale.items || []).map((it) => ({
                        name: it.productName,
                        nameAr: it.nameAr,
                        quantity: it.quantity,
                        unitName: it.unitName,
                        unitPrice: it.unitPrice,
                        lineTotal: Number(it.lineTotal || it.unitPrice * it.quantity),
                      })),
                      subtotalExclTax: Number(
                        Math.max(0, Number(completedSale.total || 0) - Number(completedSale.taxAmount || 0)).toFixed(dec)
                      ),
                      discountAmount: Number(completedSale.discountAmount || 0),
                      taxAmount: Number(completedSale.taxAmount || 0),
                      total: Number(completedSale.total || 0),
                    },
                    settings
                  );
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 text-xs font-bold text-white active:bg-emerald-700"
              >
                <Share2 className="h-4 w-4" />
                <span>{isRtl ? 'مشاركة' : 'Share PNG'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 text-xs font-bold text-white active:bg-slate-800"
              >
                <Printer className="h-4 w-4" />
                <span>{isRtl ? 'طباعة' : 'Print'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCompletedSale(null)}
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-blue-700 text-sm font-extrabold text-white active:bg-blue-800"
            >
              {isRtl ? 'عميل جديد / فاتورة جديدة' : 'Next Customer / New Sale'}
            </button>
          </div>
        </div>
      )}

      {/* 6. Shop / Customer Picker Bottom Sheet */}
      {shopSheetOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-end justify-center bg-slate-950/60"
          onClick={() => setShopSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl"
          >
            <div className="flex shrink-0 flex-col items-center border-b border-slate-200 px-4 pb-3 pt-2.5">
              <span className="mb-2 h-1 w-10 rounded-full bg-slate-300" />
              <div className="flex w-full items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900">
                  {isRtl ? 'اختر المحل / العميل' : 'Select Shop / Customer'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShopSheetOpen(false);
                    setCreateShopOpen(true);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-blue-700 px-3 text-xs font-bold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isRtl ? 'محل جديد' : 'New Shop'}</span>
                </button>
              </div>
              <input
                type="search"
                autoFocus
                value={shopQuery}
                onChange={(e) => setShopQuery(e.target.value)}
                placeholder={isRtl ? 'ابحث بالاسم أو الجوال أو الضريبي...' : 'Search name, phone, or VAT...'}
                className="mt-2.5 h-11 w-full rounded-2xl border border-slate-200 bg-slate-100 px-4 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-slate-100 px-2 py-1">
              <button
                type="button"
                onClick={() => {
                  setCustomerName(defaultCustomerName);
                  setShopSheetOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-2xl px-3 py-3 text-start active:bg-slate-100"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900">{defaultCustomerName}</div>
                  <div className="text-[11px] text-slate-500">B2C Cash Customer</div>
                </div>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">B2C</span>
              </button>
              {customers
                .filter((cust) => {
                  const q = shopQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    cust.name.toLowerCase().includes(q) ||
                    (cust.nameAr || '').toLowerCase().includes(q) ||
                    (cust.phone || '').toLowerCase().includes(q) ||
                    (cust.vatNumber || '').toLowerCase().includes(q)
                  );
                })
                .map((cust) => {
                  const custB2B = Boolean(cust.vatNumber && /^\d{15}$/.test(cust.vatNumber.trim()));
                  return (
                    <button
                      key={cust.id}
                      type="button"
                      onClick={() => {
                        setCustomerName(cust.name);
                        setShopSheetOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-3 text-start active:bg-slate-100"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-slate-900">
                          {isRtl && cust.nameAr ? cust.nameAr : cust.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {[cust.phone, cust.vatNumber ? `VAT ${cust.vatNumber}` : '', cust.address]
                            .filter(Boolean)
                            .join(' · ') || 'Registered Shop'}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          custB2B ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {custB2B ? 'B2B' : 'B2C'}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* 7. Create New Shop Modal */}
      {createShopOpen && (
        <CustomerFormModal
          customer={null}
          onClose={() => setCreateShopOpen(false)}
          onSaved={async (saved) => {
            setCustomerName(saved.name);
            setCreateShopOpen(false);
            await onRefreshCustomers();
          }}
        />
      )}
      {/* 8. Full-Screen Android Bill Preview Modal */}
      {previewBill && (
        <MobileBillPreviewModal
          bill={previewBill}
          settings={settings}
          onClose={() => setPreviewBill(null)}
        />
      )}

      {/* 9. Camera Barcode Scanner Modal */}
      {scannerOpen && (
        <MobileBarcodeScannerModal
          onScanned={handleBarcodeScanned}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
};
