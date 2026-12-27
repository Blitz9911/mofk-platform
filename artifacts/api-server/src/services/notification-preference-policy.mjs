function pickBool(patchValue, currentValue, fallback) {
  if (typeof patchValue === "boolean") return patchValue;
  if (typeof currentValue === "boolean") return currentValue;
  return fallback;
}

export function parseStoredNotificationEnabled(stored) {
  if (stored == null || stored === "") return false;
  return stored === "1" || stored === "true";
}

export function localNotificationsEnabledFromStorage(stored, env = process.env) {
  if ((stored == null || stored === "") && env.EXPO_PUBLIC_MFK_ENV === "uat") return true;
  return parseStoredNotificationEnabled(stored);
}

export function shouldCreateSchedulesOnNotificationEnable() {
  return false;
}

export function shouldCreateSchedulesOnPreferencePatch({ coverAllServices, pushEnabled } = {}) {
  return coverAllServices === true && pushEnabled !== false;
}

export function shouldWritePreferencesOnSettingsOpen() {
  return false;
}

export function settingsPageReadPath() {
  return { method: "GET", path: "/api/notifications/preferences" };
}

export function applyPreferencePatch(current = {}, patch = {}) {
  const coverAll = patch.coverAllServices === true;
  const pushEnabled = typeof patch.pushEnabled === "boolean" ? patch.pushEnabled : current.pushEnabled;
  return {
    pushEnabled,
    maintenanceEnabled: coverAll ? true : pickBool(patch.maintenanceEnabled, current.maintenanceEnabled, true),
    recommendationsEnabled: coverAll ? true : pickBool(patch.recommendationsEnabled, current.recommendationsEnabled, true),
    diagnosticsEnabled: coverAll ? true : pickBool(patch.diagnosticsEnabled, current.diagnosticsEnabled, true),
    documentsEnabled: coverAll ? true : pickBool(patch.documentsEnabled, current.documentsEnabled, true),
    deviceEnabled: coverAll ? true : pickBool(patch.deviceEnabled, current.deviceEnabled, true),
    subscriptionsEnabled: coverAll ? true : pickBool(patch.subscriptionsEnabled, current.subscriptionsEnabled, true),
    quietHoursStart: patch.quietHoursStart === undefined ? current.quietHoursStart ?? null : patch.quietHoursStart,
    quietHoursEnd: patch.quietHoursEnd === undefined ? current.quietHoursEnd ?? null : patch.quietHoursEnd,
  };
}

export function describeNotificationUiState({
  globalEnabled,
  permissionGranted = false,
  permissionStatus = "undetermined",
  tokenRegistered = false,
} = {}) {
  const globalOn = globalEnabled === true;
  const iosDenied = permissionStatus === "denied" && permissionGranted !== true;
  const lockScreenReady = globalOn && permissionGranted === true;

  let key = "disabled";
  let label = "التنبيهات موقوفة";
  if (!globalOn) {
    key = "disabled";
    label = "التنبيهات موقوفة";
  } else if (iosDenied) {
    key = "ios_denied";
    label = "مرفوضة من إعدادات الجهاز — التنبيهات لا تعمل حتى تسمح بها من الآيفون";
  } else if (lockScreenReady) {
    key = tokenRegistered ? "lock_screen_ready" : "permission_granted_unregistered";
    label = tokenRegistered
      ? "صلاحية الآيفون ممنوحة. تسجيل الجهاز منفصل عن تفعيل التنبيهات."
      : "صلاحية الآيفون ممنوحة. بانتظار تسجيل الجهاز.";
  } else {
    key = "in_app_only";
    label = "مفعّلة داخل التطبيق. تنبيهات شاشة القفل تحتاج إذن الآيفون.";
  }

  return {
    key,
    globalEnabled: globalOn,
    permissionGranted: permissionGranted === true,
    permissionStatus,
    tokenRegistered: tokenRegistered === true,
    lockScreenWorking: lockScreenReady,
    pretendsWorking: false,
    label,
  };
}

export function notificationsAreWorking({ globalEnabled, permissionGranted, tokenRegistered } = {}) {
  if (tokenRegistered && (globalEnabled !== true || permissionGranted !== true)) return false;
  return globalEnabled === true && permissionGranted === true;
}
