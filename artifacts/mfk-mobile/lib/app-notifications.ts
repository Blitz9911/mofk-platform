import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, NativeModules, Platform, TurboModuleRegistry } from "react-native";
import { canRegisterPushForSession, shouldPersistPushToken, shouldRetryPendingUnregister } from "@/lib/push-registration.mjs";
import { DESTINATION_BY_TYPE, extractNotificationNavigation } from "@/lib/notification-payload.mjs";
import { lockScreenCopy as catalogLockScreenCopy } from "@/lib/lock-screen-copy.mjs";
import { localNotificationsEnabledFromStorage } from "@/lib/notification-preference-policy.mjs";
import { authApi } from "@/lib/supabase";

const ENABLED_KEY = "mfk-notifications-enabled";
const PRESENTED_KEY = "mfk-notifications-presented";
const PENDING_ROUTE_KEY = "mfk-pending-notification-route";
const PENDING_UNREGISTER_KEY = "mfk-pending-push-unregister";
const PROMPT_AT_KEY = "mfk-push-permission-prompt-at";
const CHANNEL_ID = "mofk";

export type AppNotificationItem = {
  id: string;
  type: string;
  severity: string;
  titleAr: string;
  bodyAr?: string | null;
  actionUrl?: string | null;
  isRead: boolean;
  createdAt: string;
};

type PermissionStatus = {
  granted: boolean;
  canAskAgain: boolean;
  status: string;
};

type NotificationsNative = {
  setNotificationHandler: (handler: {
    handleNotification: () => Promise<{
      shouldShowAlert: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
      shouldShowBanner?: boolean;
      shouldShowList?: boolean;
    }>;
  }) => void;
  getPermissionsAsync: () => Promise<{
    status: string;
    granted?: boolean;
    canAskAgain?: boolean;
  }>;
  requestPermissionsAsync: (options?: unknown) => Promise<{
    status: string;
    granted?: boolean;
    canAskAgain?: boolean;
  }>;
  setNotificationChannelAsync?: (id: string, channel: unknown) => Promise<unknown>;
  scheduleNotificationAsync: (request: {
    identifier?: string;
    content: {
      title: string;
      body?: string;
      data?: Record<string, string>;
      sound?: boolean | string;
    };
    trigger: null | { type?: string; seconds?: number; channelId?: string };
  }) => Promise<string>;
  addNotificationResponseReceivedListener: (
    listener: (response: {
      notification: {
        request: {
          content: { data?: Record<string, unknown> };
          trigger?: { payload?: Record<string, unknown> };
        };
      };
    }) => void,
  ) => { remove: () => void };
  addPushTokenListener?: (
    listener: () => void,
  ) => { remove: () => void };
  addNotificationReceivedListener?: (
    listener: (notification: {
      request: {
        content: { data?: Record<string, unknown>; badge?: number };
        trigger?: { payload?: Record<string, unknown> };
      };
    }) => void,
  ) => { remove: () => void };
  getLastNotificationResponseAsync?: () => Promise<{
    notification: {
      request: {
        content: { data?: Record<string, unknown> };
        trigger?: { payload?: Record<string, unknown> };
      };
    };
  } | null>;
  clearLastNotificationResponseAsync?: () => Promise<void>;
  setBadgeCountAsync?: (count: number) => Promise<void>;
  getExpoPushTokenAsync?: (options?: { projectId?: string }) => Promise<{ data?: string }>;
  AndroidImportance?: { HIGH?: number; DEFAULT?: number };
};

let nativeModule: NotificationsNative | null | undefined;
let handlerReady = false;

function hasNativeNotifications(): boolean {
  try {
    const core = require("expo-modules-core") as {
      requireOptionalNativeModule?: (name: string) => unknown;
    };
    if (typeof core.requireOptionalNativeModule === "function") {
      return Boolean(
        core.requireOptionalNativeModule("ExpoPushTokenManager") ||
          core.requireOptionalNativeModule("ExpoNotifications") ||
          core.requireOptionalNativeModule("Notifications"),
      );
    }
  } catch {
    /* Some binaries don't expose the optional helper. */
  }

  try {
    return Boolean(
      NativeModules.ExpoPushTokenManager ||
        NativeModules.ExpoNotifications ||
        NativeModules.Notifications ||
        TurboModuleRegistry.get("ExpoPushTokenManager") ||
        TurboModuleRegistry.get("ExpoNotifications"),
    );
  } catch {
    return false;
  }
}

