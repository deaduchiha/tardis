import DashboardTitle from '@/components/dashboard-title'
import Backup from '@/components/dashboard/settings/backup'
import Currency from '@/components/dashboard/settings/currency'
import Users from '@/components/dashboard/settings/users'

function Settings() {
  return (
    <>
      <DashboardTitle
        title="تنظیمات"
        description="تنظیمات سیستم را مدیریت کنید."
      />

      <Users />
      <Currency />
      <Backup />
    </>
  )
}

export default Settings
