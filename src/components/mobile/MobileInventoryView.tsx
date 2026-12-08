import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit2,
  Minus,
  Package,
  Plus,
  ScanLine,
  Search,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { ProductImage } from '../ProductImage';
import { MobileBarcodeScannerModal } from './MobileBarcodeScannerModal';
import type { Product, StoreSettings } from '../../types/pos';

interface MobileInventoryViewProps {
  products: Product[];
  settings: StoreSettings;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onRefreshProducts: () => Promise<void>;
}

export const MobileInventoryView: React.FC<MobileInventoryViewProps> = ({
  products,
  settings,
  onAddProduct,
  onEditProduct,
  onRefreshProducts,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;

  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const counts = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const p of products) {
      if (p.stock <= 0) out++;
      else if (p.stock <= p.reorderLevel) low++;
    }
    return { total: products.length, low, out };
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'out' && p.stock > 0) return false;
      if (stockFilter === 'low' && (p.stock <= 0 || p.stock > p.reorderLevel)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.nameAr || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [products, query, stockFilter]);

  const adjustStock = async (product: Product, delta: number) => {
    if (busyId === product.id) return;
    setBusyId(product.id);
    try {
      const res = await fetch(`/api/products/${product.id}/stock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta }),
      });
      if (res.ok) {
        await onRefreshProducts();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-slate-100/90">
      {/* Header & Filter Pills */}
      <div className="shrink-0 bg-white px-3.5 pt-3 pb-2.5 border-b border-slate-200/80 space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                isRtl ? 'right-3.5' : 'left-3.5'
              }`}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isRtl ? 'ابحث في مخزون الفان...' : 'Search van stock, SKU, barcode...'}
              className={`h-10 w-full rounded-full border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none ${
                isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label={isRtl ? 'مسح الباركود بالكاميرا' : 'Scan barcode'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-700 text-white shadow-xs active:bg-blue-800"
          >
            <ScanLine className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setStockFilter('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
              stockFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {isRtl ? `الكل (${counts.total})` : `All (${counts.total})`}
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('low')}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
              stockFilter === 'low' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800'
            }`}
          >
            {isRtl ? `منخفض (${counts.low})` : `Low (${counts.low})`}
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('out')}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
              stockFilter === 'out' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700'
            }`}
          >
            {isRtl ? `نفذ (${counts.out})` : `Out (${counts.out})`}
          </button>
        </div>
      </div>

      {/* Product Cards */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-24 space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-3xl bg-white p-8 text-center shadow-2xs ring-1 ring-slate-200/70">
            <Package className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">
              {isRtl ? 'لا توجد منتجات في المخزون' : 'No products in van stock'}
            </p>
            <button
              type="button"
              onClick={onAddProduct}
              className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full bg-blue-700 px-4 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>{isRtl ? 'إضافة منتج جديد' : 'Add First Product'}</span>
            </button>
          </div>
        ) : (
          filtered.map((prod) => {
            const isOut = prod.stock <= 0;
            const isLow = !isOut && prod.stock <= prod.reorderLevel;
            return (
              <div
                key={prod.id}
                className="rounded-[22px] bg-white p-3 shadow-2xs ring-1 ring-slate-200/70 space-y-2.5"
              >
                <div
                  onClick={() => onEditProduct(prod)}
                  className="flex items-center gap-3 cursor-pointer"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white">
                    {prod.imagePath || prod.imageData ? (
                      <ProductImage
                        imagePath={prod.imagePath}
                        imageData={prod.imageData}
                        alt={prod.name}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Package className="h-6 w-6 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-extrabold text-slate-900">
                      {isRtl && prod.nameAr ? prod.nameAr : prod.name}
                    </div>
                    {prod.nameAr && !isRtl && (
                      <div dir="rtl" className="truncate text-[11px] text-slate-500">
                        {prod.nameAr}
                      </div>
                    )}
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-mono">{prod.sku}</span>
                      {prod.category && (
                        <>
                          <span>·</span>
                          <span className="truncate">{prod.category}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-end">
                    <div className="font-mono text-sm font-black text-blue-700 tabular-nums">
                      {c} {prod.retailPrice.toFixed(dec)}
                    </div>
                    <span
                      className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        isOut
                          ? 'bg-red-50 text-red-700'
                          : isLow
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {(isOut || isLow) && <AlertTriangle className="h-2.5 w-2.5" />}
                      {prod.stock} {prod.unit || 'ea'}
                    </span>
                  </div>
                </div>

                {/* Quick Stock Adjust & Edit */}
                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => onEditProduct(prod)}
                    className="inline-flex h-8 items-center gap-1 rounded-xl bg-slate-100 px-3 text-[11px] font-bold text-slate-700 active:bg-slate-200"
                  >
                    <Edit2 className="h-3 w-3" />
                    <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-slate-400">
                      {isRtl ? 'الكمية:' : 'Stock:'}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === prod.id}
                      onClick={() => void adjustStock(prod, -1)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700 active:bg-slate-200 disabled:opacity-50"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === prod.id}
                      onClick={() => void adjustStock(prod, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-700 text-white active:bg-blue-800 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Floating + Add Product FAB */}
      <button
        type="button"
        onClick={onAddProduct}
        aria-label={isRtl ? 'إضافة منتج جديد' : 'Add Product'}
        className="absolute bottom-4 right-4 z-20 flex h-14 items-center gap-2 rounded-2xl bg-blue-700 px-4 text-sm font-extrabold text-white shadow-xl active:scale-95 transition-transform"
      >
        <Plus className="h-5 w-5" />
        <span>{isRtl ? 'منتج جديد' : 'Add Product'}</span>
      </button>

      {scannerOpen && (
        <MobileBarcodeScannerModal
          onScanned={(code) => {
            setScannerOpen(false);
            setQuery(code);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
};
