# تقرير تنفيذ iOS Push — UAT snapshot

تاريخ: 2026-11-26  
المسار: `C:\Users\Admin\Documents\Codex\mofk-uat-build19-snapshot`  
قرار الإرسال الجماعي: ما زال مقفولًا (`MFK_PUSH_SEND_ENABLED=false`).  
Commit محلي بعد المراجعة النهائية فقط. لم يُنفَّذ Build / Submit / Push.

## المعمارية الفعلية

`تطبيق مفك UAT (com.mfk.diagnostics.uat) → https://mofk-uat-api.onrender.com → Expo Push Service → APNs → iPhone`

لا يُستخدم FCM على iOS. التوكن المتوقع: `ExponentPushToken[...]`.

## جدول التدقيق

| العنصر | الحالة | ملاحظة |
|---|---|---|
| `docs/IOS_PUSH_NOTIFICATIONS.md` | كان ناقصًا | أُضيف |
| `plugins/with-notifications.js` | موجود ويحتاج اختبار بناء | يضبط `aps-environment` و`remote-notification` لمسار UAT فقط |
| تسجيل/إلغاء التوكن | موجود وكان ناقصًا عند الخروج | `logout` يلغي التوكن ويصفّر الشارة قبل إنهاء الجلسة |
| `POST /api/devices/push-token` | موجود ويعمل منطقيًا | JWT الجلسة يحدد المستخدم؛ لا يقبل FCM |
| جدول الأجهزة | موجود ويحتاج اختبار Render | `device_push_tokens` عبر API postgres |
| Expo sender | موجود ومقفول | `push_send_disabled` حتى تفعيل العلم |
| EAS APNs Key | يحتاج فحصًا يدويًا | `eas credentials` فشل غير تفاعليًا؛ لا يُنشأ مفتاح جديد |
| Bundle إنتاج | لم يُغيَّر | `com.mfk.diagnostics` كما هو في `app.json` |
| Bundle UAT | موجود | `com.mfk.diagnostics.uat` عبر `app.config.js` عند `EXPO_PUBLIC_MFK_ENV=uat` |
| Preferences / Quiet hours / Dedup | موجود | لم يُحذف أي نوع تنبيه |
| Deep link | موجود وكان ناقص المسارات | allowlist + ملكية المركبة عبر `/destination` |
| Local OTP | مُغلق للتسجيل | `otpMode=mock` لا يسجّل توكن |
| صلاحية iOS | كانت تُطلب عند كل دخول | أصبحت بعد شرح عربي، ولا تُعاد تلقائيًا بعد الرفض |
| وصول APNs للجهاز | لم يُثبت | يحتاج بناء أصلي + مفتاح EAS + اختبار آيفون |

## المخاطر

- وجود APNs Key في الحساب لا يثبت وصول التنبيه للجهاز.
- بروفايل `uat` الداخلي كان بلا `EXPO_PUBLIC_API_BASE_URL`؛ أُضيف لـ UAT فقط حتى يمرّ التوكن عبر Render لا عبر REST العميل.
- Silent push لا يُستخدم لإظهار التنبيه؛ الاعتماد على Alert Payload.
- اختبار الجهاز الحقيقي لم يُنفَّذ في هذه الجولة.

## الملفات المعدّلة (UAT snapshot)

- `artifacts/mfk-mobile/app.config.js`
- `artifacts/mfk-mobile/eas.json` (بروفايلات uat / testflight-uat فقط)
- `artifacts/mfk-mobile/plugins/with-notifications.js`
- `artifacts/mfk-mobile/lib/app-notifications.ts`
- `artifacts/mfk-mobile/lib/push-registration.mjs`
- `artifacts/mfk-mobile/lib/notification-payload.mjs` (جديد)
- `artifacts/mfk-mobile/lib/notification-destinations.mjs`
- `artifacts/mfk-mobile/hooks/useAppNotifications.ts`
- `artifacts/mfk-mobile/components/IosPushPermissionPrompt.tsx` (جديد)
- `artifacts/mfk-mobile/app/_layout.tsx`
- `artifacts/mfk-mobile/app/(tabs)/profile.tsx`
- `artifacts/mfk-mobile/context/AuthContext.tsx` (إلغاء التوكن عند الخروج فقط)
- `artifacts/api-server/src/services/expo-push.mjs`
- `artifacts/api-server/src/services/notification-orchestrator.ts`
- `artifacts/api-server/src/services/notification-destinations.mjs`
- `artifacts/api-server/test/ios-uat-push-path.test.mjs` (جديد)
- `docs/IOS_PUSH_NOTIFICATIONS.md`
- `docs/IOS_PUSH_UAT_EXECUTION_REPORT.md`

لم يُعدَّل تسجيل الدخول أو OTP أو صفحات المركبات/البنزين/الصيانة.

## الاختبارات البرمجية

`node --test artifacts/api-server/test/ios-uat-push-path.test.mjs` → 5 ناجحة.

لم تُنفَّذ اختبارات تكامل حيّة ضد Render (تتطلب JWT حقيقي وإرسال). لم تُنفَّذ اختبارات آيفون.

## إعداد خارجي ما زال مطلوبًا

1. تسجيل الدخول إلى EAS وفحص APNs Auth Key الحالي لفريق Apple وتطبيق UAT — بدون إنشاء مفتاح جديد إن وُجد.
2. بناء أصلي UAT بعد المراجعة (ليس Expo Go).
3. على آيفون: السماح، تسجيل التوكن، ثم فقط بعد أمر صريح اختبار `self-test` للمستخدم الحالي مع `MFK_UAT_PUSH_PROBE` دون فتح الإرسال الجماعي.
4. اختبار Foreground / Background / Terminated / الشاشة المقفلة / تبديل الحساب.

## قرار GO / NO-GO

**NO-GO لوصول APNs الحقيقي.** مسار التطبيق والخادم جاهز للاختبار على جهاز، لكن مفتاح EAS غير مؤكد بهذه الجلسة، ولا يوجد إثبات جهاز، والإرسال العام ما زال مقفولًا عمدًا.
