import { useQuery } from '@tanstack/react-query'
import DashboardTitle from '@/components/dashboard-title'
import Backup from '@/components/dashboard/settings/backup'
import ChangePassword from '@/components/dashboard/settings/change-password'
import Currency from '@/components/dashboard/settings/currency'
import PrinterSettings from '@/components/dashboard/settings/printer'
import SystemSettings from '@/components/dashboard/settings/system'
import Users from '@/components/dashboard/settings/users'
import { usePermission } from '@/hooks/use-permission'

function Settings() {
  const canManageUsers = usePermission('api:users:write')
  const canManageCurrencies = usePermission('api:currencies')
  const canManageBackup = usePermission('api:backup')
  const canRestore = usePermission('api:backup:restore')
  const canMode = usePermission('api:system:mode')
  const canConnection = usePermission('api:system:connection')
  const canSystem = canMode || canConnection

  const { data: config } = useQuery({
    queryKey: ['app-config'],
    queryFn: async () => window.electronAPI?.getAppConfig(),
    enabled: !!window.electronAPI?.getAppConfig,
  })

  const isHost = (config?.mode ?? 'host') === 'host'

  return (
    <>
      <DashboardTitle
        title="تنظیمات"
        description="تنظیمات سیستم را مدیریت کنید."
      />

      <ChangePassword />
      <PrinterSettings />
      {canSystem && <SystemSettings />}
      {canManageUsers && <Users />}
      {canManageCurrencies && <Currency />}
      {canManageBackup && isHost && (
        <Backup showRestore={canRestore} />
      )}
    </>
  )
}

export default Settings
