// src/lib/report-error.ts
export function reportClientError(error: unknown, context = 'renderer') {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  window.electronAPI?.logClientError?.({ message, context, stack });
}
