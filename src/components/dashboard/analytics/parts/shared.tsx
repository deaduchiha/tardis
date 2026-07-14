import type { ReactNode } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface AnalyticsPanelProps {
  title: string
  description?: string
  className?: string
  children: ReactNode
}

export function AnalyticsPanel({
  title,
  description,
  className,
  children,
}: AnalyticsPanelProps) {
  return (
    <Card className={cn('shadow-sm ring-1 ring-border/50', className)}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

interface AnalyticsEmptyStateProps {
  message: string
  className?: string
}

export function AnalyticsEmptyState({ message, className }: AnalyticsEmptyStateProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-lg border border-dashed bg-muted/20',
        className,
      )}
    >
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

type MetricPillVariant = 'primary' | 'emerald' | 'sky' | 'orange' | 'destructive'

const metricPillVariants: Record<MetricPillVariant, string> = {
  primary: 'bg-primary/10 text-primary',
  emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  sky: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  orange: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
  destructive: 'bg-destructive/10 text-destructive',
}

interface AnalyticsMetricPillProps {
  variant?: MetricPillVariant
  label?: string
  value: ReactNode
  className?: string
}

export function AnalyticsMetricPill({
  variant = 'primary',
  label,
  value,
  className,
}: AnalyticsMetricPillProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium',
        metricPillVariants[variant],
        className,
      )}
    >
      {label && <span>{label}</span>}
      <span className="font-semibold">{value}</span>
    </span>
  )
}

type RankBadgeVariant = 'primary' | 'muted' | 'orange'

const rankBadgeVariants: Record<RankBadgeVariant, string> = {
  primary: 'bg-primary/10 text-primary',
  muted: 'bg-muted text-muted-foreground',
  orange: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
}

interface AnalyticsRankBadgeProps {
  rank: number
  variant?: RankBadgeVariant
  className?: string
}

export function AnalyticsRankBadge({
  rank,
  variant = 'primary',
  className,
}: AnalyticsRankBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold',
        rankBadgeVariants[variant],
        className,
      )}
    >
      {rank}
    </span>
  )
}