function loadNative(): NotificationsNative | null {
  if (nativeModule !== undefined) return nativeModule;
  if (Platform.OS === "web" || !hasNativeNotifications()) {
    nativeModule = null;
    return null;
  }

  try {
    nativeModule = require("expo-notifications") as NotificationsNative;
    return nativeModule;
  } catch {
    nativeModule = null;
    return null;
  }
}

export function osNotificationsAvailable() {
  return loadNative() != null;
}

export async function getNotificationsEnabled() {
  const stored = await AsyncStorage.getItem(ENABLED_KEY);
  return localNotificationsEnabledFromStorage(stored);
}

export function isUatClientEnv() {
  return process.env.EXPO_PUBLIC_MFK_ENV === "uat";
}

export async function setNotificationsEnabled(enabled: boolean) {
  await AsyncStorage.setItem(ENABLED_KEY, enabled ? "1" : "0");
}

async function readPresentedIds() {
  try {
    const raw = await AsyncStorage.getItem(PRESENTED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
}

async function rememberPresentedIds(ids: string[]) {
  const next = [...ids].slice(-80);
  await AsyncStorage.setItem(PRESENTED_KEY, JSON.stringify(next));
}

function ensureHandler(native: NotificationsNative) {
  if (handlerReady) return;
  native.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  handlerReady = true;
}

async function ensureAndroidChannel(native: NotificationsNative) {
  if (Platform.OS !== "android" || typeof native.setNotificationChannelAsync !== "function") {
    return;
  }

  await native.setNotificationChannelAsync(CHANNEL_ID, {
    name: "تنبيهات مفك",
    importance: native.AndroidImportance?.HIGH ?? 4,
    vibrationPattern: [0, 180, 120, 180],
    lightColor: "#FF6A00",
  });
}

function permissionFromStatus(result: {
  status: string;
  granted?: boolean;
  canAskAgain?: boolean;
}): PermissionStatus {
  const granted = result.granted === true || result.status === "granted";
  return {
    granted,
    canAskAgain: result.canAskAgain !== false,
    status: result.status,
  };
}

export async function getNotificationPermission(): Promise<PermissionStatus> {
  const native = loadNative();
  if (!native) {
    return { granted: false, canAskAgain: false, status: "unavailable" };
  }

  ensureHandler(native);
  return permissionFromStatus(await native.getPermissionsAsync());
}

export async function requestNotificationPermission(): Promise<PermissionStatus> {
  const native = loadNative();
  if (!native) {
    return { granted: false, canAskAgain: false, status: "unavailable" };
  }

  ensureHandler(native);
  await ensureAndroidChannel(native);
  return permissionFromStatus(
    await native.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    }),
  );
}

function lockScreenCopy(type?: string) {
  return catalogLockScreenCopy(type);
}

function easProjectId() {
  try {
    const Constants = require("expo-constants") as {
      easConfig?: { projectId?: string };
      expoConfig?: { extra?: { eas?: { projectId?: string } } };
    };
    return Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId || undefined;
  } catch {
    return undefined;
  }
}

export async function setAppBadgeCount(count: number) {
  const native = loadNative();
  if (!native?.setBadgeCountAsync) return;
  await native.setBadgeCountAsync(Math.max(0, Math.round(count)));
}

export async function rememberPendingNotificationRoute(route: {
  actionUrl: string;
  notificationId?: string;
}) {
  await AsyncStorage.setItem(PENDING_ROUTE_KEY, JSON.stringify(route));
}

export async function peekPendingNotificationRoute() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_ROUTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { actionUrl?: string; notificationId?: string };
    if (!parsed?.actionUrl) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function consumePendingNotificationRoute() {
  const parsed = await peekPendingNotificationRoute();
  if (!parsed) return null;
  await AsyncStorage.removeItem(PENDING_ROUTE_KEY);
  return parsed;
}

