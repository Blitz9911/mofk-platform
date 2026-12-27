/** Fill empty vehicle identity/odometer from OBD. Never overwrite a value the user already saved. */

const PLACEHOLDERS = new Set(["", "-", "—", "n/a", "na", "unknown", "غير محدد", "غير معروف"]);

export function isUnsetVehicleField(value) {
  if (value == null) return true;
  if (typeof value === "number") return !Number.isFinite(value) || value <= 0;
  const text = String(value).trim().toLowerCase();
  return !text || PLACEHOLDERS.has(text);
}

const MAKE_KEYS = {
  Honda: "honda",
  Toyota: "toyota",
  Lexus: "lexus",
  Hyundai: "hyundai",
  Kia: "kia",
  Nissan: "nissan",
  Ford: "ford",
  Chevrolet: "chevrolet",
  BMW: "bmw",
  "Mercedes-Benz": "mercedes",
  Volkswagen: "volkswagen",
  Mazda: "mazda",
  Mitsubishi: "mitsubishi",
  GMC: "gmc",
  Jeep: "jeep",
  Dodge: "dodge",
  Audi: "audi",
  Volvo: "volvo",
  Infiniti: "infiniti",
  Cadillac: "cadillac",
  Suzuki: "suzuki",
};

const MODEL_AR = {
  Civic: "سيفيك",
  Accord: "أكورد",
  Camry: "كامري",
  Corolla: "كورولا",
  ES: "ES 350",
  "ES 350": "ES 350",
  RX: "RX 350",
  LX: "LX 570",
  Sonata: "سوناتا",
  Elantra: "إيلانترا",
  Altima: "التيما",
  Patrol: "باترول",
};

export function arabicMakeName(make) {
  const names = {
    Honda: "هوندا",
    Toyota: "تويوتا",
    Lexus: "لكزس",
    Hyundai: "هيونداي",
    Kia: "كيا",
    Nissan: "نيسان",
    Ford: "فورد",
    Chevrolet: "شيفروليه",
    BMW: "بي إم دبليو",
    "Mercedes-Benz": "مرسيدس",
    Volkswagen: "فولكسفاغن",
    Mazda: "مازدا",
    Mitsubishi: "ميتسوبيشي",
    GMC: "جي إم سي",
    Jeep: "جيب",
    Dodge: "دودج",
    Audi: "أودي",
    Volvo: "فولفو",
    Infiniti: "إنفينيتي",
    Cadillac: "كاديلاك",
    Suzuki: "سوزوكي",
  };
  return names[make] || make || null;
}

export function arabicModelName(model) {
  const value = String(model || "").trim();
  if (!value) return null;
  return MODEL_AR[value] || value;
}

