import DashboardTitle from '@/components/dashboard-title'
import Backup from '@/components/dashboard/settings/backup'
import ChangePassword from '@/components/dashboard/settings/change-password'
import Currency from '@/components/dashboard/settings/currency'
import PrinterSettings from '@/components/dashboard/settings/printer'
import Users from '@/components/dashboard/settings/users'
import { usePermission } from '@/hooks/use-permission'

function Settings() {
  const canManageUsers = usePermission('api:users:write')
  const canManageCurrencies = usePermission('api:currencies')
  const canManageBackup = usePermission('api:backup')

  return (
    <>
      <DashboardTitle
        title="تنظیمات"
        description="تنظیمات سیستم را مدیریت کنید."
      />

      <ChangePassword />
      <PrinterSettings />
      {canManageUsers && <Users />}
      {canManageCurrencies && <Currency />}
      {canManageBackup && <Backup />}
    </>
  )
}

export default Settings