async function rememberPendingUnregister(token: string) {
  await AsyncStorage.setItem(
    PENDING_UNREGISTER_KEY,
    JSON.stringify({ tokenTail: token.length >= 8 ? token.slice(-4) : "", token, at: new Date().toISOString() }),
  );
}

async function clearPendingUnregister() {
  await AsyncStorage.removeItem(PENDING_UNREGISTER_KEY);
}

export async function flushPendingPushUnregister(headers: Record<string, string>) {
  const raw = await AsyncStorage.getItem(PENDING_UNREGISTER_KEY);
  if (!raw) return { ok: true as const, pending: false };
  let token = "";
  try {
    token = String(JSON.parse(raw)?.token || "");
  } catch {
    await clearPendingUnregister();
    return { ok: true as const, pending: false };
  }
  if (!token) {
    await clearPendingUnregister();
    return { ok: true as const, pending: false };
  }
  try {
    const response = await fetch("/api/devices/push-token", {
      method: "DELETE",
      headers,
      body: JSON.stringify({ token }),
    });
    if (response.ok) {
      await clearPendingUnregister();
      return { ok: true as const, pending: false };
    }
    if (
      shouldRetryPendingUnregister({ status: response.status }) ||
      response.status === 401 ||
      response.status === 403
    ) {
      return { ok: false as const, pending: true, reason: "offline_unregister_pending" };
    }
    await clearPendingUnregister();
    return { ok: true as const, pending: false };
  } catch {
    return { ok: false as const, pending: true, reason: "offline_unregister_pending" };
  }
}

export async function markPushPermissionPromptSeen() {
  await AsyncStorage.setItem(PROMPT_AT_KEY, new Date().toISOString());
}

