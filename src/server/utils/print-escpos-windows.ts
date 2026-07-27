/* eslint-disable node/prefer-global/process */
import { execFile } from 'node:child_process'
import { unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ORPCError } from '@orpc/server'

const execFileAsync = promisify(execFile)

function escapePowerShellSingleQuoted(value: string) {
  return value.replaceAll('\'', '\'\'')
}

/**
 * Send raw ESC/POS bytes to a Windows printer via winspool WritePrinter (RAW datatype).
 * Printer name must match Devices and Printers (Electron name or displayName).
 */
export async function printEscPosViaWindows(filePath: string, printerName: string) {
  if (process.platform !== 'win32') {
    throw new ORPCError('BAD_REQUEST', {
      message: 'چاپ خام ویندوز فقط روی win32 در دسترس است',
    })
  }

  const scriptPath = join(tmpdir(), `tardis-raw-print-${Date.now()}.ps1`)
  const printerLit = escapePowerShellSingleQuoted(printerName)
  const fileLit = escapePowerShellSingleQuoted(filePath)

  const script = `
$ErrorActionPreference = 'Stop'
$printerName = '${printerLit}'
$filePath = '${fileLit}'
if (-not (Test-Path -LiteralPath $filePath)) {
  throw "Receipt file not found: $filePath"
}
$bytes = [System.IO.File]::ReadAllBytes($filePath)
if ($bytes.Length -lt 1) {
  throw 'Receipt file is empty'
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class TardisRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
  [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

  public static string SendBytes(string szPrinterName, byte[] bytes) {
    IntPtr hPrinter = IntPtr.Zero;
    DOCINFOA di = new DOCINFOA();
    di.pDocName = "Tardis Receipt";
    di.pDataType = "RAW";
    if (!OpenPrinter(szPrinterName, out hPrinter, IntPtr.Zero))
      return "OpenPrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")";
    try {
      if (!StartDocPrinter(hPrinter, 1, di))
        return "StartDocPrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")";
      try {
        if (!StartPagePrinter(hPrinter))
          return "StartPagePrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")";
        try {
          IntPtr pBytes = Marshal.AllocCoTaskMem(bytes.Length);
          try {
            Marshal.Copy(bytes, 0, pBytes, bytes.Length);
            Int32 dwWritten = 0;
            if (!WritePrinter(hPrinter, pBytes, bytes.Length, out dwWritten))
              return "WritePrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")";
            if (dwWritten != bytes.Length)
              return "WritePrinter partial write: " + dwWritten + "/" + bytes.Length;
          } finally {
            Marshal.FreeCoTaskMem(pBytes);
          }
        } finally {
          EndPagePrinter(hPrinter);
        }
      } finally {
        EndDocPrinter(hPrinter);
      }
    } finally {
      ClosePrinter(hPrinter);
    }
    return "OK";
  }
}
"@

$result = [TardisRawPrinter]::SendBytes($printerName, $bytes)
if ($result -ne 'OK') {
  throw $result
}
Write-Output 'OK'
`.trim()

  await writeFile(scriptPath, script, 'utf8')

  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      {
        windowsHide: true,
        timeout: 60_000,
        maxBuffer: 2 * 1024 * 1024,
      },
    )

    const out = `${stdout ?? ''}${stderr ?? ''}`.trim()
    if (!out.includes('OK')) {
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: `ارسال به چاپگر ویندوز ناموفق بود${out ? `: ${out}` : ''}`,
      })
    }
  }
  catch (err) {
    if (err instanceof ORPCError)
      throw err

    const execErr = err as Error & { stderr?: string, stdout?: string }
    const detail = [
      execErr.message,
      execErr.stderr?.trim(),
      execErr.stdout?.trim(),
    ].filter(Boolean).join(' | ')

    throw new ORPCError('INTERNAL_SERVER_ERROR', {
      message: `ارسال خام به چاپگر «${printerName}» ناموفق بود. نام چاپگر، درایور و اتصال USB را بررسی کنید. (${detail})`,
      cause: err,
    })
  }
  finally {
    void unlink(scriptPath).catch(() => {})
  }
}
