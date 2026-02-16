import DashboardTitle from '@/components/dashboard-title'
import Backup from '@/components/dashboard/settings/backup'
import Currency from '@/components/dashboard/settings/currency'

function Settings() {
  return (
    <>
      <DashboardTitle
        title="تنظیمات"
        description="تنظیمات سیستم را مدیریت کنید."
      />

      <Currency />
      <Backup />
    </>
  )
}

export default Settings
