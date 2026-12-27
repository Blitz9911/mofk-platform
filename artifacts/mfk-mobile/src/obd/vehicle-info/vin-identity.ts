const WMI: Record<string, string> = {
  "1HG": "Honda",
  JHM: "Honda",
  "2HG": "Honda",
  "1G1": "Chevrolet",
  "1G6": "Cadillac",
  "1GT": "GMC",
  "1FT": "Ford",
  "1FA": "Ford",
  WVW: "Volkswagen",
  WBA: "BMW",
  WBS: "BMW",
  WDD: "Mercedes-Benz",
  WDC: "Mercedes-Benz",
  W1K: "Mercedes-Benz",
  JT2: "Toyota",
  JTD: "Toyota",
  JTE: "Toyota",
  JTN: "Toyota",
  JTM: "Toyota",
  NMT: "Toyota",
  "4T1": "Toyota",
  "5TD": "Toyota",
  JTH: "Lexus",
  JT8: "Lexus",
  JTJ: "Lexus",
  JN1: "Nissan",
  JN8: "Nissan",
  KMH: "Hyundai",
  KM8: "Hyundai",
  "5NP": "Hyundai",
  TMA: "Hyundai",
  KNA: "Kia",
  KNM: "Kia",
  JM1: "Mazda",
  JA4: "Mitsubishi",
  "1C4": "Jeep",
  "2C3": "Dodge",
};

const VDS_MODEL: Record<string, string> = {
  BH41: "Civic",
  BZ1B: "ES",
};

export function vinMakerFamily(make: string | null | undefined): "toyota" | "hyundai" | "generic" {
  const value = (make ?? "").toLowerCase();
  if (value.includes("toyota") || value.includes("lexus")) return "toyota";
  if (value.includes("hyundai") || value.includes("kia")) return "hyundai";
  return "generic";
}

const YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789";

function yearFromCode(code: string) {
  const index = YEAR_CODES.indexOf(code.toUpperCase());
  if (index < 0) return null;
  return 2010 + index;
}

export function decodeVinIdentity(vin: string | null | undefined): {
  make: string | null;
  model: string | null;
  modelYear: number | null;
} {
  const value = (vin ?? "").trim().toUpperCase();
  if (value.length !== 17) {
    return { make: null, model: null, modelYear: null };
  }
  return {
    make: WMI[value.slice(0, 3)] ?? null,
    model: VDS_MODEL[value.slice(3, 7)] ?? null,
    modelYear: yearFromCode(value[9] ?? ""),
  };
}
