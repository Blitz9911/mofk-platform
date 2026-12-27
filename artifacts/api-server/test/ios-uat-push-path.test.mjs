import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { buildExpoMessage } from "../src/services/expo-push.mjs";
import { isAllowedActionUrl, sanitizeActionUrl } from "../src/services/notification-destinations.mjs";
import {
  accountSwitchTokenAction,
  authorizeNotificationDestination,
  isExpoPushToken,
} from "../src/services/push-registration-policy.mjs";
import { extractNotificationNavigation } from "../../mfk-mobile/lib/notification-payload.mjs";
import { toSafeMobileRoute } from "../../mfk-mobile/lib/notification-destinations.mjs";
import {
  beginNotificationIntake,
  claimNotificationNavigation,
  endNotificationIntake,
  resetNotificationIntakeForTests,
  safePendingRoute,
} from "../../mfk-mobile/lib/notification-intake.mjs";
import {
  canRegisterPushForSession,
  shouldPersistPushToken,
  shouldRetryPendingUnregister,
} from "../../mfk-mobile/lib/push-registration.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const requireFromHere = createRequire(import.meta.url);
const appJson = JSON.parse(readFileSync(join(root, "artifacts/mfk-mobile/app.json"), "utf8"));
const appConfig = readFileSync(join(root, "artifacts/mfk-mobile/app.config.js"), "utf8");
const eas = JSON.parse(readFileSync(join(root, "artifacts/mfk-mobile/eas.json"), "utf8"));
const auth = readFileSync(join(root, "artifacts/mfk-mobile/context/AuthContext.tsx"), "utf8");
const hook = readFileSync(join(root, "artifacts/mfk-mobile/hooks/useAppNotifications.ts"), "utf8");
const sender = readFileSync(join(root, "artifacts/api-server/src/services/expo-push.mjs"), "utf8");
const routes = readFileSync(join(root, "artifacts/api-server/src/routes/notifications.ts"), "utf8");
const orchestrator = readFileSync(join(root, "artifacts/api-server/src/services/notification-orchestrator.ts"), "utf8");
const registerSrc = readFileSync(join(root, "artifacts/mfk-mobile/lib/app-notifications.ts"), "utf8");
const prompt = readFileSync(join(root, "artifacts/mfk-mobile/components/IosPushPermissionPrompt.tsx"), "utf8");

