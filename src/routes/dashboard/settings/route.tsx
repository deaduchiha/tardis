import DashboardTitle from '@/components/dashboard-title'
import Currency from '@/components/dashboard/settings/currency'

function Settings() {
  return (
    <>
      <DashboardTitle
        title="تنظیمات"
        description="تنظیمات سیستم را مدیریت کنید."
      />

      <Currency />
    </>
  )
}

export default Settings
