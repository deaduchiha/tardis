import type { ConnectHostResult, DiscoveredHost } from '@/server/api/client';
import { RiComputerLine, RiLoader4Line, RiRefreshLine, RiWifiLine } from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { queryClient } from '@/query-client';
import { clearApiBaseUrlCache } from '@/server/api/client';

const SOURCE_LABEL: Record<DiscoveredHost['source'], string> = {
  'last-url': 'آدرس قبلی',
  hostname: 'نام کامپیوتر',
  broadcast: 'جستجوی شبکه',
  'subnet-scan': 'اسکن شبکه',
  manual: 'دستی',
};

interface HostPickerProps {
  /** Called after this machine is bound to a host (main may relaunch the app). */
  onConnected?: (result: Extract<ConnectHostResult, { ok: true }>) => void;
  /** Currently paired host, highlighted in the list. */
  currentHostId?: string;
}

/** Finds Tardis hosts on the LAN / Wi‑Fi and lets the user connect, or enter an address manually. */
export function HostPicker({ onConnected, currentHostId }: HostPickerProps) {
  const [manualUrl, setManualUrl] = useState('');

  const discovery = useQuery({
    queryKey: ['discover-hosts'],
    queryFn: async () => {
      if (!window.electronAPI?.discoverHosts) return [];
      return window.electronAPI.discoverHosts();
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const connect = useMutation({
    mutationFn: async (url: string) => {
      if (!window.electronAPI?.connectHost) throw new Error('Electron API unavailable');
      const result = await window.electronAPI.connectHost(url);
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess(result) {
      clearApiBaseUrlCache();
      void queryClient.invalidateQueries();
      toast.success(`به میزبان ${result.host.hostName ?? result.host.address} وصل شد`);
      onConnected?.(result);
    },
    onError(err: Error) {
      toast.error(err.message || 'اتصال ناموفق بود');
    },
  });

  const hosts = discovery.data ?? [];
  const searching = discovery.isFetching;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <RiWifiLine className="size-4 text-muted-foreground" />
          میزبان‌های پیدا شده در شبکه
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={searching}
          onClick={() => discovery.refetch()}
        >
          <RiRefreshLine className={cn('size-3.5', searching && 'animate-spin')} />
          <span className="mr-1">جستجوی دوباره</span>
        </Button>
      </div>

      {searching && hosts.length === 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
          <RiLoader4Line className="size-4 animate-spin" />
          در حال جستجوی سیستم میزبان در شبکه (Wi‑Fi / LAN)… چند ثانیه صبر کنید.
        </div>
      )}

      {hosts.length > 0 && (
        <ul className="space-y-2">
          {hosts.map((host) => (
            <li
              key={host.hostId}
              className={cn(
                'flex items-center justify-between gap-3 rounded-lg border p-3',
                host.hostId === currentHostId && 'border-primary/50 bg-primary/5',
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <RiComputerLine className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium" dir="ltr">
                    {host.hostName ?? host.address}
                  </p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground" dir="ltr">
                    {host.url}
                    {host.version ? ` · v${host.version}` : ''}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {SOURCE_LABEL[host.source]}
                    {host.hostId === currentHostId ? ' · میزبان فعلی' : ''}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={connect.isPending}
                onClick={() => connect.mutate(host.url)}
              >
                اتصال
              </Button>
            </li>
          ))}
        </ul>
      )}

      {!searching && hosts.length === 0 && (
        <div className="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-900 dark:text-amber-200">
          <p className="font-medium">هیچ میزبانی پیدا نشد. موارد زیر را بررسی کنید:</p>
          <ul className="list-inside list-disc space-y-0.5">
            <li>برنامه روی سیستم میزبان باز و در حالت «میزبان» باشد.</li>
            <li>هر دو سیستم به یک مودم / شبکه Wi‑Fi وصل باشند (شبکه مهمان یا Guest نباشد).</li>
            <li>گزینه «AP Isolation / Client Isolation» در تنظیمات مودم خاموش باشد.</li>
            <li>فایروال ویندوز روی میزبان، برنامه را مسدود نکرده باشد.</li>
          </ul>
        </div>
      )}

      <div className="space-y-1.5 border-t pt-3">
        <label className="text-xs font-medium" htmlFor="manual-host-url">
          ورود دستی آدرس میزبان
        </label>
        <div className="flex gap-2">
          <Input
            id="manual-host-url"
            className="text-left font-mono"
            dir="ltr"
            placeholder="192.168.1.20:4317"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            disabled={connect.isPending || !manualUrl.trim()}
            onClick={() => connect.mutate(manualUrl.trim())}
          >
            {connect.isPending ? '…' : 'اتصال'}
          </Button>
        </div>
      </div>
    </div>
  );
}
