export function shouldPersistPushToken({ status, payload } = {}) {
  if (!Number.isInteger(status) || status < 200 || status >= 300) return false;
  if (!payload || payload.ok !== true) return false;
  return payload.persisted !== false;
}

function decodeJwtPayload(accessToken) {
  if (typeof accessToken !== "string") return null;
  const parts = accessToken.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  try {
    const padded = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const filler = "=".repeat((4 - (padded.length % 4)) % 4);
    const json = typeof atob === "function"
      ? atob(padded + filler)
      : Buffer.from(padded + filler, "base64").toString("utf8");
    const payload = JSON.parse(json);
    return payload && typeof payload === "object" ? payload : null;
  } catch {
    return null;
  }
}

function claimValue(payload, key) {
  const value = payload?.[key];
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

export function canRegisterPushForSession({
  accessToken,
  userId,
  email,
  phone,
} = {}) {
  if (!accessToken) {
    return { ok: false, reason: "missing_supabase_session" };
  }

  const payload = decodeJwtPayload(accessToken);
  if (!payload) {
    return { ok: false, reason: "missing_supabase_session" };
  }

  const sub = claimValue(payload, "sub");
  if (!sub) {
    return { ok: false, reason: "missing_supabase_session" };
  }
  if (userId && sub !== userId) {
    return { ok: false, reason: "missing_supabase_session" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp <= now) {
    return { ok: false, reason: "expired_supabase_session" };
  }

  const iss = claimValue(payload, "iss");
  if (!/supabase\.co\/auth\/v1$/i.test(iss)) {
    return { ok: false, reason: "missing_supabase_session" };
  }

  const jwtEmail = claimValue(payload, "email") || String(email || "");
  const jwtPhone = claimValue(payload, "phone") || String(phone || "");
  if (/mofk\.local/i.test(jwtEmail) || /mofk\.local/i.test(jwtPhone)) {
    if (process.env.EXPO_PUBLIC_MFK_ENV === "uat") {
      return { ok: true, reason: "uat_mock_session" };
    }
    return { ok: false, reason: "local_otp_forbidden" };
  }

  return { ok: true, reason: "supabase_session" };
}

export function shouldRetryPendingUnregister({ status } = {}) {
  if (!Number.isInteger(status)) return true;
  return status >= 500 || status === 0 || status === 408 || status === 429;
}
