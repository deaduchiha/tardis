import type { DashboardPage } from '@/constants/dashboard-pages'
import type { AuthUser } from '@/server/utils/session'
import { Link, useLocation, useRouteLoaderData } from 'react-router'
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
import { getRoleLabel, hasPermission, isRole } from '@/constants/permissions'
import { useBranding } from '@/hooks/use-branding'
import { cn } from '@/lib/utils'
import { ModeToggle } from '../mode-toggle'
import Logout from './logout'

function isNavActive(pathname: string, path: string) {
  if (path === '/dashboard')
    return pathname === '/dashboard' || pathname === '/dashboard/'

  return pathname === path || pathname.startsWith(`${path}/`)
}

function SidebarNavLink({ page }: { page: DashboardPage }) {
  const { pathname } = useLocation()
  const isActive = isNavActive(pathname, page.path)
  const Icon = page.Icon

  return (
    <SidebarMenuItem className="relative">
      {isActive && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-2 end-0 w-1 rounded-full"
        />
      )}
      <SidebarMenuButton
        asChild
        isActive={isActive}
        // tooltip={page.label}
        size="lg"
        className={cn(
          'group/nav relative rounded-xl px-2.5 transition-all duration-200',
          'hover:bg-sidebar-accent/60',
          isActive && 'bg-sidebar-accent font-medium shadow-sm',
        )}
      >
        <Link to={page.path}>
          <span
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-200',
              isActive
                ? 'bg-primary/15 text-primary'
                : 'bg-sidebar-accent/40 text-sidebar-foreground/60 group-hover/nav:bg-sidebar-accent group-hover/nav:text-sidebar-accent-foreground',
            )}
          >
            <Icon className="size-4" />
          </span>
          <span className="truncate text-[13px]">{page.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

export function AppSidebar() {
  const data = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined
  const user = data?.user ?? null
  const role = isRole(user?.role) ? user.role : null

  const sections = DASHBOARD_SECTIONS
    .map(section => ({
      ...section,
      items: section.items.filter(page => hasPermission(role, page.permission)),
    }))
    .filter(section => section.items.length > 0)

  return (
    <Sidebar side="right">
      <SidebarHeader>
        <SidebarHeaderContent user={user} />
      </SidebarHeader>

      <SidebarContent className="gap-0.5 px-2 py-3">
        {sections.map(section => (
          <SidebarGroup key={section.id} className="p-0">
            {sections.length > 1 && (
              <SidebarGroupLabel className="px-2.5 text-[10px] font-semibold tracking-widest text-sidebar-foreground/40 uppercase">
                {section.label}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent className="px-0">
              <SidebarMenu className="gap-0.5">
                {section.items.map(page => (
                  <SidebarNavLink key={page.path} page={page} />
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

function SidebarHeaderContent({ user }: { user: AuthUser | null }) {
  const { displayName, logoSrc } = useBranding()
  const userLine = user
    ? `${user.name} · ${getRoleLabel(user.role)}`
    : 'کاربر'

  return (
    <div className="flex items-center gap-3 px-2 py-2">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15">
        <img src={logoSrc} alt="" className="size-5 object-contain" aria-hidden />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h1 className="truncate text-sm font-semibold leading-none">{displayName}</h1>
        <p className="truncate text-[10px] text-muted-foreground leading-none">{userLine}</p>
      </div>
    </div>
  )
}
