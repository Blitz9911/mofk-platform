import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  applyPreferencePatch,
  describeNotificationUiState,
  notificationsAreWorking,
  localNotificationsEnabledFromStorage,
  parseStoredNotificationEnabled,
  settingsPageReadPath,
  shouldCreateSchedulesOnNotificationEnable,
  shouldCreateSchedulesOnPreferencePatch,
  shouldWritePreferencesOnSettingsOpen,
} from "../src/services/notification-preference-policy.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const settings = readFileSync(join(root, "artifacts/mfk-mobile/app/notification-settings.tsx"), "utf8");
const enableSrc = readFileSync(join(root, "artifacts/mfk-mobile/lib/app-notifications.ts"), "utf8");
const routes = readFileSync(join(root, "artifacts/api-server/src/routes/notifications.ts"), "utf8");
const prompt = readFileSync(join(root, "artifacts/mfk-mobile/components/IosPushPermissionPrompt.tsx"), "utf8");

const currentPrefs = {
  pushEnabled: false,
  maintenanceEnabled: true,
  recommendationsEnabled: false,
  diagnosticsEnabled: true,
  documentsEnabled: false,
  deviceEnabled: true,
  subscriptionsEnabled: false,
  quietHoursStart: 22,
  quietHoursEnd: 7,
};

test("new users without a stored choice are disabled; existing stored values are kept", () => {
  assert.equal(parseStoredNotificationEnabled(null), false);
  assert.equal(parseStoredNotificationEnabled(undefined), false);
  assert.equal(parseStoredNotificationEnabled(""), false);
  assert.equal(parseStoredNotificationEnabled("1"), true);
  assert.equal(parseStoredNotificationEnabled("true"), true);
  assert.equal(parseStoredNotificationEnabled("0"), false);
  assert.equal(parseStoredNotificationEnabled("false"), false);
  assert.match(enableSrc, /localNotificationsEnabledFromStorage\(stored\)/);
  assert.equal(localNotificationsEnabledFromStorage(null, {}), false);
  assert.equal(localNotificationsEnabledFromStorage(null, { EXPO_PUBLIC_MFK_ENV: "production" }), false);
  assert.equal(localNotificationsEnabledFromStorage(null, { EXPO_PUBLIC_MFK_ENV: "uat" }), true);
  assert.equal(localNotificationsEnabledFromStorage("0", { EXPO_PUBLIC_MFK_ENV: "uat" }), false);
});

test("enabling notifications does not create maintenance schedule rows", () => {
  assert.equal(shouldCreateSchedulesOnNotificationEnable(), false);
  assert.equal(shouldCreateSchedulesOnPreferencePatch({ pushEnabled: true }), false);
  assert.equal(shouldCreateSchedulesOnPreferencePatch({ coverAllServices: true, pushEnabled: true }), true);
  const enableFn = enableSrc.slice(enableSrc.indexOf("export async function enableAppNotifications"));
  assert.doesNotMatch(enableFn, /coverAllServiceNotifications/);
  assert.doesNotMatch(enableFn, /coverAllServices/);
  assert.match(enableFn, /pushEnabled: true/);
  assert.match(routes, /shouldCreateSchedulesOnPreferencePatch/);
  assert.doesNotMatch(routes, /coverAllServices \|\| req\.body\?\.pushEnabled === true/);
});

test("unset preference does not request iOS permission by itself", () => {
  assert.equal(parseStoredNotificationEnabled(null), false);
  assert.equal(localNotificationsEnabledFromStorage(null, { EXPO_PUBLIC_MFK_ENV: "production" }), false);
  assert.match(enableSrc, /if \(!enabled\) return false/);
  const enableFn = enableSrc.slice(enableSrc.indexOf("export async function enableAppNotifications"));
  assert.match(enableFn, /requestNotificationPermission/);
  assert.doesNotMatch(settings, /requestNotificationPermission/);
});

test("opening settings is a read-only GET and must not write preferences", () => {
  assert.equal(shouldWritePreferencesOnSettingsOpen(), false);
  assert.deepEqual(settingsPageReadPath(), { method: "GET", path: "/api/notifications/preferences" });
  assert.match(settings, /method: "GET"/);
  assert.doesNotMatch(settings, /coverAllServiceNotifications/);
  assert.doesNotMatch(settings, /enableAppNotifications/);
  assert.doesNotMatch(settings, /requestNotificationPermission/);
  assert.doesNotMatch(settings, /method: "PATCH"/);
  assert.doesNotMatch(settings, /method: "POST"/);
});

