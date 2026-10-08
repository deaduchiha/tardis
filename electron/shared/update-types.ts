export type AppUpdateStatus
  = | { status: 'idle' }
    | { status: 'disabled', reason: string }
    | { status: 'checking' }
    | { status: 'available', version: string }
    | { status: 'not-available', version: string }
    | { status: 'downloading', percent: number, version?: string }
    | { status: 'downloaded', version: string }
    | { status: 'error', message: string }
