import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { AccountInfoScreen } from "@/components/AccountInfoScreen";
import { ArabicText } from "@/components/ArabicText";
import { useColors } from "@/hooks/useColors";
import {
  getNotificationPermission,
  getNotificationsEnabled,
  getPushRegisterDiagnostics,
} from "@/lib/app-notifications";
import { SERVICE_TYPES, formatDate, formatKm } from "@/lib/maintenance-catalog";
import { describeNotificationUiState } from "@/lib/notification-preference-policy.mjs";
import { rowDir } from "@/lib/layout";

type ServiceRow = {
  serviceType: string;
  serviceTypeAr: string;
  scheduled?: boolean;
  nextDueKm?: number | null;
  nextDueAt?: string | null;
  status?: string;
};

type CoverageVehicle = {
  vehicleId: string;
  vehicleName: string;
  services: ServiceRow[];
};

async function fetchCoverage() {
  const response = await fetch("/api/notifications/preferences", {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });
  const data = response.ok ? await response.json() : {};
  return data as {
    pushEnabled?: boolean;
    maintenanceEnabled?: boolean;
    recommendationsEnabled?: boolean;
    diagnosticsEnabled?: boolean;
    documentsEnabled?: boolean;
    deviceEnabled?: boolean;
    subscriptionsEnabled?: boolean;
    coverage?: { catalog?: ServiceRow[]; vehicles?: CoverageVehicle[] };
  };
}

function statusLabel(status?: string) {
  if (status === "overdue") return "متأخرة — التنبيه يُنشأ عند المسح إن كانت التنبيهات مفعّلة";
  if (status === "upcoming") return "قريبة — عند العتبة إذا كانت التنبيهات مفعّلة";
  if (status === "scheduled") return "موعد تالي محفوظ في الجدول";
  return "ضمن كتالوج الخدمات";
}

