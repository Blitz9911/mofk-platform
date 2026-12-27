import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { AppState, Modal, Platform, Pressable, StyleSheet, View } from "react-native";

import { useAuth } from "@/context/AuthContext";
import { authApi } from "@/lib/supabase";
import { canRegisterPushForSession } from "@/lib/push-registration.mjs";

import { ArabicText } from "@/components/ArabicText";
import { useColors } from "@/hooks/useColors";
import {
  enableAppNotifications,
  getNotificationPermission,
  isUatClientEnv,
  markPushPermissionPromptSeen,
  openOsNotificationSettings,
  osNotificationsAvailable,
  shouldOfferPushPermissionPrompt,
} from "@/lib/app-notifications";

export function IosPushPermissionPrompt() {
  const colors = useColors();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState(false);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!user || Platform.OS === "web" || !osNotificationsAvailable()) return;
    let cancelled = false;
    const maybeShow = async () => {
      const accessToken = await authApi.getAccessToken().catch(() => null);
      if (!canRegisterPushForSession({ accessToken }).ok) return;
      const permission = await getNotificationPermission();
      if (cancelled) return;
      if (permission.granted) {
        setVisible(false);
        setDenied(false);
        return;
      }
      if (permission.status === "denied" && permission.canAskAgain === false) {
        setDenied(true);
        if (await shouldOfferPushPermissionPrompt()) setVisible(true);
        return;
      }
      if (isUatClientEnv()) return;
      if (await shouldOfferPushPermissionPrompt()) setVisible(true);
    };
    const timer = setTimeout(() => {
      void maybeShow();
    }, 1600);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void maybeShow();
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      sub.remove();
    };
  }, [user]);

  const close = async () => {
    await markPushPermissionPromptSeen();
    setVisible(false);
  };

  const allow = async () => {
    const result = await enableAppNotifications();
    await queryClient.invalidateQueries({ queryKey: ["notification-pref"] });
    await queryClient.invalidateQueries({ queryKey: ["notification-permission"] });
    if (!result.granted) {
      const permission = await getNotificationPermission();
      setDenied(permission.status === "denied");
      if (permission.status !== "denied") await close();
      return;
    }
    await close();
  };

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => void close()}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <ArabicText style={[styles.title, { color: colors.foreground }]}>تنبيهات مفك على الآيفون</ArabicText>
          <ArabicText style={[styles.body, { color: colors.mutedForeground }]}>
            {denied
              ? "رفضت التنبيهات من النظام. فعّلها من إعدادات الآيفون حتى توصلك والصوت والشارة حتى والجهاز مقفل."
              : "نحتاج إذن آبل لتذكيرك بالصيانة والأعطال حتى والتطبيق مغلق. يمكنك إيقافها لاحقًا من الملف الشخصي."}
          </ArabicText>
          <Pressable onPress={() => void (denied ? openOsNotificationSettings() : allow())} style={[styles.primary, { backgroundColor: colors.primary }]}>
            <ArabicText style={styles.primaryText}>{denied ? "فتح إعدادات الآيفون" : "السماح بالتنبيهات"}</ArabicText>
          </Pressable>
          <Pressable onPress={() => void close()} style={styles.later}>
            <ArabicText style={[styles.laterText, { color: colors.mutedForeground }]}>لاحقًا</ArabicText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: 24 },
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 20, gap: 12 },
  title: { fontSize: 18, fontFamily: "Inter_700Bold", textAlign: "right" },
  body: { fontSize: 14, lineHeight: 22, fontFamily: "Inter_400Regular", textAlign: "right" },
  primary: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 15 },
  later: { minHeight: 40, alignItems: "center", justifyContent: "center" },
  laterText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
});