test("enabling push does not reset individual category preferences", () => {
  const next = applyPreferencePatch(currentPrefs, { pushEnabled: true });
  assert.equal(next.pushEnabled, true);
  assert.equal(next.maintenanceEnabled, true);
  assert.equal(next.recommendationsEnabled, false);
  assert.equal(next.diagnosticsEnabled, true);
  assert.equal(next.documentsEnabled, false);
  assert.equal(next.deviceEnabled, true);
  assert.equal(next.subscriptionsEnabled, false);
  assert.equal(next.quietHoursStart, 22);
});

test("disabling push is sticky and reopening settings would not flip it", () => {
  const disabled = applyPreferencePatch(currentPrefs, { pushEnabled: false });
  assert.equal(disabled.pushEnabled, false);
  const afterRead = applyPreferencePatch(disabled, {});
  assert.equal(afterRead.pushEnabled, false);
  assert.equal(afterRead.recommendationsEnabled, false);
});

test("explicit coverAllServices is the only way to force every category on", () => {
  const next = applyPreferencePatch(currentPrefs, { coverAllServices: true, pushEnabled: true });
  assert.equal(next.recommendationsEnabled, true);
  assert.equal(next.documentsEnabled, true);
  assert.equal(next.subscriptionsEnabled, true);
});

test("a push token alone does not mean notifications are working", () => {
  assert.equal(
    notificationsAreWorking({ globalEnabled: false, permissionGranted: false, tokenRegistered: true }),
    false,
  );
  assert.equal(
    notificationsAreWorking({ globalEnabled: true, permissionGranted: false, tokenRegistered: true }),
    false,
  );
  assert.equal(
    notificationsAreWorking({ globalEnabled: true, permissionGranted: true, tokenRegistered: false }),
    true,
  );
});

test("denied iOS permission is not presented as working", () => {
  const ui = describeNotificationUiState({
    globalEnabled: true,
    permissionGranted: false,
    permissionStatus: "denied",
    tokenRegistered: true,
  });
  assert.equal(ui.lockScreenWorking, false);
  assert.equal(ui.key, "ios_denied");
  assert.match(ui.label, /لا تعمل/);
  assert.doesNotMatch(ui.label, /مفعلة$/);
});

test("API and mobile share the same notification preference policy", async () => {
  const mobile = await import("../../mfk-mobile/lib/notification-preference-policy.mjs");
  const sample = { pushEnabled: false, maintenanceEnabled: true, recommendationsEnabled: false };
  assert.equal(mobile.parseStoredNotificationEnabled(null), parseStoredNotificationEnabled(null));
  assert.equal(
    mobile.localNotificationsEnabledFromStorage(null, { EXPO_PUBLIC_MFK_ENV: "uat" }),
    localNotificationsEnabledFromStorage(null, { EXPO_PUBLIC_MFK_ENV: "uat" }),
  );
  assert.equal(mobile.parseStoredNotificationEnabled("1"), parseStoredNotificationEnabled("1"));
  assert.equal(mobile.shouldCreateSchedulesOnNotificationEnable(), shouldCreateSchedulesOnNotificationEnable());
  assert.deepEqual(
    mobile.shouldCreateSchedulesOnPreferencePatch({ coverAllServices: true, pushEnabled: true }),
    shouldCreateSchedulesOnPreferencePatch({ coverAllServices: true, pushEnabled: true }),
  );
  assert.deepEqual(mobile.applyPreferencePatch(sample, { pushEnabled: true }), applyPreferencePatch(sample, { pushEnabled: true }));
  assert.deepEqual(
    mobile.describeNotificationUiState({ globalEnabled: true, permissionGranted: false, permissionStatus: "denied" }),
    describeNotificationUiState({ globalEnabled: true, permissionGranted: false, permissionStatus: "denied" }),
  );
});

test("cover-all endpoint no longer enables push, and iOS permission is requested only from enableAppNotifications", () => {
  const cover = routes.slice(routes.indexOf("cover-all-services"), routes.indexOf("cover-all-services") + 800);
  assert.doesNotMatch(cover, /pushEnabled: true/);
  assert.match(enableSrc, /requestNotificationPermission\(\)/);
  const enableFn = enableSrc.slice(enableSrc.indexOf("export async function enableAppNotifications"));
  assert.match(enableFn, /requestNotificationPermission/);
  assert.match(enableFn, /presentActivationNotice/);
  assert.doesNotMatch(enableFn, /if \(registration\.ok\) await presentActivationNotice/);
  const settingsOpen = settings.slice(0, 2500);
  assert.doesNotMatch(settingsOpen, /requestNotificationPermission/);
  assert.match(prompt, /enableAppNotifications/);
});
