import type { DashboardNavGroup, DashboardPage } from '@/constants/dashboard-pages'
import type { AuthUser } from '@/server/utils/session'
import { ChevronLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useRouteLoaderData } from 'react-router'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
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
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  SidebarSeparator,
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

function SidebarNavLink({
  page,
  siblingPaths = [],
}: {
  page: DashboardPage
  siblingPaths?: string[]
}) {
  const { pathname } = useLocation()
  const isActive = isNavActive(pathname, page.path, siblingPaths)
  const Icon = page.Icon

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} tooltip={page.label}>
        <Link to={page.path}>
          <Icon />
          <span>{page.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function SidebarNavGroupItem({ group }: { group: DashboardNavGroup }) {
  const { pathname } = useLocation()
  const siblingPaths = group.children.map(child => child.path)
  const childActive = group.children.some(child =>
    isNavActive(pathname, child.path, siblingPaths),
  )
  const [open, setOpen] = useState(childActive)
  const Icon = group.Icon

  useEffect(() => {
    if (childActive)
      setOpen(true)
  }, [childActive])

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton
            tooltip={group.label}
            isActive={childActive}
          >
            <Icon />
            <span>{group.label}</span>
            <ChevronLeft
              className={cn(
                'ms-auto size-4 transition-transform duration-200',
                open && '-rotate-90',
              )}
            />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {group.children.map((page) => {
              const isActive = isNavActive(pathname, page.path, siblingPaths)
              const ChildIcon = page.Icon
              return (
                <SidebarMenuSubItem key={page.path}>
                  <SidebarMenuSubButton asChild isActive={isActive}>
                    <Link to={page.path}>
                      <ChildIcon />
                      <span>{page.label}</span>
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              )
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  )
}

function BrandHeader({ user }: { user: AuthUser | null }) {
  const { displayName, logoSrc } = useBranding()
  const roleLabel = user && isRole(user.role) ? getRoleLabel(user.role) : null

  return (
    <div className="flex items-center gap-3 px-2 py-1.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
      <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
        <img src={logoSrc} alt="" className="size-4 object-contain" aria-hidden />
      </div>
      <div className="grid min-w-0 flex-1 text-start leading-tight group-data-[collapsible=icon]:hidden">
        <span className="truncate text-sm font-semibold">{displayName}</span>
        <span className="truncate text-xs text-muted-foreground">
          {user?.name ?? 'کاربر'}
          {roleLabel ? ` · ${roleLabel}` : ''}
        </span>
      </div>
    </div>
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
          // Single visible child → promote to a flat link (less nesting noise)
          if (children.length === 1)
            return children[0]!
          return { ...item, children }
        })
        .filter((item): item is NonNullable<typeof item> => item != null),
    }))
    .filter(section => section.items.length > 0)

  return (
    <Sidebar collapsible="icon" side="right" {...props}>
      <SidebarHeader className="border-b border-sidebar-border">
        <BrandHeader user={user} />
      </SidebarHeader>

      <SidebarContent>
        {sections.map((section, index) => (
          <SidebarGroup key={section.id}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map(item =>
                  isDashboardNavGroup(item)
                    ? <SidebarNavGroupItem key={item.id} group={item} />
                    : <SidebarNavLink key={item.path} page={item} />,
                )}
              </SidebarMenu>
            </SidebarGroupContent>
            {index < sections.length - 1 && (
              <SidebarSeparator className="mx-0 mt-2" />
            )}
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border gap-2">
        <div className="flex items-center gap-1 px-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:w-full">
            <SidebarMenu>
              <SidebarMenuItem>
                <Logout />
              </SidebarMenuItem>
            </SidebarMenu>
          </div>
          <ModeToggle />
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
