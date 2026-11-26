# iOS Push Notifications (UAT)

المعمارية: `MOFK iOS UAT → Render UAT → Expo Push → APNs → iPhone`.

- Bundle UAT: `com.mfk.diagnostics.uat`
- الإنتاج `com.mfk.diagnostics` لا يُغيَّر من إعدادات UAT.
- الإرسال العام يبقى `MFK_PUSH_SEND_ENABLED=false` حتى اجتياز الاختبار على جهاز حقيقي.
- مفتاح APNs `.p8` يُحفظ في EAS فقط، وليس في Git.

## حالة التنفيذ في snapshot

انظر تقرير التدقيق في نفس الجلسة. لا يُنشأ مفتاح APNs جديد قبل فحص المفتاح الحالي في EAS.

## جداول الخدمات والتزامن

إنشاء صفوف `maintenance_schedule` مفصول عن تفعيل التنبيهات. المسارات التي تكتب الجداول: `POST /notifications/cover-all-services`، وPATCH عندما `coverAllServices === true`، ومسح الاستحقاق (`runDueNotificationScan`).

المخطّط يبقي الصف الموجود لنفس `serviceType` (`keep`/`fill`) ولا يُدخل صفًا ثانيًا إذا كانت القائمة المقروءة تحتوي النوع. لا يوجد قيد فريد على `(vehicle_id, service_type)` في المخطط الحالي. سباق بين due-job وcover-all على مركبة بلا صف قد يُنتج تكرارًا نادرًا. لم تُضف هجرة في هذه الجولة.
