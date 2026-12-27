import { lockScreenCopy } from "./lock-screen-copy.mjs";

const DESTINATIONS = {
  fuel_low: "/fuel",
  fuel_filled: "/fuel",
  coolant_high: "/recommendations",
  battery_low: "/recommendations",
  dtc_new: "/dtc",
  dtc_reappeared: "/dtc",
  maintenance_upcoming: "/maintenance",
  maintenance_overdue: "/maintenance",
};

export function insightNotificationRow({ userId, vehicleId, type, severity, suffix }) {
  const copy = lockScreenCopy(type);
  const key = suffix ? `${type}-${vehicleId}-${suffix}` : `${type}-${vehicleId}`;
  return {
    id: key,
    user_id: userId,
    vehicle_id: vehicleId,
    type,
    severity,
    title_ar: copy.title,
    body_ar: copy.body,
    action_url: DESTINATIONS[type] || "/notifications",
    dedupe_key: ["mofk", type, vehicleId, suffix || "na"].join(":"),
    is_read: false,
    created_at: new Date().toISOString(),
  };
}

export function insightAlertsFromTelemetry(userId, vehicleId, latest) {
  if (!latest) return [];
  const rows = [];
  if (latest.fuelLevelPct != null && Number(latest.fuelLevelPct) <= 15) {
    rows.push(insightNotificationRow({ userId, vehicleId, type: "fuel_low", severity: "warning" }));
  }
  if (latest.coolantTemp != null && Number(latest.coolantTemp) >= 105) {
    rows.push(insightNotificationRow({ userId, vehicleId, type: "coolant_high", severity: "critical" }));
  }
  if (latest.batteryV != null && Number(latest.batteryV) > 0 && Number(latest.batteryV) < 12.2) {
    rows.push(insightNotificationRow({ userId, vehicleId, type: "battery_low", severity: "warning" }));
  }
  return rows;
}

export function insightAlertsFromDtcs(userId, vehicleId, codes) {
  return (codes || [])
    .map((item) => String(item?.code || item || "").toUpperCase())
    .filter((code) => /^[PCBU][0-9A-F]{4}$/.test(code))
    .map((code) =>
      insightNotificationRow({
        userId,
        vehicleId,
        type: "dtc_new",
        severity: "warning",
        suffix: code,
      }),
    );
}

export function liveAlertTypesFromTelemetry(latest) {
  return insightAlertsFromTelemetry("u", "v", latest).map((row) => row.type);
}
