import { RiGamepadLine } from '@remixicon/react'
import { Link } from 'react-router'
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
import { ModeToggle } from '../mode-toggle'
import Logout from './logout'

export function AppSidebar() {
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
      <SidebarFooter className="flex flex-row">

        <div className="flex-1">
          <Logout />
        </div>
        <ModeToggle />
      </SidebarFooter>
    </Sidebar>
  )
}

function SidebarHeaderContent() {
  return (
    <div className="flex items-center gap-2 px-2 py-1.5">
      <div className="flex items-center justify-center size-6 bg-muted text-primary">
        <RiGamepadLine />
      </div>
      <div className="flex flex-col gap-0.5">
        <h1 className="text-sm font-semibold leading-none">استوک استور</h1>
        <p className="text-[10px] text-muted-foreground leading-none">سیستم مدیریت</p>
      </div>
    </div>
  )
}