export function readingFromVehicleInfo(vehicleInfo, liveReadings) {
  const fields = Array.isArray(vehicleInfo?.fields) ? vehicleInfo.fields : [];
  const field = (key) => fields.find((item) => item.key === key)?.value ?? null;
  const vin = String(vehicleInfo?.vin || field("vin") || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  const yearRaw = field("modelYear");
  const odometerRaw = field("odometerKm") ?? liveReadings?.["01A6"]?.value;
  const year = Number(yearRaw);
  const odometerKm = Number(odometerRaw);
  return {
    vin: vin.length === 17 ? vin : null,
    make: field("make") || null,
    model: field("model") || null,
    year: Number.isFinite(year) && year >= 1990 ? year : null,
    odometerKm: Number.isFinite(odometerKm) && odometerKm > 0 ? Math.round(odometerKm) : null,
  };
}

function matchBrand(make, brands) {
  const arabic = arabicMakeName(make);
  if (!arabic) return { makeKey: "", makeOther: "", makeLabel: "" };
  const entries = Object.entries(brands || {});
  const byKey = MAKE_KEYS[make];
  if (byKey && brands?.[byKey]) {
    return { makeKey: byKey, makeOther: "", makeLabel: brands[byKey].label };
  }
  const byLabel = entries.find(([, brand]) => brand.label === arabic || brand.label === make);
  if (byLabel) {
    return { makeKey: byLabel[0], makeOther: "", makeLabel: byLabel[1].label };
  }
  return { makeKey: "other", makeOther: arabic, makeLabel: arabic };
}

function matchModel(model, models) {
  const value = arabicModelName(model);
  if (!value) return { model: "", modelOther: false };
  const list = Array.isArray(models) ? models : [];
  const exact = list.find(
    (item) => item === value || item.toLowerCase() === String(model).toLowerCase(),
  );
  if (exact) return { model: exact, modelOther: false };
  const partial = list.find((item) => {
    const left = String(item).toLowerCase();
    const right = String(value).toLowerCase();
    return left.includes(right) || right.includes(left);
  });
  if (partial) return { model: partial, modelOther: false };
  return { model: value, modelOther: true };
}

export function buildAddVehicleDraft(reading, brands) {
  const brand = matchBrand(reading?.make, brands);
  const models =
    brand.makeKey && brand.makeKey !== "other" ? brands?.[brand.makeKey]?.models ?? [] : [];
  const model = matchModel(reading?.model, models);
  const year = Number(reading?.year);
  const odometerKm = Number(reading?.odometerKm);
  const vin = String(reading?.vin || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  return {
    makeKey: brand.makeKey,
    makeOther: brand.makeOther,
    makeLabel: brand.makeLabel,
    model: model.model,
    modelOther: model.modelOther,
    year: Number.isFinite(year) && year >= 1990 ? year : null,
    odometerKm: Number.isFinite(odometerKm) && odometerKm > 0 ? String(Math.round(odometerKm)) : "",
    vin: vin.length === 17 ? vin : "",
  };
}

function normalizeVin(vin) {
  return String(vin || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
}

export function findVehicleByVin(vehicles, vin) {
  const list = Array.isArray(vehicles) ? vehicles : [];
  const normalized = normalizeVin(vin);
  if (normalized.length !== 17) return null;
  return (
    list.find(
      (item) => normalizeVin(item?.vin) === normalized,
    ) ?? null
  );
}

export function pickVehicleForObdFill(vehicles, vin) {
  const list = Array.isArray(vehicles) ? vehicles : [];
  const match = findVehicleByVin(list, vin);
  if (match) return match;
  if (list.length === 1) return list[0];
  return null;
}

export function buildObdVehicleFillPatch(vehicle, reading) {
  if (!vehicle?.id) return null;
  const patch = {};
  const vin = String(reading?.vin || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  if (vin.length === 17 && isUnsetVehicleField(vehicle.vin)) patch.vin = vin;

  const make = arabicMakeName(reading?.make) || reading?.make || null;
  if (make && isUnsetVehicleField(vehicle.make)) patch.make = make;

  const model = arabicModelName(reading?.model) || (reading?.model ? String(reading.model).trim() : "");
  if (model && isUnsetVehicleField(vehicle.model)) patch.model = model;

  const year = Number(reading?.year);
  if (Number.isFinite(year) && year >= 1990 && year <= new Date().getFullYear() + 1 && isUnsetVehicleField(vehicle.year)) {
    patch.year = year;
  }

  const odometerKm = Number(reading?.odometerKm);
  const previous = Number(vehicle.odometerKm ?? 0);
  if (Number.isFinite(odometerKm) && odometerKm > 0 && odometerKm <= 2_000_000) {
    if (previous <= 0 || odometerKm >= previous) patch.odometerKm = Math.round(odometerKm);
  }

  return Object.keys(patch).length ? patch : null;
}

export function buildObdVehicleCreateBody(reading) {
  const vin = String(reading?.vin || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  const make = arabicMakeName(reading?.make) || reading?.make || null;
  const model = arabicModelName(reading?.model) || (reading?.model ? String(reading.model).trim() : "") || null;
  const year = Number(reading?.year);
  const odometerKm = Number(reading?.odometerKm);
  if (!make && vin.length !== 17) return null;
  return {
    make: make || "غير محدد",
    model: model || "غير محدد",
    year: Number.isFinite(year) && year >= 1990 ? year : new Date().getFullYear(),
    vin: vin.length === 17 ? vin : undefined,
    odometerKm: Number.isFinite(odometerKm) && odometerKm > 0 ? Math.round(odometerKm) : 0,
    fuelType: "petrol",
  };
}
