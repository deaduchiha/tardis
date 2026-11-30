import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

interface AnalyticsPanelProps {
  title: string;
  description?: string;
  className?: string;
  children: ReactNode;
  action?: ReactNode;
}

export function AnalyticsPanel({
  title,
  description,
  className,
  children,
  action,
}: AnalyticsPanelProps) {
  return (
    <Card className={cn('min-w-0 gap-4 py-5', className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-4 px-5">
        <div className="min-w-0 space-y-1.5">
          <CardTitle className="text-sm font-semibold">
            <h2>{title}</h2>
          </CardTitle>
          {description && (
            <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </CardHeader>
      <CardContent className="px-5">{children}</CardContent>
    </Card>
  );
}

export function MetricHelp({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`توضیح محاسبه ${title}`}
          className={cn(
            'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
        >
          <Info className="size-3.5" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-1.5 text-right text-xs" dir="rtl">
        <p className="font-semibold text-foreground">{title}</p>
        <div className="space-y-1 leading-relaxed text-muted-foreground">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

interface AnalyticsEmptyStateProps {
  message: string;
  className?: string;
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
  );
}

type MetricPillVariant = 'primary' | 'emerald' | 'sky' | 'orange' | 'destructive';

const metricPillVariants: Record<MetricPillVariant, string> = {
  primary: 'bg-primary/10 text-primary',
  emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  sky: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  orange: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
  destructive: 'bg-destructive/10 text-destructive',
};

interface AnalyticsMetricPillProps {
  variant?: MetricPillVariant;
  label?: string;
  value: ReactNode;
  className?: string;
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
  );
}

type RankBadgeVariant = 'primary' | 'muted' | 'orange';

const rankBadgeVariants: Record<RankBadgeVariant, string> = {
  primary: 'bg-primary/10 text-primary',
  muted: 'bg-muted text-muted-foreground',
  orange: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
};

interface AnalyticsRankBadgeProps {
  rank: number;
  variant?: RankBadgeVariant;
  className?: string;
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
  );
}
