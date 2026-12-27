import { toSafeMobileRoute } from "./notification-destinations.mjs";

export const DESTINATION_BY_TYPE = {
  maintenance_upcoming: "/maintenance",
  maintenance_overdue: "/maintenance",
  maintenance_completed: "/maintenance",
  odometer_review: "/maintenance",
  recommendation_new: "/recommendations",
  recommendation_priority: "/recommendations",
  dtc_new: "/dtc",
  dtc_reappeared: "/dtc",
  document_insurance: "/vehicles",
  document_registration: "/vehicles",
  document_inspection: "/vehicles",
  obd_pair_success: "/device-binding",
  obd_pair_error: "/device-binding",
  subscription_activated: "/(tabs)/subscription-tab",
  subscription_renewal: "/(tabs)/subscription-tab",
  subscription_expired: "/(tabs)/subscription-tab",
  subscription_payment_failed: "/(tabs)/subscription-tab",
  push_probe: "/(tabs)",
  uat_self_test: "/(tabs)",
  fuel_low: "/fuel",
  fuel_filled: "/fuel",
  coolant_high: "/recommendations",
  battery_low: "/recommendations",
};

function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function extractNotificationNavigation(content = {}, trigger = {}) {
  const data = asRecord(content.data);
  const payload = asRecord(trigger.payload);
  const nested = asRecord(data.body);
  const nestedPayload = asRecord(payload.body);
  const merged = { ...payload, ...nestedPayload, ...data, ...nested };
  const type = typeof merged.type === "string" ? merged.type : null;
  const notificationId =
    typeof merged.notificationId === "string"
      ? merged.notificationId
      : typeof merged.id === "string"
        ? merged.id
        : undefined;
  const rawUrl =
    (typeof merged.route === "string" && merged.route) ||
    (typeof merged.actionUrl === "string" && merged.actionUrl) ||
    (typeof merged.url === "string" && merged.url) ||
    (type && DESTINATION_BY_TYPE[type]) ||
    null;
  return {
    actionUrl: toSafeMobileRoute(rawUrl),
    notificationId,
    type,
    entityId: typeof merged.entityId === "string" ? merged.entityId : undefined,
    schemaVersion: merged.schemaVersion ?? 1,
  };
}
