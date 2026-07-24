import type { DashboardNavGroup, DashboardPage } from '@/constants/dashboard-pages'
import type { AuthUser } from '@/server/utils/session'
import { Link, useLocation, useRouteLoaderData } from 'react-router'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
} from '@/components/ui/sidebar'
import {
  DASHBOARD_SECTIONS,
  isDashboardNavGroup,
} from '@/constants/dashboard-pages'
import { getRoleLabel, hasPermission, isRole } from '@/constants/permissions'
import { useBranding } from '@/hooks/use-branding'
import { cn } from '@/lib/utils'
import { ModeToggle } from '../mode-toggle'
import Logout from './logout'

function isNavActive(pathname: string, path: string, siblingPaths: string[] = []) {
  if (path === '/dashboard')
    return pathname === '/dashboard' || pathname === '/dashboard/'

  // Prefer a longer sibling (e.g. /dashboard/parts/analytics over /dashboard/parts)
  const longerSiblingMatches = siblingPaths.some(
    sibling =>
      sibling !== path
      && sibling.length > path.length
      && sibling.startsWith(`${path}/`)
      && (pathname === sibling || pathname.startsWith(`${sibling}/`)),
  )
  if (longerSiblingMatches)
    return false

  return pathname === path || pathname.startsWith(`${path}/`)
}

function NavIcon({
  icon: Icon,
  active,
}: {
  icon: DashboardPage['Icon']
  active?: boolean
}) {
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors',
        active
          ? 'bg-primary/15 text-primary'
          : 'bg-sidebar-accent/50 text-sidebar-foreground/70',
      )}
    >
      <Icon className="size-4" />
    </span>
  )
}

function SidebarNavLink({ page }: { page: DashboardPage }) {
  const { pathname } = useLocation()
  const isActive = isNavActive(pathname, page.path)

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActive}
        tooltip={page.label}
        size="lg"
        className={cn(
          'rounded-xl px-2.5',
          isActive && 'bg-sidebar-accent font-medium',
        )}
      >
        <Link to={page.path}>
          <NavIcon icon={page.Icon} active={isActive} />
          <span>{page.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function SidebarNavGroup({ group }: { group: DashboardNavGroup }) {
  const { pathname } = useLocation()
  const siblingPaths = group.children.map(child => child.path)
  const childActive = group.children.some(child =>
    isNavActive(pathname, child.path, siblingPaths),
  )

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="lg"
        tooltip={group.label}
        isActive={childActive}
        className="pointer-events-none rounded-xl px-2.5"
      >
        <NavIcon icon={group.Icon} active={childActive} />
        <span>{group.label}</span>
      </SidebarMenuButton>
      <SidebarMenuSub className="me-0 ms-2 gap-1 border-s-0 pe-0 ps-2 py-1">
        {group.children.map((page) => {
          const isActive = isNavActive(pathname, page.path, siblingPaths)
          return (
            <SidebarMenuSubItem key={page.path}>
              <SidebarMenuSubButton
                asChild
                isActive={isActive}
                size="md"
                className="h-9 rounded-lg px-2.5"
              >
                <Link to={page.path}>
                  <NavIcon icon={page.Icon} active={isActive} />
                  <span>{page.label}</span>
                </Link>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          )
        })}
      </SidebarMenuSub>
    </SidebarMenuItem>
  )
}

function BrandHeader({ user }: { user: AuthUser | null }) {
  const { displayName, logoSrc } = useBranding()
  const userLine = user
    ? `${user.name} · ${getRoleLabel(user.role)}`
    : 'کاربر'

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton size="lg" className="pointer-events-none">
          <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <img src={logoSrc} alt="" className="size-4 object-contain" aria-hidden />
          </div>
          <div className="grid flex-1 text-start text-sm leading-tight">
            <span className="truncate font-semibold">{displayName}</span>
            <span className="truncate text-xs">{userLine}</span>
          </div>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const data = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined
  const user = data?.user ?? null
  const role = isRole(user?.role) ? user.role : null

  const sections = DASHBOARD_SECTIONS
    .map(section => ({
      ...section,
      items: section.items
        .map((item) => {
          if (!isDashboardNavGroup(item))
            return hasPermission(role, item.permission) ? item : null

          const children = item.children.filter(child =>
            hasPermission(role, child.permission),
          )
          if (children.length === 0)
            return null
          return { ...item, children }
        })
        .filter((item): item is NonNullable<typeof item> => item != null),
    }))
    .filter(section => section.items.length > 0)

  return (
    <Sidebar collapsible="icon" side="right" {...props}>
      <SidebarHeader>
        <BrandHeader user={user} />
      </SidebarHeader>

      <SidebarContent className="gap-2 px-2 py-3">
        {sections.map(section => (
          <SidebarGroup key={section.id} className="p-0">
            <SidebarGroupLabel className="px-2.5">{section.label}</SidebarGroupLabel>
            <SidebarMenu className="gap-1.5">
              {section.items.map(item =>
                isDashboardNavGroup(item)
                  ? <SidebarNavGroup key={item.id} group={item} />
                  : <SidebarNavLink key={item.path} page={item} />,
              )}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="flex flex-row gap-2">
        <div className="flex-1">
          <Logout />
        </div>
        <ModeToggle />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
