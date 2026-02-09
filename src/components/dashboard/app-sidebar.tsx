import { RiGamepadLine, RiLogoutBoxLine } from '@remixicon/react'
import { Link, useNavigate } from 'react-router'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { DASHBOARD_SECTIONS } from '@/constants/dashboard-pages'
import { removeAuthToken } from '@/lib/auth'
import { Button } from '../ui/button'

export function AppSidebar() {
  const navigate = useNavigate()

  return (
    <Sidebar side="right">
      <SidebarHeader>
        <SidebarHeaderContent />
      </SidebarHeader>

      <SidebarContent>
        {DASHBOARD_SECTIONS.map(section => (
          <SidebarGroup key={section.id}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map(page => (
                  <SidebarMenuItem key={page.path}>
                    <SidebarMenuButton asChild>
                      <Link to={page.path}>
                        <page.Icon />
                        <span>{page.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <Button
          variant="destructive"
          onClick={async () => {
            removeAuthToken()
            navigate('/login')
          }}
          className="text-xs"
        >
          <RiLogoutBoxLine />
          <span>خروج از حساب کاربری</span>
        </Button>
      </SidebarFooter>
    </Sidebar>
  )
}

function SidebarHeaderContent() {
  return (
    <div className="flex items-center gap-2 px-2 py-1.5">
      <div className="flex items-center justify-center size-6 bg-primary text-primary-foreground">
        <RiGamepadLine className="size-3.5" />
      </div>
      <div className="flex flex-col gap-0.5">
        <h1 className="text-sm font-semibold leading-none">گالری عینک پرتو</h1>
        <p className="text-[10px] text-muted-foreground leading-none">سیستم مدیریت</p>
      </div>
    </div>
  )
}
