import React, { useState } from 'react';
import {
  Download,
  Globe,
  LogOut,
  Settings,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { LauncherAppArt } from '../LauncherAppArt';
import { exportStandaloneDatabaseBackup } from '../../standalone/androidShareExport';
import type { NavTab } from '../TopBar';
import type { UserSession } from '../../types/pos';

interface MobileMoreDrawerViewProps {
  currentUser: UserSession | null;
  onOpenModule: (tab: NavTab) => void;
  onLogout: () => void;
}

const MOBILE_APP_MODULES: Array<{
  id: string;
  tab: NavTab;
  label: string;
  labelAr: string;
}> = [
  { id: 'sales', tab: 'sales', label: 'Sales History', labelAr: 'سجل المبيعات' },
  { id: 'sales-return', tab: 'return-register', label: 'Sales Return', labelAr: 'مرتجع مبيعات' },
  { id: 'purchase', tab: 'purchases', label: 'Purchases', labelAr: 'المشتريات' },
  { id: 'inventory', tab: 'inventory', label: 'Full Inventory', labelAr: 'المخزون الكامل' },
  { id: 'cashbook', tab: 'accounts', label: 'Cashbook', labelAr: 'الصندوق' },
  { id: 'banking', tab: 'banking', label: 'Banking', labelAr: 'البنوك' },
  { id: 'ledger', tab: 'ledger', label: 'Ledger', labelAr: 'دفتر الأستاذ' },
  { id: 'reports', tab: 'reports', label: 'Reports', labelAr: 'التقارير' },
  { id: 'barcode-print', tab: 'barcode-print', label: 'Barcodes', labelAr: 'الباركود' },
  { id: 'files', tab: 'files', label: 'Files', labelAr: 'الملفات' },
  { id: 'settings', tab: 'settings', label: 'Settings', labelAr: 'الإعدادات' },
];

export const MobileMoreDrawerView: React.FC<MobileMoreDrawerViewProps> = ({
  currentUser,
  onOpenModule,
  onLogout,
}) => {
  const { isRtl, language, toggleLanguage } = useLanguage();
  const [backingUp, setBackingUp] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  const handleBackup = async () => {
    setBackingUp(true);
    setBackupStatus(null);
    try {
      await exportStandaloneDatabaseBackup();
      setBackupStatus(isRtl ? 'تم تجهيز النسخة الاحتياطية للمشاركة.' : 'SQLite backup ready to share!');
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100/90 px-3.5 pt-3 pb-6 space-y-4">
      {/* 4-Column Android App Drawer */}
      <section className="rounded-[24px] bg-white p-4 shadow-2xs ring-1 ring-slate-200/70">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            {isRtl ? 'جميع الوحدات والتقارير' : 'All Modules & ERP'}
          </h2>
          <button
            type="button"
            onClick={() => onOpenModule('settings')}
            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{isRtl ? 'الإعدادات' : 'Settings'}</span>
          </button>
        </div>
        <div className="grid grid-cols-4 gap-x-2 gap-y-4">
          {MOBILE_APP_MODULES.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onOpenModule(mod.tab)}
              className="group flex flex-col items-center gap-1.5 text-center transition-transform active:scale-90"
            >
              <span
                data-art={mod.id}
                className="win11-launcher-icon flex h-14 w-14 items-center justify-center overflow-hidden rounded-[18px] shadow-md ring-1 ring-black/5"
              >
                <LauncherAppArt id={mod.id} />
              </span>
              <span className="line-clamp-2 w-full text-[11px] font-semibold leading-tight text-slate-800">
                {isRtl ? mod.labelAr : mod.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* End-of-Day Backup & Language */}
      <section className="overflow-hidden rounded-[22px] bg-white shadow-2xs ring-1 ring-slate-200/70 divide-y divide-slate-100">
        <button
          type="button"
          disabled={backingUp}
          onClick={() => void handleBackup()}
          className="flex w-full items-center gap-3.5 px-4 py-3.5 text-start active:bg-slate-50 disabled:opacity-60"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700">
            <Download className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-900">
              {backingUp
                ? isRtl
                  ? 'جاري تجهيز النسخة...'
                  : 'Preparing Backup...'
                : isRtl
                  ? 'نسخ احتياطي ومشاركة للإدارة'
                  : 'End-of-Day Backup & Share'}
            </span>
            <span className="block text-xs text-slate-500">
              {isRtl
                ? 'تصدير قاعدة بيانات SQLite ومشاركتها عبر واتساب أو البريد'
                : 'Export on-device SQLite DB via WhatsApp, Email, or Drive'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={toggleLanguage}
          className="flex w-full items-center gap-3.5 px-4 py-3.5 text-start active:bg-slate-50"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <Globe className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-900">
              {isRtl ? 'اللغة' : 'App Language'}
            </span>
            <span className="block text-xs text-slate-500">
              {language === 'ar' ? 'العربية (اضغط للتبديل إلى الإنجليزية)' : 'English (Tap to switch to العربية)'}
            </span>
          </span>
        </button>
      </section>

      {backupStatus && (
        <div className="rounded-2xl bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-800 ring-1 ring-blue-200">
          {backupStatus}
        </div>
      )}

      {/* User Profile & Logout */}
      {currentUser && (
        <section className="flex items-center justify-between gap-3 rounded-[22px] bg-white p-3.5 shadow-2xs ring-1 ring-slate-200/70">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-extrabold uppercase text-white">
              {(currentUser.displayName || currentUser.username || 'U').slice(0, 2)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold text-slate-900">
                {currentUser.displayName || currentUser.username}
              </div>
              <div className="truncate text-xs text-slate-500">
                {currentUser.username} · {currentUser.role}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-red-50 px-3.5 text-xs font-bold text-red-700 ring-1 ring-red-200 active:bg-red-100"
          >
            <LogOut className="h-4 w-4" />
            <span>{isRtl ? 'خروج' : 'Log Out'}</span>
          </button>
        </section>
      )}
    </div>
  );
};
