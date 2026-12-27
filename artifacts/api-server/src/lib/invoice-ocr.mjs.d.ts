export const INVOICE_SERVICE_KEYWORDS: Record<string, string[]>;
export function detectInvoiceServices(text: string): string[];
export function parseInvoiceText(text: string): {
  available: boolean;
  services: string[];
  fields: {
    date: string | null;
    workshopName: string | null;
    totalSar: number | null;
    odometerKm: number | null;
  } | null;
};
export function invoiceNotesFromParse(
  parsed: { services?: string[] } | null | undefined,
  labels?: Record<string, string>,
): string;
