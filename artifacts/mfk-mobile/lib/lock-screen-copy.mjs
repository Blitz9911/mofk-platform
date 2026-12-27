/** Lock-screen / banner copy. No plate, VIN, or vehicle name. */

export const LOCK_SCREEN_COPY = {
  push_probe: {
    title: "تم تفعيل تنبيهات مفك",
    body: "بننبّهك على الصيانة القريبة والتنبيهات داخل الحساب.",
  },
  uat_self_test: {
    title: "إشعار تجريبي",
    body: "هذا اختبار UAT للمستخدم الحالي فقط. لا يحتوي بيانات مركبة.",
  },
  maintenance_upcoming: {
    title: "قرب موعد صيانة سيارتك",
    body: "سيارتك اقتربت من موعد الصيانة المسجل. افتح مفك لمعرفة التفاصيل.",
  },
  maintenance_overdue: {
    title: "موعد الصيانة متأخر",
    body: "حسب البيانات المسجلة، تجاوزت سيارتك موعد الصيانة. راجع التفاصيل في مفك.",
  },
  maintenance: {
    title: "قرب موعد صيانة سيارتك",
    body: "سيارتك اقتربت من موعد الصيانة المسجل. افتح مفك لمعرفة التفاصيل.",
  },
  maintenance_completed: {
    title: "تم تسجيل الصيانة",
    body: "تم إغلاق التذكيرات السابقة لهذه الخدمة. الدورة الجديدة تُحسب من السجل.",
  },
  dtc_new: {
    title: "فيه ملاحظة في فحص سيارتك",
    body: "رصد مفك رمز عطل جديدًا يحتاج مراجعة. افتح نتيجة التشخيص.",
  },
  dtc_reappeared: {
    title: "رجع رمز عطل سابق",
    body: "ظهر رمز عطل سبق رصده في سيارتك. راجع نتيجة الفحص.",
  },
  document_insurance: {
    title: "قرب انتهاء تأمين سيارتك",
    body: "راجع وثيقة التأمين داخل تطبيق مفك.",
  },
  document_registration: {
    title: "قرب انتهاء استمارة سيارتك",
    body: "راجع الاستمارة داخل تطبيق مفك.",
  },
  document_inspection: {
    title: "قرب موعد الفحص الدوري",
    body: "راجع موعد الفحص الدوري داخل تطبيق مفك.",
  },
  odometer_review: {
    title: "مراجعة قراءة العداد",
    body: "يوجد فرق كبير بين قراءتين للعداد. راجع السجل داخل التطبيق.",
  },
  subscription_expired: {
    title: "انتهى الاشتراك",
    body: "راجع حالة الباقة داخل التطبيق.",
  },
  subscription_renewal: {
    title: "اقتراب تجديد الاشتراك",
    body: "راجع حالة الباقة داخل التطبيق.",
  },
  subscription_activated: {
    title: "تم تفعيل الاشتراك",
    body: "راجع تفاصيل الباقة داخل التطبيق.",
  },
  subscription_payment_failed: {
    title: "تعذر إتمام الدفع",
    body: "راجع تفاصيل الباقة داخل التطبيق.",
  },
  obd_pair_success: {
    title: "تم ربط جهاز مفك",
    body: "افتح صفحة الجهاز للمتابعة.",
  },
  obd_pair_error: {
    title: "تعذر ربط جهاز مفك",
    body: "افتح صفحة الجهاز للمتابعة.",
  },
  recommendation_new: {
    title: "تنبيه من مفك",
    body: "لديك تحديث متعلق بمركبتك.",
  },
  recommendation_priority: {
    title: "تنبيه من مفك",
    body: "لديك تحديث متعلق بمركبتك.",
  },
  fuel_low: {
    title: "الخزان يحتاج تعبئة",
    body: "مستوى البنزين منخفض حسب قراءة مفك. راجع صفحة البنزين.",
  },
  fuel_filled: {
    title: "تم رصد تعبئة بنزين",
    body: "سجّلنا التعبئة من قراءة القطعة. راجع الكمية والسعر في صفحة البنزين.",
  },
  coolant_high: {
    title: "حرارة المحرك مرتفعة",
    body: "رصد مفك ارتفاع حرارة سائل التبريد. راجع التوصيات داخل الحساب.",
  },
  battery_low: {
    title: "جهد البطارية منخفض",
    body: "رصد مفك انخفاض جهد البطارية. راجع التوصيات داخل الحساب.",
  },
};

const FALLBACK = { title: "تنبيه من مفك", body: "لديك تحديث متعلق بمركبتك." };

export function lockScreenCopy(type) {
  const key = String(type || "");
  if (LOCK_SCREEN_COPY[key]) return LOCK_SCREEN_COPY[key];
  if (key.startsWith("maintenance")) return LOCK_SCREEN_COPY.maintenance_upcoming;
  if (key.startsWith("dtc")) return LOCK_SCREEN_COPY.dtc_new;
  if (key.startsWith("document")) return LOCK_SCREEN_COPY.document_insurance;
  if (key.startsWith("subscription")) return LOCK_SCREEN_COPY.subscription_renewal;
  if (key.startsWith("obd")) return LOCK_SCREEN_COPY.obd_pair_success;
  if (key.startsWith("fuel")) return LOCK_SCREEN_COPY.fuel_low;
  if (key.startsWith("coolant")) return LOCK_SCREEN_COPY.coolant_high;
  if (key.startsWith("battery")) return LOCK_SCREEN_COPY.battery_low;
  return FALLBACK;
}
