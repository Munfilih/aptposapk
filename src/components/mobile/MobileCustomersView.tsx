import React, { useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { CustomerFormModal } from '../CustomerFormModal';
import type {
  CashbookEntry,
  CreateCashbookEntryInput,
  Customer,
  Sale,
  StoreSettings,
} from '../../types/pos';

interface MobileCustomersViewProps {
  customers: Customer[];
  sales: Sale[];
  cashbookEntries: CashbookEntry[];
  settings: StoreSettings;
  onStartSaleForCustomer: (customerName: string) => void;
  onCreateCashbookEntry: (input: Omit<CreateCashbookEntryInput, 'createdBy'>) => Promise<void>;
  onRefreshCustomers: () => Promise<void>;
}

export const MobileCustomersView: React.FC<MobileCustomersViewProps> = ({
  customers,
  sales,
  cashbookEntries,
  settings,
  onStartSaleForCustomer,
  onCreateCashbookEntry,
  onRefreshCustomers,
}) => {
  const { isRtl } = useLanguage();
  const c = settings.currencySymbol || 'SAR';
  const dec = settings.decimalPoints ?? 2;

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'due'>('all');
  const [selectedRoute, setSelectedRoute] = useState('ALL');
  const [sortByNearest, setSortByNearest] = useState(false);
  const [myCoords, setMyCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const todayKey = new Date().toISOString().slice(0, 10);

  const visitedTodaySet = useMemo(() => {
    const set = new Set<string>();
    for (const s of sales) {
      if ((s.invoiceDate || s.createdAt || '').slice(0, 10) === todayKey) {
        if (s.customerName) set.add(s.customerName.trim().toLowerCase());
      }
    }
    for (const e of cashbookEntries) {
      if ((e.entryDate || e.createdAt || '').slice(0, 10) === todayKey && e.accountName) {
        set.add(e.accountName.trim().toLowerCase());
      }
    }
    return set;
  }, [sales, cashbookEntries, todayKey]);

  const routeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const cust of customers) {
      if (cust.routeName && cust.routeName.trim()) set.add(cust.routeName.trim());
    }
    return ['ALL', ...Array.from(set)];
  }, [customers]);

  const distanceKm = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const handleToggleNearest = () => {
    if (sortByNearest) {
      setSortByNearest(false);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setMyCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setSortByNearest(true);
        },
        () => {
          setSortByNearest(false);
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    }
  };

  const [collectTarget, setCollectTarget] = useState<{ customer: Customer; due: number } | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<'CASH' | 'BANK'>('CASH');
  const [collectRef, setCollectRef] = useState('');
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);

  const balanceByCustomerName = useMemo(() => {
    const map = new Map<string, number>();
    for (const sale of sales) {
      const key = (sale.customerName || '').trim().toLowerCase();
      if (!key) continue;
      const pm = (sale.paymentMethod || '').toLowerCase();
      const paid =
        pm === 'credit'
          ? 0
          : Math.min(Number(sale.total || 0), Number(sale.amountTendered ?? sale.total ?? 0));
      const unpaid = Math.max(0, Number(sale.total || 0) - paid);
      if (unpaid > 0) {
        map.set(key, (map.get(key) || 0) + unpaid);
      }
    }
    for (const entry of cashbookEntries) {
      if (entry.direction !== 'IN') continue;
      const acct = (entry.accountName || '').trim().toLowerCase();
      if (acct && map.has(acct)) {
        map.set(acct, Math.max(0, (map.get(acct) || 0) - Number(entry.amount || 0)));
      }
    }
    return map;
  }, [sales, cashbookEntries]);

  const totalDue = useMemo(() => {
    let sum = 0;
    for (const cust of customers) {
      sum += balanceByCustomerName.get(cust.name.trim().toLowerCase()) || 0;
    }
    return sum;
  }, [customers, balanceByCustomerName]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = customers.filter((cust) => {
      const due = balanceByCustomerName.get(cust.name.trim().toLowerCase()) || 0;
      if (filterMode === 'due' && due <= 0.009) return false;
      if (selectedRoute !== 'ALL' && (cust.routeName || '').trim() !== selectedRoute) return false;
      if (!q) return true;
      return (
        cust.name.toLowerCase().includes(q) ||
        (cust.nameAr || '').toLowerCase().includes(q) ||
        (cust.phone || '').toLowerCase().includes(q) ||
        (cust.vatNumber || '').toLowerCase().includes(q) ||
        (cust.routeName || '').toLowerCase().includes(q)
      );
    });
    if (sortByNearest && myCoords) {
      return [...list].sort((a, b) => {
        const da =
          a.latitude != null && a.longitude != null
            ? distanceKm(myCoords.lat, myCoords.lng, a.latitude, a.longitude)
            : Number.POSITIVE_INFINITY;
        const db =
          b.latitude != null && b.longitude != null
            ? distanceKm(myCoords.lat, myCoords.lng, b.latitude, b.longitude)
            : Number.POSITIVE_INFINITY;
        return da - db;
      });
    }
    return list;
  }, [customers, query, filterMode, selectedRoute, sortByNearest, myCoords, balanceByCustomerName]);

  const handleSubmitCollection = async () => {
    if (!collectTarget || collecting) return;
    const amt = Number(collectAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setCollectError(isRtl ? 'أدخل مبلغاً صحيحاً' : 'Enter a valid amount');
      return;
    }
    setCollecting(true);
    setCollectError(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await onCreateCashbookEntry({
        entryDate: today,
        direction: 'IN',
        category: 'Customer Receipt',
        paymentType: collectMethod,
        accountName: collectTarget.customer.name,
        description: `Van Sales Receipt from ${collectTarget.customer.name}`,
        amount: Number(amt.toFixed(dec)),
        reference: collectRef.trim() || `VAN-RCPT-${Date.now().toString().slice(-5)}`,
      });
      setCollectTarget(null);
      setCollectAmount('');
      setCollectRef('');
    } catch (err) {
      setCollectError(err instanceof Error ? err.message : 'Failed to save receipt');
    } finally {
      setCollecting(false);
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-slate-100/90">
      {/* Header & Summary */}
      <div className="shrink-0 bg-white px-3.5 pt-3 pb-2.5 border-b border-slate-200/80 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              {isRtl ? 'إجمالي المحلات' : 'Total Shops'}
            </div>
            <div className="font-mono text-lg font-black text-slate-900">{customers.length}</div>
          </div>
          <div className="rounded-2xl bg-amber-50 px-3 py-2 ring-1 ring-amber-200/70">
            <div className="text-[10px] font-bold uppercase text-amber-700">
              {isRtl ? 'إجمالي الذمم' : 'Total Due'}
            </div>
            <div className="font-mono text-lg font-black text-amber-800 tabular-nums">
              {c} {totalDue.toFixed(dec)}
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
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isRtl ? 'ابحث عن محل أو رقم جوال...' : 'Search shops, phone, or VAT...'}
            className={`h-10 w-full rounded-full border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none ${
              isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
              filterMode === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {isRtl ? 'كل العملاء' : 'All Shops'}
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('due')}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
              filterMode === 'due' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800'
            }`}
          >
            {isRtl ? 'عليهم ذمم' : 'Balance Due'}
          </button>
          <button
            type="button"
            onClick={handleToggleNearest}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
              sortByNearest ? 'bg-blue-700 text-white' : 'bg-blue-50 text-blue-800'
            }`}
          >
            <LocateFixed className="h-3 w-3" />
            <span>{isRtl ? 'الأقرب لي' : 'Nearest GPS'}</span>
          </button>
        </div>

        {routeOptions.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {routeOptions.map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={() => setSelectedRoute(rt)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  selectedRoute === rt
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {rt === 'ALL' ? (isRtl ? 'كل المسارات' : 'All Routes') : rt}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Customer Cards List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-20 space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-3xl bg-white p-8 text-center shadow-2xs ring-1 ring-slate-200/70">
            <Users className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">
              {isRtl ? 'لا يوجد عملاء مطابقون' : 'No shops found'}
            </p>
          </div>
        ) : (
          filtered.map((cust) => {
            const due = balanceByCustomerName.get(cust.name.trim().toLowerCase()) || 0;
            const isB2B = Boolean(cust.vatNumber && /^\d{15}$/.test(cust.vatNumber.trim()));
            const visitedToday = visitedTodaySet.has(cust.name.trim().toLowerCase());
            const distKm =
              myCoords && cust.latitude != null && cust.longitude != null
                ? distanceKm(myCoords.lat, myCoords.lng, cust.latitude, cust.longitude)
                : null;
            return (
              <div
                key={cust.id}
                className="rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70 space-y-3"
              >
                <div
                  onClick={() => {
                    setEditingCustomer(cust);
                    setFormOpen(true);
                  }}
                  className="flex items-start justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-extrabold text-slate-900">
                        {isRtl && cust.nameAr ? cust.nameAr : cust.name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                          isB2B ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isB2B ? 'B2B' : 'B2C'}
                      </span>
                      {visitedToday && (
                        <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                          {isRtl ? 'تمت الزيارة ✓' : 'Visited ✓'}
                        </span>
                      )}
                      {cust.routeName && (
                        <span className="shrink-0 rounded-full bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold text-blue-700">
                          {cust.routeName}
                        </span>
                      )}
                      {distKm !== null && (
                        <span className="shrink-0 rounded-full bg-sky-100 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-sky-800">
                          {distKm < 1 ? `${Math.round(distKm * 1000)}m` : `${distKm.toFixed(1)}km`}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">
                      {[cust.phone, cust.address].filter(Boolean).join(' · ') ||
                        (isRtl ? 'اضغط للتعديل' : 'Tap to edit details')}
                    </div>
                  </div>
                  <div className="shrink-0 text-end">
                    <div
                      className={`rounded-xl px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums ${
                        due > 0.009
                          ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {due > 0.009
                        ? `${c} ${due.toFixed(dec)}`
                        : isRtl
                          ? 'مسدد'
                          : 'Settled'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => onStartSaleForCustomer(cust.name)}
                    className="flex h-9 items-center justify-center gap-1 rounded-xl bg-blue-700 text-[11px] font-bold text-white active:bg-blue-800"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>{isRtl ? 'فاتورة' : 'Bill'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCollectTarget({ customer: cust, due });
                      setCollectAmount(due > 0 ? due.toFixed(dec) : '');
                      setCollectMethod('CASH');
                      setCollectRef('');
                      setCollectError(null);
                    }}
                    className="flex h-9 items-center justify-center gap-1 rounded-xl bg-emerald-600 text-[11px] font-bold text-white active:bg-emerald-700"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    <span>{isRtl ? 'تحصيل' : 'Pay'}</span>
                  </button>
                  {cust.latitude != null && cust.longitude != null ? (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${cust.latitude},${cust.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-9 items-center justify-center gap-1 rounded-xl bg-sky-50 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200 active:bg-sky-100"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>{isRtl ? 'خريطة' : 'Map'}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCustomer(cust);
                        setFormOpen(true);
                      }}
                      className="flex h-9 items-center justify-center gap-1 rounded-xl bg-slate-100 text-[11px] font-bold text-slate-600 active:bg-slate-200"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{isRtl ? 'تحديد' : 'Pin'}</span>
                    </button>
                  )}
                  {cust.phone ? (
                    <a
                      href={`tel:${cust.phone}`}
                      className="flex h-9 items-center justify-center gap-1 rounded-xl bg-slate-100 text-[11px] font-bold text-slate-700 active:bg-slate-200"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>{isRtl ? 'اتصال' : 'Call'}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCustomer(cust);
                        setFormOpen(true);
                      }}
                      className="flex h-9 items-center justify-center rounded-xl bg-slate-100 text-[11px] font-bold text-slate-700 active:bg-slate-200"
                    >
                      {isRtl ? 'تعديل' : 'Edit'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Floating + Add Shop FAB */}
      <button
        type="button"
        onClick={() => {
          setEditingCustomer(null);
          setFormOpen(true);
        }}
        aria-label={isRtl ? 'إضافة محل جديد' : 'Add new shop'}
        className="absolute bottom-4 right-4 z-20 flex h-14 items-center gap-2 rounded-2xl bg-blue-700 px-4 text-sm font-extrabold text-white shadow-xl active:scale-95 transition-transform"
      >
        <Plus className="h-5 w-5" />
        <span>{isRtl ? 'محل جديد' : 'Add Shop'}</span>
      </button>

      {/* Quick Receive Payment Bottom Sheet */}
      {collectTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-end justify-center bg-slate-950/60"
          onClick={() => !collecting && setCollectTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-[28px] bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {isRtl ? 'سند قبض / تحصيل دفعة' : 'Collect Payment'}
                </h3>
                <p className="text-xs text-slate-500">
                  {collectTarget.customer.name} ·{' '}
                  {isRtl ? 'الرصيد المستحق:' : 'Due:'} {c} {collectTarget.due.toFixed(dec)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {collectError && (
              <div className="rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-700">
                {collectError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isRtl ? `المبلغ المستلم (${c})` : `Amount Received (${c})`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  autoFocus
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  placeholder="0.00"
                  className="h-12 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 font-mono text-lg font-black text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCollectMethod('CASH')}
                  className={`flex h-11 items-center justify-center gap-2 rounded-2xl border text-xs font-bold ${
                    collectMethod === 'CASH'
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <Banknote className="h-4 w-4" />
                  <span>{isRtl ? 'نقدي' : 'Cash'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCollectMethod('BANK')}
                  className={`flex h-11 items-center justify-center gap-2 rounded-2xl border text-xs font-bold ${
                    collectMethod === 'BANK'
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <CreditCard className="h-4 w-4" />
                  <span>{isRtl ? 'تحويل / شبكة' : 'Bank / Mada'}</span>
                </button>
              </div>

              <input
                type="text"
                value={collectRef}
                onChange={(e) => setCollectRef(e.target.value)}
                placeholder={isRtl ? 'مرجع / ملاحظة (اختياري)' : 'Reference / note (optional)'}
                className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-xs text-slate-900"
              />
            </div>

            <button
              type="button"
              disabled={collecting}
              onClick={() => void handleSubmitCollection()}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 text-sm font-extrabold text-white shadow-md active:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>{collecting ? '...' : isRtl ? 'حفظ سند القبض' : 'Save Receipt'}</span>
            </button>
          </div>
        </div>
      )}

      {formOpen && (
        <CustomerFormModal
          customer={editingCustomer}
          onClose={() => setFormOpen(false)}
          onSaved={async () => {
            setFormOpen(false);
            await onRefreshCustomers();
          }}
        />
      )}
    </div>
  );
};
