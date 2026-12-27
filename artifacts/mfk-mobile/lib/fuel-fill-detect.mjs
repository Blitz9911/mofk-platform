/** Detect a pump fill from a live fuel-level jump. Never invent a fill from noise. */

export const MIN_FILL_JUMP_PCT = 8;
export const DEFAULT_TANK_LITERS = 55;
export const AUTO_FILL_COOLDOWN_MS = 30 * 60 * 1000;

/** Official Saudi petrol prices. Fuel logging is petrol only (91 / 95). */
export const OFFICIAL_FUEL_PRICES_SAR = {
  "91": 2.18,
  "95": 2.33,
};

export function isPetrolFuelType(fuelType) {
  const type = String(fuelType || "").toLowerCase();
  return type !== "diesel";
}

export function officialPricePerLiter(grade) {
  return String(grade || "") === "95" ? OFFICIAL_FUEL_PRICES_SAR["95"] : OFFICIAL_FUEL_PRICES_SAR["91"];
}

export function fuelGradeFromVehicle(fuelType, lastLog) {
  if (!isPetrolFuelType(fuelType)) return "91";
  const last = String(lastLog?.fuelGrade || lastLog?.fuel_grade || "");
  return last === "95" ? "95" : "91";
}

function finitePct(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

export function detectFuelFillFromLive({
  previousPct,
  currentPct,
  speedKmh = null,
  tankLiters = null,
  now = Date.now(),
  lastAutoFillAt = null,
} = {}) {
  const prev = finitePct(previousPct);
  const curr = finitePct(currentPct);
  if (prev == null || curr == null) return null;
  if (speedKmh != null && Number.isFinite(Number(speedKmh)) && Number(speedKmh) > 8) return null;
  if (lastAutoFillAt && now - Number(lastAutoFillAt) < AUTO_FILL_COOLDOWN_MS) return null;

  const delta = curr - prev;
  if (delta < MIN_FILL_JUMP_PCT) return null;

  const configured = Number(tankLiters);
  const tank =
    Number.isFinite(configured) && configured >= 20 && configured <= 150 ? configured : DEFAULT_TANK_LITERS;
  const liters = Math.round((delta / 100) * tank * 10) / 10;
  if (liters < 2) return null;

  return {
    deltaPct: Math.round(delta),
    fromPct: Math.round(prev),
    toPct: Math.round(curr),
    liters,
    isFull: curr >= 95,
    tankLiters: tank,
    usedDefaultTank: !(Number.isFinite(configured) && configured >= 20 && configured <= 150),
  };
}

export function recentlyAutoLogged(lastLog, now = Date.now()) {
  const notes = String(lastLog?.notes || "");
  if (!notes.includes("تلقائية")) return false;
  const at = lastLog?.filledAt || lastLog?.filled_at;
  const time = at ? new Date(at).getTime() : NaN;
  return Number.isFinite(time) && now - time < AUTO_FILL_COOLDOWN_MS;
}

export function tankLitersFromLastFullFill(lastLog) {
  const liters = Number(lastLog?.liters);
  if (!lastLog || lastLog.isFull === false) return null;
  if (!Number.isFinite(liters) || liters < 20 || liters > 150) return null;
  return Math.round(liters);
}

export function buildAutoFuelLogBody({ vehicleId, odometerKm, fill, lastLog, fuelType } = {}) {
  if (!isPetrolFuelType(fuelType)) return null;
  if (!vehicleId || !fill) return null;
  const km = Number(odometerKm);
  if (!Number.isFinite(km) || km <= 0) return null;

  const fuelGrade = fuelGradeFromVehicle(fuelType, lastLog);
  const pricePerLiterSar = officialPricePerLiter(fuelGrade);
  const tankNote = fill.usedDefaultTank ? `سعة تقديرية ${fill.tankLiters} لتر` : `سعة من آخر تعبئة كاملة ${fill.tankLiters} لتر`;

  return {
    vehicleId,
    odometerKm: Math.round(km),
    liters: fill.liters,
    pricePerLiterSar,
    fuelGrade,
    isFull: fill.isFull,
    filledAt: new Date().toISOString(),
    source: "obd_live",
    stationNameAr: null,
    notes: `تعبئة تلقائية من قراءة القطعة (+${fill.deltaPct}% من ${fill.fromPct} إلى ${fill.toPct}). الكمية ${fill.liters} لتر تقديرية — ${tankNote}. السعر ${pricePerLiterSar} ر.س حسب تسعيرة ${fuelGrade}.`,
  };
}
