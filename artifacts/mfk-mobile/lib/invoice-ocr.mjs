/** Map invoice text to known maintenance services. Never invent a service without a keyword in the text. */

export const INVOICE_SERVICE_KEYWORDS = {
  oil_change: ["زيت", "زيوت", "oil", "engine oil", "فلتر زيت", "oil filter"],
  air_filter: ["فلتر هواء", "فلتر الهواء", "air filter"],
  brake_inspection: ["فرامل", "فحمات", "تيل", "brake", "pads"],
  battery_check: ["بطارية", "battery"],
  transmission_fluid: ["قير", "ناقل", "جيربوكس", "transmission"],
  coolant_flush: ["تبريد", "رديتر", "coolant", "antifreeze"],
  spark_plugs: ["بواجي", "شمعات", "spark"],
  timing_belt: ["سير التواقيت", "سير التوقيت", "timing belt", "timing chain"],
  wheel_alignment: ["زوايا", "ميزان", "alignment"],
  ac_service: ["مكيف", "تكييف", "a/c", "ac service"],
  tire_rotation: ["تدوير إطارات", "تدوير كفرات", "tire rotation"],
};

function normalizeInvoiceText(value) {
  return String(value || "")
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .toLowerCase();
}

export function detectInvoiceServices(text) {
  const haystack = normalizeInvoiceText(text);
  if (!haystack.trim()) return [];
  const found = [];
  for (const [serviceType, keywords] of Object.entries(INVOICE_SERVICE_KEYWORDS)) {
    if (keywords.some((keyword) => haystack.includes(keyword.toLowerCase()))) {
      found.push(serviceType);
    }
  }
  return found;
}

function parseAmount(text) {
  const haystack = normalizeInvoiceText(text);
  const labeled =
    haystack.match(/(?:الإجمالي|المجموع|المبلغ|total|amount)\D{0,12}(\d+(?:[.,]\d{1,2})?)/i) ||
    haystack.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:ر\.?\s*س|sar|riyal)/i);
  if (!labeled) return null;
  const amount = Number(String(labeled[1]).replace(",", "."));
  return Number.isFinite(amount) && amount > 0 && amount < 1_000_000 ? Math.round(amount) : null;
}

function parseOdometer(text) {
  const haystack = normalizeInvoiceText(text);
  const match =
    haystack.match(/(?:كم|km|odometer|عداد)\D{0,8}(\d{3,7})/i) ||
    haystack.match(/(\d{3,7})\s*(?:كم|km)/i);
  if (!match) return null;
  const km = Number(match[1]);
  return Number.isFinite(km) && km > 0 && km <= 2_000_000 ? km : null;
}

function parseDate(text) {
  const haystack = String(text || "");
  const iso = haystack.match(/(20\d{2})[/-](\d{1,2})[/-](\d{1,2})/);
  const dmy = haystack.match(/(\d{1,2})[/-](\d{1,2})[/-](20\d{2})/);
  if (iso) {
    const value = `${iso[1]}-${String(iso[2]).padStart(2, "0")}-${String(iso[3]).padStart(2, "0")}`;
    return Number.isFinite(Date.parse(value)) ? value : null;
  }
  if (dmy) {
    const value = `${dmy[3]}-${String(dmy[2]).padStart(2, "0")}-${String(dmy[1]).padStart(2, "0")}`;
    return Number.isFinite(Date.parse(value)) ? value : null;
  }
  return null;
}

function parseWorkshop(text) {
  const match = String(text || "").match(/(?:ورشة|مركز|workshop)\s*[:：-]?\s*([^\n]{3,40})/i);
  const name = match?.[1]?.trim();
  return name || null;
}

export function parseInvoiceText(text) {
  const source = String(text || "").trim();
  const services = detectInvoiceServices(source);
  const fields = {
    date: parseDate(source),
    workshopName: parseWorkshop(source),
    totalSar: parseAmount(source),
    odometerKm: parseOdometer(source),
  };
  const hasField = Object.values(fields).some((value) => value != null && value !== "");
  return {
    available: services.length > 0 || hasField,
    services,
    fields: hasField || services.length ? fields : null,
  };
}

export function invoiceNotesFromParse(parsed, labels) {
  const names = (parsed?.services || []).map((type) => labels?.[type] || type);
  if (!names.length) return "";
  return `صيانات مقروءة من الفاتورة: ${names.join("، ")}`;
}

export function invoiceImmediateReadMessage(parsed, labels) {
  const names = (parsed?.services || []).map((type) => labels?.[type] || type);
  const fields = parsed?.fields || {};
  const lines = ["هذا اللي قريناه الحين من الفاتورة:"];
  if (names.length) {
    lines.push(names.map((name) => `• ${name}`).join("\n"));
  } else {
    lines.push("ما لقينا بنود صيانة واضحة.");
  }
  if (fields.date) lines.push(`التاريخ: ${fields.date}`);
  if (fields.odometerKm != null) lines.push(`الكم: ${Number(fields.odometerKm).toLocaleString("ar-SA")}`);
  if (fields.totalSar != null) lines.push(`المبلغ: ${Number(fields.totalSar).toLocaleString("ar-SA")} ر.س`);
  if (names.length) {
    lines.push("راجع البنود واحفظ عشان نحسب الموعد الجاي وننبّهك.");
  }
  return lines.join("\n");
}