function unsignedJwt(claims) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${header}.${payload}.sig`;
}

function supabaseJwt(overrides = {}) {
  return unsignedJwt({
    sub: "user-1",
    iss: "https://nbuqxtasvqdnallukbyx.supabase.co/auth/v1",
    exp: Math.floor(Date.now() / 1000) + 3600,
    email: "driver@example.com",
    ...overrides,
  });
}

function loadMobileAppConfig(mfkEnv) {
  const configPath = join(root, "artifacts/mfk-mobile/app.config.js");
  const prevEnv = process.env.EXPO_PUBLIC_MFK_ENV;
  const prevSkip = process.env.MFK_SKIP_LOCAL_CONFIG_PLUGINS;
  process.env.MFK_SKIP_LOCAL_CONFIG_PLUGINS = "1";
  if (mfkEnv == null) delete process.env.EXPO_PUBLIC_MFK_ENV;
  else process.env.EXPO_PUBLIC_MFK_ENV = mfkEnv;
  delete requireFromHere.cache[configPath];
  try {
    return requireFromHere(configPath);
  } finally {
    if (prevEnv === undefined) delete process.env.EXPO_PUBLIC_MFK_ENV;
    else process.env.EXPO_PUBLIC_MFK_ENV = prevEnv;
    if (prevSkip === undefined) delete process.env.MFK_SKIP_LOCAL_CONFIG_PLUGINS;
    else process.env.MFK_SKIP_LOCAL_CONFIG_PLUGINS = prevSkip;
    delete requireFromHere.cache[configPath];
  }
}

test("production bundle id stays on com.mfk.diagnostics", () => {
  assert.equal(appJson.expo.ios.bundleIdentifier, "com.mfk.diagnostics");
  assert.match(appConfig, /com\.mfk\.diagnostics\.uat/);
  assert.equal(eas.build.uat.env.MFK_PUSH_SEND_ENABLED, "true");
  assert.equal(eas.build["testflight-uat"].env.MFK_PUSH_SEND_ENABLED, "true");
  assert.equal(eas.build.uat.env.MFK_UAT_PUSH_PROBE, "true");
  assert.equal(eas.build["testflight-uat"].env.MFK_UAT_PUSH_PROBE, "true");
  assert.equal(eas.build.uat.env.EXPO_PUBLIC_API_BASE_URL, "https://mofk-uat-api.onrender.com");
  assert.equal(eas.build.uat.env.EXPO_PUBLIC_MFK_UAT_SUPABASE_REF, "nbuqxtasvqdnallukbyx");
});

test("UAT uses iOS build number 24 while production stays on 6", () => {
  assert.equal(appJson.expo.version, "1.0.0");
  assert.equal(appJson.expo.ios.buildNumber, "6");
  assert.equal(eas.build["testflight-uat"].autoIncrement, false);
  assert.equal(eas.build.production.autoIncrement, true);
  assert.equal(eas.build["testflight-uat"].env.MFK_PUSH_SEND_ENABLED, "true");
  const uat = loadMobileAppConfig("uat");
  const production = loadMobileAppConfig(undefined);
  assert.equal(uat.ios.bundleIdentifier, "com.mfk.diagnostics.uat");
  assert.equal(uat.ios.buildNumber, "24");
  assert.equal(uat.version, "1.0.0");
  assert.equal(production.ios.bundleIdentifier, "com.mfk.diagnostics");
  assert.equal(production.ios.buildNumber, "6");
  assert.equal(production.version, "1.0.0");
});

test("Expo alert payload has sound, badge, schema, and allowlisted route", () => {
  const message = buildExpoMessage({
    token: "ExponentPushToken[test]",
    type: "maintenance_overdue",
    notificationId: "11111111-1111-4111-8111-111111111111",
    actionUrl: "/maintenance",
    entityId: "veh-1",
    badge: 3,
  });
  assert.equal(message.sound, "default");
  assert.equal(message.badge, 3);
  assert.equal(message.title.length > 0, true);
  assert.equal(message.body.length > 0, true);
  assert.equal(message.data.schemaVersion, 1);
  assert.equal(message.data.route, "/maintenance");
  assert.equal(message.data.entityId, "veh-1");
  assert.match(sender, /MFK_PUSH_SEND_ENABLED/);
});

test("deep link allowlist rejects arbitrary and foreign URLs", () => {
  assert.equal(isAllowedActionUrl("/maintenance"), true);
  assert.equal(isAllowedActionUrl("/fuel"), true);
  assert.equal(sanitizeActionUrl("https://evil.example", "dtc_new"), "/dtc");
  assert.equal(toSafeMobileRoute("javascript:alert(1)"), "/notifications");
  assert.equal(toSafeMobileRoute("https://evil.example"), "/notifications");
  assert.equal(toSafeMobileRoute("/admin"), "/notifications");
  assert.equal(extractNotificationNavigation({ data: { type: "dtc_new" } }).actionUrl, "/dtc");
  assert.equal(
    extractNotificationNavigation({ data: { type: "dtc_new", actionUrl: "javascript:alert(1)", userId: "attacker" } }).actionUrl,
    "/notifications",
  );
  assert.equal(
    authorizeNotificationDestination({
      authenticated: true,
      viewerUserId: "a",
      ownerUserId: "b",
      actionUrl: "/vehicles",
      sanitize: (url) => url,
    }).reason,
    "not_owned",
  );
  assert.equal(
    authorizeNotificationDestination({
      authenticated: false,
      viewerUserId: null,
      actionUrl: "/maintenance",
    }).actionUrl,
    "/welcome",
  );
});

test("token registration requires a real unexpired Supabase JWT", () => {
  assert.equal(isExpoPushToken("ExponentPushToken[abc]"), true);
  assert.equal(isExpoPushToken("fcm:abc"), false);
  assert.equal(canRegisterPushForSession({ otpMode: "sms" }).ok, false);
  assert.equal(canRegisterPushForSession({ otpMode: "sms" }).reason, "missing_supabase_session");
  assert.equal(canRegisterPushForSession({}).ok, false);
  assert.equal(canRegisterPushForSession({ accessToken: "not-a-jwt" }).reason, "missing_supabase_session");
  const previousMfkEnv = process.env.EXPO_PUBLIC_MFK_ENV;
  try {
    delete process.env.EXPO_PUBLIC_MFK_ENV;
    assert.equal(
      canRegisterPushForSession({
        accessToken: unsignedJwt({
          sub: "local-1",
          email: "0500000000@phone.mofk.local",
          exp: Math.floor(Date.now() / 1000) + 3600,
        }),
      }).reason,
      "missing_supabase_session",
    );
    assert.equal(
      canRegisterPushForSession({
        accessToken: supabaseJwt({ email: "0500000000@phone.mofk.local" }),
      }).reason,
      "local_otp_forbidden",
    );
    process.env.EXPO_PUBLIC_MFK_ENV = "uat";
    assert.equal(
      canRegisterPushForSession({
        accessToken: supabaseJwt({ email: "0500000000@phone.mofk.local" }),
      }).ok,
      true,
    );
    assert.equal(
      canRegisterPushForSession({
        accessToken: supabaseJwt({ email: "0500000000@phone.mofk.local" }),
      }).reason,
      "uat_mock_session",
    );
  } finally {
    if (previousMfkEnv === undefined) delete process.env.EXPO_PUBLIC_MFK_ENV;
    else process.env.EXPO_PUBLIC_MFK_ENV = previousMfkEnv;
  }
  assert.equal(
    canRegisterPushForSession({
      accessToken: supabaseJwt({ exp: Math.floor(Date.now() / 1000) - 10 }),
    }).reason,
    "expired_supabase_session",
  );
  assert.equal(
    canRegisterPushForSession({
      accessToken: supabaseJwt(),
      userId: "someone-else",
    }).reason,
    "missing_supabase_session",
  );
  assert.equal(canRegisterPushForSession({ accessToken: supabaseJwt() }).ok, true);
  assert.equal(shouldPersistPushToken({ status: 201, payload: { ok: true } }), true);
  assert.equal(shouldPersistPushToken({ status: 201, payload: { ok: true, persisted: false } }), false);
  assert.equal(shouldPersistPushToken({ status: 401, payload: { ok: false } }), false);
  assert.equal(accountSwitchTokenAction({ previousUserId: "a", nextUserId: "b", hasToken: true }).unregister, true);
  assert.equal(accountSwitchTokenAction({ previousUserId: "a", nextUserId: null, hasToken: true }).reason, "logged_out");
  assert.equal(shouldRetryPendingUnregister({ status: 503 }), true);
  assert.equal(shouldRetryPendingUnregister({ status: 401 }), false);
});

test("logout unregisters token and login does not force the iOS permission dialog", () => {
  assert.match(auth, /unregisterExpoPushToken/);
  assert.match(auth, /setAppBadgeCount\(0\)/);
  assert.match(hook, /enableAppNotifications/);
  assert.match(hook, /isUatClientEnv/);
  assert.equal(hook.includes("requestNotificationPermission()"), false);
  const settingsPage = readFileSync(join(root, "artifacts/mfk-mobile/app/notification-settings.tsx"), "utf8");
  assert.doesNotMatch(settingsPage, /coverAllServiceNotifications/);
  assert.match(hook, /permission.granted/);
  assert.match(hook, /beginNotificationIntake/);
  assert.match(hook, /peekLastNotificationResponse/);
  assert.match(hook, /peekPendingNotificationRoute/);
  assert.doesNotMatch(hook, /consumeLastNotificationResponse\(/);
  assert.match(registerSrc, /Authorization: `Bearer \$\{accessToken\}`/);
  assert.match(registerSrc, /canRegisterPushForSession\(\{ accessToken \}\)/);
  assert.match(registerSrc, /flushPendingPushUnregister/);
  assert.match(registerSrc, /offline_unregister_pending/);
  assert.match(prompt, /openOsNotificationSettings/);
  assert.match(prompt, /canRegisterPushForSession/);
  assert.match(prompt, /AppState/);
});

test("API push routes ignore client-chosen recipients and reassign tokens", () => {
  assert.match(routes, /cover-all-services/);
  assert.match(routes, /recipient_override_forbidden/);
  assert.match(routes, /userId: req\.userId/);
  assert.match(routes, /sendSelfTestPush\(req\.userId\)/);
  assert.match(orchestrator, /disablePushTokenForOtherUsers/);
  assert.match(orchestrator, /DeviceNotRegistered/);
  assert.doesNotMatch(registerSrc, /appEnvironment/);
});

test("pending notification intake is single-flight and de-duplicated", () => {
  resetNotificationIntakeForTests();
  assert.equal(beginNotificationIntake(), true);
  assert.equal(beginNotificationIntake(), false);
  endNotificationIntake();
  assert.equal(beginNotificationIntake(), true);
  endNotificationIntake();

  const first = claimNotificationNavigation({ actionUrl: "/maintenance", notificationId: "n1" });
  const again = claimNotificationNavigation({ actionUrl: "/maintenance", notificationId: "n1" });
  assert.equal(first.ok, true);
  assert.equal(again.ok, false);
  assert.equal(again.reason, "duplicate");
  assert.equal(safePendingRoute({ actionUrl: "javascript:alert(1)" }).actionUrl, "/notifications");
});
