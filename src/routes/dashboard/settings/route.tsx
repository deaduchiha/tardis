import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import DashboardTitle from '@/components/dashboard-title';
import Backup from '@/components/dashboard/settings/backup';
import ChangePassword from '@/components/dashboard/settings/change-password';
import Currency from '@/components/dashboard/settings/currency';
import OnlineDashboard from '@/components/dashboard/settings/online-dashboard';
import PrinterSettings from '@/components/dashboard/settings/printer';
import SystemSettings from '@/components/dashboard/settings/system';
import Users from '@/components/dashboard/settings/users';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { cn } from '@/lib/utils';

type SettingsTab = 'account' | 'print' | 'system' | 'users' | 'currency' | 'backup' | 'online';

interface SettingsSection {
  id: SettingsTab;
  label: string;
}

function Settings() {
  const canManageUsers = usePermission('api:users:write');
  const canManageCurrencies = usePermission('api:currencies');
  const canManageBackup = usePermission('api:backup');
  const canRestore = usePermission('api:backup:restore');
  const canShopSync = usePermission('api:shop-sync');
  const canMode = usePermission('api:system:mode');
  const canConnection = usePermission('api:system:connection');
  const canSystem = canMode || canConnection;

  const { data: config } = useQuery({
    queryKey: ['app-config'],
    queryFn: async () => window.electronAPI?.getAppConfig(),
    enabled: !!window.electronAPI?.getAppConfig,
  });

  const isHost = (config?.mode ?? 'host') === 'host';

  const sections = useMemo(() => {
    const list: SettingsSection[] = [
      { id: 'account', label: 'حساب کاربری' },
      { id: 'print', label: 'چاپگر و رسید' },
    ];
    if (canSystem) list.push({ id: 'system', label: 'برند و شبکه' });
    if (canManageUsers) list.push({ id: 'users', label: 'کاربران' });
    if (canManageCurrencies) list.push({ id: 'currency', label: 'ارزها' });
    if (canManageBackup && isHost) list.push({ id: 'backup', label: 'پشتیبان‌گیری' });
    if (canShopSync) list.push({ id: 'online', label: 'داشبورد آنلاین' });
    return list;
  }, [canSystem, canManageUsers, canManageCurrencies, canManageBackup, canShopSync, isHost]);

  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as SettingsTab | null;
  const activeTab = sections.some((s) => s.id === tabParam)
    ? (tabParam as SettingsTab)
    : (sections[0]?.id ?? 'account');

  const setActiveTab = (id: SettingsTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', id);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-4" dir="rtl">
      <DashboardTitle
        title="تنظیمات"
        description="هر بخش را جداگانه باز کنید و تنظیمات همان بخش را مدیریت کنید."
      />

      <nav
        aria-label="بخش‌های تنظیمات"
        className="flex flex-wrap gap-1.5 rounded-xl border border-border/60 bg-muted/20 p-1.5"
      >
        {sections.map((section) => (
          <Button
            key={section.id}
            type="button"
            size="sm"
            variant={activeTab === section.id ? 'default' : 'ghost'}
            className={cn('rounded-lg', activeTab === section.id && 'shadow-none')}
            aria-current={activeTab === section.id ? 'page' : undefined}
            onClick={() => setActiveTab(section.id)}
          >
            {section.label}
          </Button>
        ))}
      </nav>

      <div className="min-w-0">
        {activeTab === 'account' && <ChangePassword />}
        {activeTab === 'print' && <PrinterSettings />}
        {activeTab === 'system' && canSystem && <SystemSettings />}
        {activeTab === 'users' && canManageUsers && <Users />}
        {activeTab === 'currency' && canManageCurrencies && <Currency />}
        {activeTab === 'backup' && canManageBackup && isHost && <Backup showRestore={canRestore} />}
        {activeTab === 'online' && canShopSync && <OnlineDashboard />}
      </div>
    </div>
  );
}

export default Settings;
