import { api } from '@/server/api/client';

/**
 * Print an invoice on the host's printer. Works the same from the host and
 * from client PCs: the host loads the invoice and prints with its shared settings.
 */
export async function printInvoice(id: number) {
  return api.printers.printInvoice({ id });
}
