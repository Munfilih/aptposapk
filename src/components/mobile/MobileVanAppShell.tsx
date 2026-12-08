import React, { useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Home,
  LayoutGrid,
  Package,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { MobileVanDashboard } from './MobileVanDashboard';
import { MobileVanSaleView } from './MobileVanSaleView';
import { MobileCustomersView } from './MobileCustomersView';
import { MobileInventoryView } from './MobileInventoryView';
import { MobileMoreDrawerView } from './MobileMoreDrawerView';
import { MobileSalesHistoryView } from './MobileSalesHistoryView';
import { MobilePurchasesView } from './MobilePurchasesView';
import type { NavTab } from '../TopBar';
import type {
  CashbookEntry,
  CreateCashbookEntryInput,
  Customer,
  Product,
  PurchaseEntry,
  Sale,
  StoreSettings,
  UserSession,
  Vendor,
} from '../../types/pos';

export type MobileRootTab = 'home' | 'sale' | 'customers' | 'stock' | 'more';

interface MobileVanAppShellProps {
  enabled: boolean;
  products: Product[];
  sales: Sale[];
  purchases: PurchaseEntry[];
  vendors: Vendor[];
  customers: Customer[];
  cashbookEntries: CashbookEntry[];
  settings: StoreSettings;
  currentUser: UserSession | null;
  activeModuleTab: NavTab;
  onSelectModuleTab: (tab: NavTab) => void;
  onOpenAddProduct: () => void;
  onOpenEditProduct: (product: Product) => void;
  onCreateCashbookEntry: (input: Omit<CreateCashbookEntryInput, 'createdBy'>) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onRefreshCustomers: () => Promise<void>;
  onLogout: () => void;
  children: React.ReactNode;
}

const MODULE_TITLES: Partial<Record<NavTab, { en: string; ar: string }>> = {
  sales: { en: 'Sales History', ar: 'سجل المبيعات' },
  'return-register': { en: 'Sales Return', ar: 'مرتجع مبيعات' },
  purchases: { en: 'Purchases', ar: 'المشتريات' },
  inventory: { en: 'Full Inventory', ar: 'المخزون الكامل' },
  banking: { en: 'Banking', ar: 'البنوك' },
  ledger: { en: 'Ledger', ar: 'دفتر الأستاذ' },
  accounts: { en: 'Accounts & Cashbook', ar: 'الحسابات والصندوق' },
  reports: { en: 'Reports', ar: 'التقارير' },
  'barcode-print': { en: 'Barcode Print', ar: 'طباعة الباركود' },
  files: { en: 'Files', ar: 'الملفات' },
  settings: { en: 'Settings', ar: 'الإعدادات' },
};

export const MobileVanAppShell: React.FC<MobileVanAppShellProps> = ({
  enabled,
  products,
  sales,
  purchases,
  vendors,
  customers,
  cashbookEntries,
  settings,
  currentUser,
  activeModuleTab,
  onSelectModuleTab,
  onOpenAddProduct,
  onOpenEditProduct,
  onCreateCashbookEntry,
  onRefreshAll,
  onRefreshCustomers,
  onLogout,
  children,
}) => {
  const { isRtl } = useLanguage();
  const [rootTab, setRootTab] = useState<MobileRootTab>('home');
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [saleCustomerPrefill, setSaleCustomerPrefill] = useState<string | null>(null);

  const openSecondaryModule = (tab: NavTab) => {
    onSelectModuleTab(tab);
    setSecondaryOpen(true);
  };

  const storeTitle = isRtl
    ? settings.storeNameAr || settings.storeName || 'aptPOS VanSales'
    : settings.storeName || 'aptPOS VanSales';

  const currentTabTitle = (() => {
    if (secondaryOpen) {
      const meta = MODULE_TITLES[activeModuleTab];
      return meta ? (isRtl ? meta.ar : meta.en) : activeModuleTab;
    }
    if (rootTab === 'sale') return isRtl ? 'بيع جديد' : 'New Van Sale';
    if (rootTab === 'customers') return isRtl ? 'العملاء والمحلات' : 'Shops & Dues';
    if (rootTab === 'stock') return isRtl ? 'مخزون الفان' : 'Van Stock';
    if (rootTab === 'more') return isRtl ? 'التطبيقات والمزيد' : 'More & ERP';
    return storeTitle;
  })();

  const isVerified = settings.registeredSystem === true;

  if (!enabled) {
    return <>{children}</>;
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-slate-100">
      {/* Native Android 56px Top App Bar */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2">
          {secondaryOpen ? (
            <button
              type="button"
              onClick={() => setSecondaryOpen(false)}
              aria-label={isRtl ? 'رجوع' : 'Back'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 active:bg-slate-100"
            >
              <ArrowLeft className={`h-5 w-5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-xs font-black text-white shadow-xs">
              aP
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-extrabold tracking-tight text-slate-900">
                {currentTabTitle}
              </span>
              {!secondaryOpen && rootTab === 'home' && isVerified && (
                <BadgeCheck className="h-4 w-4 shrink-0 fill-emerald-600 text-white" />
              )}
              {!secondaryOpen && rootTab === 'home' && !isVerified && (
                <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-800">
                  DEMO
                </span>
              )}
            </div>
          </div>
        </div>

        {!secondaryOpen && rootTab !== 'home' && (
          <span className="shrink-0 truncate max-w-[130px] text-[11px] font-semibold text-slate-500">
            {storeTitle}
          </span>
        )}
      </header>

      {/* Main Content Area */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {secondaryOpen ? (
          activeModuleTab === 'sales' ? (
            <MobileSalesHistoryView
              sales={sales}
              customers={customers}
              settings={settings}
              onRefreshAll={onRefreshAll}
            />
          ) : activeModuleTab === 'purchases' ? (
            <MobilePurchasesView
              products={products}
              purchases={purchases}
              vendors={vendors}
              settings={settings}
              onRefreshAll={onRefreshAll}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {children}
            </div>
          )
        ) : rootTab === 'home' ? (
          <MobileVanDashboard
            sales={sales}
            products={products}
            customers={customers}
            cashbookEntries={cashbookEntries}
            settings={settings}
            currentUser={currentUser}
            onStartNewSale={() => setRootTab('sale')}
            onOpenCustomers={() => setRootTab('customers')}
            onOpenInventory={() => setRootTab('stock')}
            onOpenSalesHistory={() => openSecondaryModule('sales')}
            onCreateCashbookEntry={onCreateCashbookEntry}
            onRefreshAll={onRefreshAll}
          />
        ) : rootTab === 'sale' ? (
          <MobileVanSaleView
            products={products}
            sales={sales}
            cashbookEntries={cashbookEntries}
            customers={customers}
            settings={settings}
            currentUser={currentUser}
            preselectedCustomerName={saleCustomerPrefill}
            onPreselectedCustomerHandled={() => setSaleCustomerPrefill(null)}
            onSaleCompleted={onRefreshAll}
            onRefreshCustomers={onRefreshCustomers}
          />
        ) : rootTab === 'customers' ? (
          <MobileCustomersView
            customers={customers}
            sales={sales}
            cashbookEntries={cashbookEntries}
            settings={settings}
            onStartSaleForCustomer={(name) => {
              setSaleCustomerPrefill(name);
              setRootTab('sale');
            }}
            onCreateCashbookEntry={onCreateCashbookEntry}
            onRefreshCustomers={onRefreshCustomers}
          />
        ) : rootTab === 'stock' ? (
          <MobileInventoryView
            products={products}
            settings={settings}
            onAddProduct={() => {
              onOpenAddProduct();
              setSecondaryOpen(true);
            }}
            onEditProduct={(prod) => {
              onOpenEditProduct(prod);
              setSecondaryOpen(true);
            }}
          />
        ) : (
          <MobileMoreDrawerView
            currentUser={currentUser}
            onOpenModule={openSecondaryModule}
            onLogout={onLogout}
          />
        )}
      </div>

      {/* Material 3 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label={isRtl ? 'التنقل الرئيسي' : 'Main navigation'}
        className="no-print grid shrink-0 grid-cols-5 border-t border-slate-200/90 bg-white px-1 py-1.5 shadow-[0_-2px_10px_rgba(15,23,42,0.05)]"
      >
        {(
          [
            { id: 'home' as MobileRootTab, label: isRtl ? 'الرئيسية' : 'Home', icon: Home },
            { id: 'sale' as MobileRootTab, label: isRtl ? 'بيع' : 'Sale', icon: ShoppingBag },
            { id: 'customers' as MobileRootTab, label: isRtl ? 'المحلات' : 'Shops', icon: Users },
            { id: 'stock' as MobileRootTab, label: isRtl ? 'المخزون' : 'Stock', icon: Package },
            { id: 'more' as MobileRootTab, label: isRtl ? 'المزيد' : 'More', icon: LayoutGrid },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = !secondaryOpen && rootTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSecondaryOpen(false);
                setRootTab(item.id);
              }}
              className="flex flex-col items-center justify-center gap-0.5 py-0.5"
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                  active ? 'bg-blue-100 text-blue-700' : 'text-slate-500'
                }`}
              >
                <Icon className="h-4.5 w-4.5" strokeWidth={active ? 2.3 : 1.85} />
              </span>
              <span
                className={`text-[10px] leading-tight ${
                  active ? 'font-extrabold text-blue-800' : 'font-semibold text-slate-500'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