export async function shouldOfferPushPermissionPrompt() {
  const enabled = await getNotificationsEnabled();
  if (!enabled) return false;
  const permission = await getNotificationPermission();
  if (permission.granted || permission.status === "unavailable") return false;
  try {
    const last = await AsyncStorage.getItem(PROMPT_AT_KEY);
    if (!last) return true;
    const then = new Date(last).getTime();
    return Number.isFinite(then) && Date.now() - then > 7 * 24 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

export async function openOsNotificationSettings() {
  try {
    await Linking.openSettings();
  } catch {
    /* settings UI is best-effort */
  }
}

export async function presentLocalNotification(item: {
  id: string;
  title: string;
  body?: string | null;
  actionUrl?: string | null;
  type?: string;
}) {
  const native = loadNative();
  if (!native) return false;

  ensureHandler(native);
  await ensureAndroidChannel(native);
  const copy = item.type ? lockScreenCopy(item.type) : { title: item.title, body: item.body || "" };

  await native.scheduleNotificationAsync({
    identifier: item.id,
    content: {
      title: copy.title || item.title,
      body: copy.body || item.body || "",
      sound: true,
      data: {
        actionUrl: item.actionUrl ?? "/(tabs)",
        notificationId: item.id,
        type: item.type ?? "",
      },
    },
    trigger: null,
  });

  return true;
}

export async function syncOsNotifications(items: AppNotificationItem[]) {
  const enabled = await getNotificationsEnabled();
  if (!enabled) return;

  const permission = await getNotificationPermission();
  if (!permission.granted) return;

  const presented = await readPresentedIds();
  const remoteToken = await AsyncStorage.getItem("mfk-expo-push-token");
  const unread = items.filter((item) => !item.isRead && !presented.has(item.id));

  for (const item of unread) {
    const serverRow = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      item.id,
    );
    if (remoteToken && serverRow) {
      presented.add(item.id);
      continue;
    }
    const shown = await presentLocalNotification({
      id: item.id,
      title: item.titleAr,
      body: item.bodyAr,
      actionUrl: item.actionUrl,
      type: item.type,
    });
    if (shown) presented.add(item.id);
  }

  await rememberPresentedIds([...presented]);
  await setAppBadgeCount(items.filter((item) => !item.isRead).length);
}

export async function presentTypedLockScreen(type: string) {
  const copy = lockScreenCopy(type);
  const destinations = DESTINATION_BY_TYPE as Record<string, string>;
  return presentLocalNotification({
    id: `mofk-${type}-${Date.now()}`,
    type,
    title: copy.title,
    body: copy.body,
    actionUrl: destinations[type] || "/(tabs)",
  });
}

export async function presentActivationNotice() {
  return presentTypedLockScreen("push_probe");
}

export function subscribeNotificationTaps(
  onOpen: (actionUrl: string, notificationId?: string) => void,
) {
  const native = loadNative();
  if (!native) return () => undefined;

  ensureHandler(native);
  const subscription = native.addNotificationResponseReceivedListener((response) => {
    const nav = extractNotificationNavigation(
      response.notification.request.content,
      response.notification.request.trigger,
    );
    onOpen(nav.actionUrl, nav.notificationId);
  });

  return () => subscription.remove();
}

export function subscribeForegroundNotifications(onReceived: () => void) {
  const native = loadNative();
  if (!native?.addNotificationReceivedListener) return () => undefined;
  ensureHandler(native);
  const subscription = native.addNotificationReceivedListener(() => onReceived());
  return () => subscription.remove();
}

export async function peekLastNotificationResponse() {
  const native = loadNative();
  if (!native?.getLastNotificationResponseAsync) return null;
  const response = await native.getLastNotificationResponseAsync();
  if (!response) return null;
  return extractNotificationNavigation(
    response.notification.request.content,
    response.notification.request.trigger,
  );
}

export async function clearLastNotificationResponse() {
  const native = loadNative();
  try {
    await native?.clearLastNotificationResponseAsync?.();
  } catch {
    /* older native builds omit this helper */
  }
}

export async function consumeLastNotificationResponse() {
  const nav = await peekLastNotificationResponse();
  if (!nav) return null;
  await clearLastNotificationResponse();
  return nav;
}

const REGISTER_DIAG_KEY = "mfk-push-register-diag";

function tokenTail(token: string) {
  return token.length >= 8 ? `…${token.slice(-4)}` : "[redacted]";
}

export async function getPushRegisterDiagnostics() {
  try {
    const raw = await AsyncStorage.getItem(REGISTER_DIAG_KEY);
    return raw ? (JSON.parse(raw) as { ok: boolean; reason?: string; at?: string; tokenTail?: string; renewed?: boolean }) : null;
  } catch {
    return null;
  }
}

export async function getUatExpoPushTokenForSharing() {
  if (process.env.EXPO_PUBLIC_MFK_ENV !== "uat") return null;
  return AsyncStorage.getItem("mfk-expo-push-token");
}

export async function registerExpoPushToken() {
  const native = loadNative();
  if (!native?.getExpoPushTokenAsync) {
    await AsyncStorage.setItem(REGISTER_DIAG_KEY, JSON.stringify({ ok: false, reason: "unavailable", at: new Date().toISOString() }));
    return { ok: false as const, reason: "unavailable" };
  }
  const permission = await getNotificationPermission();
  if (!permission.granted) {
    await AsyncStorage.setItem(REGISTER_DIAG_KEY, JSON.stringify({ ok: false, reason: "denied", at: new Date().toISOString() }));
    return { ok: false as const, reason: "denied" };
  }
  const accessToken = await authApi.getAccessToken().catch(() => null);
  const sessionGate = canRegisterPushForSession({ accessToken });
  if (!sessionGate.ok) {
    await AsyncStorage.setItem(REGISTER_DIAG_KEY, JSON.stringify({ ok: false, reason: sessionGate.reason, at: new Date().toISOString() }));
    return { ok: false as const, reason: sessionGate.reason };
  }
  try {
    const projectId = easProjectId();
    if (!projectId) {
      await AsyncStorage.setItem(REGISTER_DIAG_KEY, JSON.stringify({ ok: false, reason: "missing_project_id", at: new Date().toISOString() }));
      return { ok: false as const, reason: "missing_project_id" };
    }
    const tokenResult = await native.getExpoPushTokenAsync({ projectId });
    const token = tokenResult?.data;
    if (!token) {
      await AsyncStorage.setItem(REGISTER_DIAG_KEY, JSON.stringify({ ok: false, reason: "empty_token", at: new Date().toISOString() }));
      return { ok: false as const, reason: "empty_token" };
    }
    const previous = await AsyncStorage.getItem("mfk-expo-push-token");
    const renewed = Boolean(previous && previous !== token);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    };
    await flushPendingPushUnregister(headers);
    const response = await fetch("/api/devices/push-token", {
      method: "POST",
      headers,
      body: JSON.stringify({
        token,
        platform: Platform.OS,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!shouldPersistPushToken({ status: response.status, payload })) {
      const reason = typeof payload?.error === "string" ? payload.error : "register_failed";
      await AsyncStorage.setItem(REGISTER_DIAG_KEY, JSON.stringify({ ok: false, reason, at: new Date().toISOString() }));
      return { ok: false as const, reason };
    }
    await AsyncStorage.setItem("mfk-expo-push-token", token);
    await AsyncStorage.setItem(
      REGISTER_DIAG_KEY,
      JSON.stringify({
        ok: true,
        at: new Date().toISOString(),
        tokenTail: tokenTail(token),
        renewed,
      }),
    );
    return { ok: true as const, tokenTail: tokenTail(token), renewed };
  } catch {
    await AsyncStorage.setItem(REGISTER_DIAG_KEY, JSON.stringify({ ok: false, reason: "register_error", at: new Date().toISOString() }));
    return { ok: false as const, reason: "register_error" };
  }
}

export function subscribePushTokenChanges(onRefresh?: (result: Awaited<ReturnType<typeof registerExpoPushToken>>) => void) {
  const native = loadNative();
  if (!native?.addPushTokenListener) return () => undefined;

  const subscription = native.addPushTokenListener(() => {
    void registerExpoPushToken().then((result) => onRefresh?.(result));
  });
  return () => subscription.remove();
}

export async function unregisterExpoPushToken() {
  const token = await AsyncStorage.getItem("mfk-expo-push-token");
  if (!token) return { ok: true as const, pending: false };
  const accessToken = await authApi.getAccessToken().catch(() => null);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    const response = await fetch("/api/devices/push-token", {
      method: "DELETE",
      headers,
      body: JSON.stringify({ token }),
    });
    if (response.ok || response.status === 401 || response.status === 403) {
      await AsyncStorage.removeItem("mfk-expo-push-token");
      await clearPendingUnregister();
      return { ok: true as const, pending: false };
    }
    if (shouldRetryPendingUnregister({ status: response.status })) {
      await rememberPendingUnregister(token);
      await AsyncStorage.removeItem("mfk-expo-push-token");
      return { ok: false as const, pending: true, reason: "offline_unregister_pending" };
    }
    await AsyncStorage.removeItem("mfk-expo-push-token");
    return { ok: true as const, pending: false };
  } catch {
    await rememberPendingUnregister(token);
    await AsyncStorage.removeItem("mfk-expo-push-token");
    return { ok: false as const, pending: true, reason: "offline_unregister_pending" };
  }
}

export async function coverAllServiceNotifications() {
  const response = await fetch("/api/notifications/cover-all-services", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || "تعذر تغطية خدمات التنبيه.");
  }
  return payload;
}

export async function enableAppNotifications() {
  await setNotificationsEnabled(true);
  const permission = await requestNotificationPermission();
  try {
    await fetch("/api/notifications/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pushEnabled: true }),
    });
  } catch {
    /* local pref still applies if the server is unreachable */
  }
  if (permission.granted) {
    await presentActivationNotice();
    await registerExpoPushToken();
  }
  return permission;
}

export async function disableAppNotifications() {
  await setNotificationsEnabled(false);
  await unregisterExpoPushToken();
  try {
    await fetch("/api/notifications/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pushEnabled: false }),
    });
  } catch {
    /* local unsubscribe still applies */
  }
}
