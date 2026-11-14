import type { DiscoveredHost } from '@/server/network/discovery';

export type ReconnectResult =
  | { ok: true; changed: boolean; hostUrl: string | null }
  | {
      ok: false;
      reason: 'none' | 'paired-not-found' | 'ambiguous' | 'verify-failed';
      found: DiscoveredHost[];
    };

export type ConnectHostResult =
  | { ok: true; host: DiscoveredHost; modeChanged: boolean }
  | { ok: false; error: string };
