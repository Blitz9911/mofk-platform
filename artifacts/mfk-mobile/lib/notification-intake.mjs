import { toSafeMobileRoute } from "./notification-destinations.mjs";

const seen = [];
const SEEN_LIMIT = 40;
let inFlight = false;

export function notificationNavigationKey(nav = {}) {
  return `${nav.notificationId || "none"}::${nav.actionUrl || ""}`;
}

export function claimNotificationNavigation(nav) {
  if (!nav?.actionUrl) return { ok: false, reason: "empty" };
  const key = notificationNavigationKey(nav);
  if (seen.includes(key)) return { ok: false, reason: "duplicate" };
  seen.push(key);
  if (seen.length > SEEN_LIMIT) seen.shift();
  return { ok: true, key };
}

export function beginNotificationIntake() {
  if (inFlight) return false;
  inFlight = true;
  return true;
}

export function endNotificationIntake() {
  inFlight = false;
}

export function resetNotificationIntakeForTests() {
  seen.length = 0;
  inFlight = false;
}

export function safePendingRoute(nav) {
  if (!nav) return null;
  const actionUrl = toSafeMobileRoute(nav.actionUrl);
  return {
    actionUrl,
    notificationId: typeof nav.notificationId === "string" ? nav.notificationId : undefined,
  };
}
