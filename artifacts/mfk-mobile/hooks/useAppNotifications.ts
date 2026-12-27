import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { useAuth } from "@/context/AuthContext";
import {
  clearLastNotificationResponse,
  consumePendingNotificationRoute,
  enableAppNotifications,
  getNotificationPermission,
  getNotificationsEnabled,
  isUatClientEnv,
  osNotificationsAvailable,
  peekLastNotificationResponse,
  peekPendingNotificationRoute,
  registerExpoPushToken,
  rememberPendingNotificationRoute,
  setAppBadgeCount,
  subscribeForegroundNotifications,
  subscribePushTokenChanges,
  unregisterExpoPushToken,
  subscribeNotificationTaps,
  syncOsNotifications,
  type AppNotificationItem,
} from "@/lib/app-notifications";
import {
  beginNotificationIntake,
  claimNotificationNavigation,
  endNotificationIntake,
  safePendingRoute,
} from "@/lib/notification-intake.mjs";
import { toSafeMobileRoute } from "@/lib/notification-destinations.mjs";

async function fetchNotifications() {
  const response = await fetch("/api/notifications", {
    headers: { "Content-Type": "application/json" },
  });
  const raw = await response.text();
  const data = raw ? JSON.parse(raw) : [];
  if (!response.ok) {
    throw new Error(data?.error || data?.message || "تعذر تحميل التنبيهات.");
  }
  if (Array.isArray(data)) return data as AppNotificationItem[];
  if (data && Array.isArray(data.items)) return data.items as AppNotificationItem[];
  return [];
}

export function useAppNotifications() {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const previousUserId = useRef<string | undefined>(user?.userId);

  const enabledQuery = useQuery({
    queryKey: ["notification-pref"],
    queryFn: getNotificationsEnabled,
  });
  const armedUatUserId = useRef<string | undefined>(undefined);

  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: fetchNotifications,
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  useEffect(() => {
    let cancelled = false;
    const previous = previousUserId.current;
    previousUserId.current = user?.userId;
    if (!user) armedUatUserId.current = undefined;

    const syncRegistration = async () => {
      if (previous && previous !== user?.userId) {
        await unregisterExpoPushToken();
        queryClient.removeQueries({ queryKey: ["notifications"] });
        queryClient.removeQueries({ queryKey: ["notifications-inbox"] });
        await setAppBadgeCount(0);
      }
      if (cancelled) return;
      if (!user || enabledQuery.data !== true) return;
      if (!osNotificationsAvailable()) return;
      const permission = await getNotificationPermission();
      if (permission.granted) await registerExpoPushToken();
    };

    if (user && isUatClientEnv() && armedUatUserId.current !== user.userId) {
      armedUatUserId.current = user.userId;
      void enableAppNotifications().then(() => {
        queryClient.invalidateQueries({ queryKey: ["notification-pref"] });
      });
    }

    void syncRegistration();
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !user || enabledQuery.data !== true) return;
      void getNotificationPermission().then((permission) => {
        if (permission.granted) void registerExpoPushToken();
      });
    });
    const removeTokenListener = subscribePushTokenChanges();
    return () => {
      cancelled = true;
      sub.remove();
      removeTokenListener();
    };
  }, [user, enabledQuery.data, queryClient]);

  useEffect(() => {
    if (!user || enabledQuery.data !== true) return;
    if (!notificationsQuery.data) return;
    void syncOsNotifications(notificationsQuery.data);
  }, [user, enabledQuery.data, notificationsQuery.data]);

  useEffect(() => {
    const openIfAllowed = async (raw: { actionUrl?: string; notificationId?: string } | null, options?: { fromPending?: boolean }) => {
      const nav = safePendingRoute(raw);
      if (!nav) return;
      if (!user) {
        await rememberPendingNotificationRoute(nav);
        return;
      }
      const claimed = claimNotificationNavigation(nav);
      if (!claimed.ok) {
        if (options?.fromPending) await consumePendingNotificationRoute();
        return;
      }
      if (options?.fromPending) await consumePendingNotificationRoute();
      if (nav.notificationId && !nav.notificationId.startsWith("maintenance-") && !nav.notificationId.startsWith("mofk-enabled-")) {
        void fetch(`/api/notifications/${encodeURIComponent(nav.notificationId)}/read`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
        }).then(() => {
          queryClient.setQueryData<AppNotificationItem[]>(["notifications"], (current) =>
            (current ?? []).map((item) =>
              item.id === nav.notificationId ? { ...item, isRead: true } : item,
            ),
          );
        });
      }
      router.push(toSafeMobileRoute(nav.actionUrl) as never);
    };

    const drain = async () => {
      if (!beginNotificationIntake()) return;
      try {
        const cold = await peekLastNotificationResponse();
        if (cold) {
          await openIfAllowed(cold);
          await clearLastNotificationResponse();
          return;
        }
        if (!user) return;
        const pending = await peekPendingNotificationRoute();
        if (!pending) return;
        await openIfAllowed(pending, { fromPending: true });
      } finally {
        endNotificationIntake();
      }
    };

    void drain();

    const removeTaps = subscribeNotificationTaps((actionUrl, notificationId) => {
      void openIfAllowed({ actionUrl, notificationId });
    });
    const removeForeground = subscribeForegroundNotifications(() => {
      if (!user) return;
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications-inbox"] });
    });

    return () => {
      removeTaps();
      removeForeground();
    };
  }, [user, router, queryClient]);
}
