/* eslint-disable no-await-in-loop -- Each pagination request depends on the preceding response. */
export class SmsProviderError extends Error {
  constructor(
    public code: number,
    public ambiguous = false,
  ) {
    super(
      code === 418
        ? 'اعتبار کاوه‌نگار کافی نیست'
        : code === 403 || code === 401
          ? 'کلید یا حساب کاوه‌نگار معتبر نیست'
          : `خطای سرویس پیامک (${code})`,
    );
  }
}
export interface ProviderEntry {
  messageid: number;
  localid?: string | number;
  receptor: string;
  status: number;
  cost?: number;
  remaincredit?: number;
  number?: string;
  sender?: string;
  message?: string;
}
export class Kavenegar {
  constructor(
    private key: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}
  async call(
    method: string,
    values: Record<string, string> = {},
  ): Promise<{ entries: ProviderEntry[]; metadata?: { totalpages?: number } }> {
    let response: Response;
    try {
      response = await this.fetchImpl(
        `https://api.kavenegar.com/v1/${encodeURIComponent(this.key)}/${method}.json`,
        {
          method: 'POST',
          body: new URLSearchParams(values),
          signal: AbortSignal.timeout(20_000),
        },
      );
    } catch {
      throw new SmsProviderError(0, true);
    }
    let result: {
      return?: { status: number };
      entries?: ProviderEntry[] | ProviderEntry;
      metadata?: { totalpages?: number };
    };
    try {
      result = await response.json();
    } catch {
      throw new SmsProviderError(response.status, true);
    }
    if (!response.ok || result.return?.status !== 200) {
      const code = result.return?.status ?? response.status;
      throw new SmsProviderError(code, response.status >= 500 || code >= 500);
    }
    return {
      entries: Array.isArray(result.entries)
        ? result.entries
        : result.entries
          ? [result.entries]
          : [],
      metadata: result.metadata,
    };
  }
  async balance() {
    return (await this.call('account/info')).entries[0]?.remaincredit ?? 0;
  }
  async send(sender: string, rows: { phone: string; text: string; localId: string }[]) {
    return (
      await this.call('sms/sendarray', {
        sender: JSON.stringify(rows.map(() => sender)),
        receptor: JSON.stringify(rows.map((r) => r.phone)),
        message: JSON.stringify(rows.map((r) => r.text)),
        localmessageids: rows.map((r) => r.localId).join(','),
      })
    ).entries;
  }
  async status(ids: string[], local = false) {
    return (
      await this.call(local ? 'sms/statuslocalmessageid' : 'sms/status', {
        [local ? 'localid' : 'messageid']: ids.join(','),
      })
    ).entries;
  }
  async blocked(sender: string) {
    const numbers: string[] = [];
    for (let page = 1; page <= 10000; page++) {
      const data = await this.call('line/blocked/list', {
        linenumber: sender,
        pagenumber: String(page),
        startdate: '0',
      });
      numbers.push(...data.entries.map((r) => r.number ?? '').filter(Boolean));
      if (page >= Number(data.metadata?.totalpages ?? 1)) return numbers;
    }
    throw new SmsProviderError(414);
  }
  async inbox(sender: string) {
    return (await this.call('sms/receive', { linenumber: sender, isread: '0' })).entries;
  }
}
export function deliveryState(status: number) {
  if (status === 10) return 'delivered';
  if ([6, 11, 13, 14, 100].includes(status)) return 'failed';
  return 'accepted';
}