function ServiceCoverageFooter() {
  const colors = useColors();
  const coverageQuery = useQuery({
    queryKey: ["notification-service-coverage"],
    queryFn: fetchCoverage,
  });
  const localEnabledQuery = useQuery({
    queryKey: ["notification-pref"],
    queryFn: getNotificationsEnabled,
  });
  const permissionQuery = useQuery({
    queryKey: ["notification-permission"],
    queryFn: getNotificationPermission,
  });
  const tokenQuery = useQuery({
    queryKey: ["notification-token-diag"],
    queryFn: getPushRegisterDiagnostics,
  });

  const vehicles = coverageQuery.data?.coverage?.vehicles ?? [];
  const catalog =
    coverageQuery.data?.coverage?.catalog?.length
      ? coverageQuery.data.coverage.catalog
      : SERVICE_TYPES.filter((item) => item.value !== "other").map((item) => ({
          serviceType: item.value,
          serviceTypeAr: item.label,
        }));
  const ui = describeNotificationUiState({
    globalEnabled: localEnabledQuery.data === true && coverageQuery.data?.pushEnabled !== false,
    permissionGranted: permissionQuery.data?.granted === true,
    permissionStatus: permissionQuery.data?.status || "undetermined",
    tokenRegistered: tokenQuery.data?.ok === true,
  });
  const categories = [
    { on: coverageQuery.data?.maintenanceEnabled === true, label: "الصيانة" },
    { on: coverageQuery.data?.recommendationsEnabled === true, label: "التوصيات" },
    { on: coverageQuery.data?.diagnosticsEnabled === true, label: "الأعطال" },
    { on: coverageQuery.data?.documentsEnabled === true, label: "الوثائق" },
    { on: coverageQuery.data?.deviceEnabled === true, label: "قطعة مفك" },
    { on: coverageQuery.data?.subscriptionsEnabled === true, label: "الاشتراك" },
  ];

  return (
    <View style={styles.wrap}>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <ArabicText style={[styles.heading, { color: colors.foreground }]}>حالة التنبيهات</ArabicText>
        <ArabicText style={[styles.hint, { color: colors.mutedForeground }]}>{ui.label}</ArabicText>
        <ArabicText style={[styles.meta, { color: colors.mutedForeground }]}>
          التفعيل العام: {ui.globalEnabled ? "مفعّل" : "موقوف"}
        </ArabicText>
        <ArabicText style={[styles.meta, { color: colors.mutedForeground }]}>
          صلاحية الآيفون: {ui.permissionGranted ? "مسموحة" : ui.permissionStatus === "denied" ? "مرفوضة" : "غير محسومة"}
        </ArabicText>
        <ArabicText style={[styles.meta, { color: colors.mutedForeground }]}>
          تسجيل الجهاز: {ui.tokenRegistered ? "تم" : "غير مسجّل"} — لا يعني وحده أن التنبيهات تعمل
        </ArabicText>
        <ArabicText style={[styles.meta, { color: colors.mutedForeground }]}>
          شاشة القفل: {ui.lockScreenWorking ? "جاهزة" : "لا تعمل"}
        </ArabicText>
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <ArabicText style={[styles.heading, { color: colors.foreground }]}>تفضيلات الأنواع</ArabicText>
        {categories.map((item) => (
          <View key={item.label} style={styles.row}>
            <Ionicons name={item.on ? "checkmark-circle" : "close-circle"} size={18} color={item.on ? colors.success : colors.mutedForeground} />
            <ArabicText style={[styles.rowLabel, { color: colors.foreground }]}>{item.label}</ArabicText>
          </View>
        ))}
      </View>

      {vehicles.length === 0 ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <ArabicText style={[styles.heading, { color: colors.foreground }]}>خدمات الصيانة</ArabicText>
          <ArabicText style={[styles.hint, { color: colors.mutedForeground }]}>
            عرض فقط. فتح هذه الصفحة لا يغيّر التفعيل ولا يطلب إذن الآيفون.
          </ArabicText>
          {catalog.map((item) => (
            <View key={item.serviceType} style={styles.row}>
              <Ionicons name="notifications-outline" size={18} color={colors.primary} />
              <ArabicText style={[styles.rowLabel, { color: colors.foreground }]}>
                {item.serviceTypeAr}
              </ArabicText>
            </View>
          ))}
        </View>
      ) : (
        vehicles.map((vehicle) => (
          <View key={vehicle.vehicleId} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <ArabicText style={[styles.heading, { color: colors.foreground }]}>{vehicle.vehicleName}</ArabicText>
            {vehicle.services.map((service) => (
              <View key={service.serviceType} style={styles.serviceBlock}>
                <View style={styles.row}>
                  <Ionicons name="ellipse-outline" size={18} color={colors.mutedForeground} />
                  <ArabicText style={[styles.rowLabel, { color: colors.foreground }]}>{service.serviceTypeAr}</ArabicText>
                </View>
                <ArabicText style={[styles.meta, { color: colors.mutedForeground }]}>
                  {statusLabel(service.status)}
                  {service.nextDueKm != null ? ` · ${formatKm(service.nextDueKm)}` : ""}
                  {service.nextDueAt ? ` · ${formatDate(String(service.nextDueAt).slice(0, 10))}` : ""}
                </ArabicText>
              </View>
            ))}
          </View>
        ))
      )}

      {coverageQuery.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
    </View>
  );
}

export default function NotificationSettingsScreen() {
  return (
    <AccountInfoScreen
      title="إعدادات الإشعارات"
      subtitle="عرض الحالة والتفضيلات دون تغييرها"
      sections={[
        {
          title: "هذه الصفحة للعرض",
          body: "التفعيل والإيقاف من زر التنبيهات في حسابي. فتح الإعدادات أو إغلاقها لا يغيّر التفضيلات ولا يطلب صلاحية الآيفون.",
          icon: "eye-outline",
        },
      ]}
      footer={<ServiceCoverageFooter />}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, padding: 14, gap: 10 },
  heading: { fontSize: 16, fontFamily: "Inter_700Bold", textAlign: "right" },
  hint: { fontSize: 13, lineHeight: 20, fontFamily: "Inter_400Regular", textAlign: "right" },
  row: { flexDirection: rowDir, alignItems: "center", gap: 8 },
  rowLabel: { flex: 1, fontSize: 14, fontFamily: "Inter_600SemiBold", textAlign: "right" },
  serviceBlock: { gap: 4 },
  meta: { fontSize: 12, lineHeight: 18, fontFamily: "Inter_400Regular", textAlign: "right" },
});
