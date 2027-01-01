import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CODE_RE = /\b([PCBU][0-9A-F]{4})\b/gi;

const SYSTEM = {
  P: "المحرك وناقل الحركة",
  C: "الهيكل والفرامل والثبات",
  B: "الوسائد والكهرباء والهيكل الداخلي",
  U: "اتصال وحدات السيارة",
};

const FAMILY = {
  P01: {
    title: "خلل في خليط الوقود أو الهواء",
    summary: "كمية الهواء أو الوقود الخارجة عن النطاق. غالبًا تسريب هواء، حساس هواء، أو ضعف ضخ الوقود.",
    drive: "تمشِ بحذر لمسافة قصيرة وتجنب التسارع العنيف.",
    actions: ["افحص خراطيم الهواء والفلتر.", "إذا تكرر الكود افحص حساس الهواء وضغط الوقود."],
    severity: "medium",
  },
  P02: {
    title: "خلل في دائرة الحقن أو ضغط الوقود",
    summary: "الحقن أو ضغط الوقود خارج النطاق. السبب الشائع بخاخ أو طرمبة أو فلتر وقود.",
    drive: "قد تمشي السيارة مع ضعف عزم.",
    actions: ["لا تتجاهل التقطيع أو ضعف السحب.", "افحص ضغط الوقود والبخاخات."],
    severity: "medium",
  },
  P03: {
    title: "احتراق غير منتظم في المحرك",
    summary: "أسطوانة أو أكثر ما تحترق صح. الأسباب الشائعة بواجي، كويل، بخاخ، أو تسريب هواء.",
    drive: "إذا اللمبة تومض أوقف السيارة. إذا ثابتة، مشي قصير بدون ضغط على المحرك.",
    actions: ["ابدأ بالبواجي والكويل.", "لا تكمل مشوار طويل واللمبة تومض."],
    severity: "high",
  },
  P04: {
    title: "خلل في العادم أو الانبعاثات",
    summary: "حساس أكسجين أو محول حفاز أو صمام EGR خارج القراءة المتوقعة.",
    drive: "القيادة ممكنة غالبًا إذا ما فيه ضعف عزم أو رائحة حادة.",
    actions: ["راقب الاستهلاك وضعف السحب.", "افحص حساس الأكسجين والعادم قبل تغيير المحول."],
    severity: "medium",
  },
  P05: {
    title: "خلل في سرعة المحرك أو وضع الوقوف",
    summary: "المحرك ما يثبت دورانه عند الوقوف. غالبًا جسم الخانق أو تسريب هواء أو حساس.",
    drive: "تمشِ بحذر وراقب التذبذب عند التوقف.",
    actions: ["نظّف أو افحص جسم الخانق.", "افحص تسريب الهواء إذا الدوران يرتفع وينزل."],
    severity: "medium",
  },
  P06: {
    title: "خلل في وحدة التحكم أو دوائرها",
    summary: "إشارة كهربائية أو وحدة التحكم تحتاج تحقق. مو كل كود هنا يعني تغيير الكمبيوتر.",
    drive: "راقب الأعراض ولا تمسح الكود قبل تسجيله.",
    actions: ["افحص الفيش والأسلاك أولًا.", "اعرض الكود على فني إذا رجع بعد المسح."],
    severity: "medium",
  },
  P07: {
    title: "خلل في ناقل الحركة",
    summary: "القير يرسل تنبيه. الأسباب الشائعة زيت القير، حساس سرعة، أو صمامات التحكم.",
    drive: "تجنب المشاوير الطويلة إذا فيه تعليق أو اهتزاز أو تأخير نقل.",
    actions: ["افحص مستوى وحالة زيت القير.", "لا تكمل إذا القير يفصل أو يطرق."],
    severity: "high",
  },
  P08: {
    title: "خلل في ناقل الحركة أو التحكم بالدفع",
    summary: "نظام النقل أو التحكم بالدفع خارج النطاق.",
    drive: "قلل الحمل وراقب التعليق أو الاهتزاز.",
    actions: ["افحص زيت القير.", "افحص أقرب ورشة إذا النقل صار غير منتظم."],
    severity: "high",
  },
  C00: {
    title: "خلل في الفرامل أو نظام الثبات",
    summary: "رمز هيكل مرتبط بالفرامل أو ABS أو الثبات.",
    drive: "إذا دواسة الفرامل طرية أو اللمبة حمراء لا تعتمد على الفرملة العادية.",
    actions: ["افحص مستوى زيت الفرامل.", "أوقف السيارة إذا الفرملة ضعيفة."],
    severity: "high",
  },
  C07: {
    title: "خلل في حساس ضغط الإطار",
    summary: "حساس ضغط الكفر ما يرسل قراءة صحيحة.",
    drive: "تمشِ بحذر وتأكد ضغط الإطارات يدويًا.",
    actions: ["افحص ضغط الكفرات.", "بدّل بطارية الحساس إذا الضغط سليم والكود راجع."],
    severity: "medium",
  },
  B00: {
    title: "خلل في الوسائد الهوائية",
    summary: "نظام الوسائد أو حزام الأمان يسجل خلل. الوسادة قد لا تفتح وقت الحادث.",
    drive: "السيارة تمشي، لكن نظام الأمان غير مضمون.",
    actions: ["لا تمسح الكود قبل الفحص.", "افحص نظام الوسائد عند فني."],
    severity: "high",
  },
  U01: {
    title: "انقطاع اتصال بين وحدات السيارة",
    summary: "وحدة ما ترد على الشبكة. غالبًا فيش، سلك، أو ضعف بطارية.",
    drive: "إذا ما فيه أعراض قيادة، افحص البطارية والفيش أولًا.",
    actions: ["افحص شحن البطارية.", "افحص الفيش المرتبط بالوحدة المذكورة في الكود."],
    severity: "medium",
  },
};

const EXACT = {
  P0171: {
    title: "خليط الوقود فقير",
    summary: "الهواء أكثر من الوقود. الأسباب الشائعة تسريب هواء، حساس هواء متسخ، أو ضعف طرمبة البنزين.",
    drive: "تمشِ بحذر وتجنب التسارع العنيف.",
    actions: ["افحص خراطيم الهواء بعد الفلتر.", "إذا استمر، افحص حساس الهواء وضغط الوقود."],
    severity: "medium",
  },
  P0300: {
    title: "احتراق غير منتظم في أكثر من أسطوانة",
    summary: "المحرك يتقطع. غالبًا بواجي أو كويلات أو تسريب هواء أو وقود ضعيف.",
    drive: "إذا اللمبة تومض أوقف السيارة. إذا ثابتة، مشي قصير فقط.",
    actions: ["افحص البواجي والكويلات.", "لا تكمل مشوار واللمبة تومض."],
    severity: "high",
  },
  P0420: {
    title: "كفاءة المحول الحفاز منخفضة",
    summary: "العادم ما ينظف الانبعاثات بالكفاءة المطلوبة. أحيانًا السبب حساس أكسجين وليس المحول نفسه.",
    drive: "القيادة ممكنة عادة إذا ما فيه ضعف عزم أو رائحة حادة.",
    actions: ["افحص حساسات الأكسجين أولًا.", "لا تغيّر المحول قبل التأكد من سبب الكود."],
    severity: "medium",
  },
  P0128: {
    title: "حرارة المحرك أقل من المطلوب",
    summary: "المحرك يتأخر يوصل حرارة التشغيل. غالبًا بلف الحرارة عالق مفتوح.",
    drive: "القيادة ممكنة، مع استهلاك أعلى وتدفئة أضعف.",
    actions: ["افحص بلف الحرارة.", "راقب مؤشر الحرارة."],
    severity: "low",
  },
  P0115: {
    title: "خلل في حساس حرارة سائل التبريد",
    summary: "قراءة حرارة المحرك غير صحيحة. قد يسبب مروحة أو خليط غير مناسب.",
    drive: "راقب مؤشر الحرارة ولا تعتمد عليه وحده.",
    actions: ["افحص الحساس والفيش.", "تأكد مستوى ماء الرديتر."],
    severity: "medium",
  },
  P0562: {
    title: "جهد النظام منخفض",
    summary: "البطارية أو الدينمو ما يعطي الجهد المطلوب.",
    drive: "قد تطفي السيارة فجأة إذا الشحن ضعيف.",
    actions: ["افحص البطارية والدينمو.", "لا تعتمد على تشغيل متكرر إذا الأنوار تضعف."],
    severity: "high",
  },
  P0700: {
    title: "طلب فحص من وحدة ناقل الحركة",
    summary: "القير سجل عطل ويطلب قراءة الأكواد الخاصة به.",
    drive: "إذا النقل طبيعي، افحص قريب. إذا فيه تعليق أو طرق، قلل القيادة.",
    actions: ["اقرأ أكواد القير.", "افحص زيت القير."],
    severity: "high",
  },
};

const SYMPTOMS = [
  {
    test: /حرار|سخون|يغلي|رديتر/,
    title: "ارتفاع حرارة المحرك",
    answer: "الحرارة العالية غالبًا من نقص ماء الرديتر، أو رديتر مسدود، أو مروحة ما تشتغل، أو بلف حرارة عالق. إذا المؤشر في الأحمر أو طلع بخار، أوقف السيارة. لا تفتح غطاء الرديتر وهو حار. بعد ما تبرد، تأكد مستوى الماء، وشغّل المكيف، وإذا المروحة ما اشتغلت أو الحرارة رجعت أوقفها وافحص الرديتر والمروحة.",
    causes: ["نقص ماء الرديتر", "مروحة لا تعمل", "بلف حرارة أو رديتر"],
    actions: ["أوقف السيارة إذا المؤشر في الأحمر.", "افحص مستوى الماء بعد أن تبرد.", "افحص المروحة والرديتر."],
    severity: "high",
    canContinueDriving: false,
  },
  {
    test: /تقطيع|تقطع|يقطع|تقطّع|يرجف|يهتز|احتراق|بواجي|كويل/,
    title: "تقطيع المحرك",
    answer: "تقطيع المحرك غالبًا من بواجي أو كويل أو بخاخ أو تسريب هواء. إذا لمبة المكينة تومض أوقف السيارة لأن الاحتراق غير المنتظم يضر المحول الحفاز. إذا اللمبة ثابتة، مشي قصير بدون ضغط، وابدأ بفحص البواجي والكويل.",
    causes: ["بواجي مستهلكة", "كويل ضعيف", "بخاخ أو تسريب هواء"],
    actions: ["أوقف السيارة إذا اللمبة تومض.", "افحص البواجي والكويل.", "اقرأ كود القطعة إن وجد."],
    severity: "high",
    canContinueDriving: false,
  },
  {
    test: /فرامل|فرملة|ABS|اي بي اس/,
    title: "مشكلة فرامل",
    answer: "ضعف الفرامل أو لمبة الفرامل الحمراء يعني لا تعتمد على الفرملة. افحص مستوى زيت الفرامل وسماكة الفحمات. إذا الدواسة تنزل أو السيارة ما توقف صح، أوقفها ولا تكمل. لمبة ABS الصفراء تعني نظام منع الانغلاق، والفرامل العادية غالبًا تبقى شغالة لكن بدون مساعدة ABS.",
    causes: ["فحمات مستهلكة", "نقص زيت الفرامل", "خلل ABS"],
    actions: ["أوقف السيارة إذا الفرملة ضعيفة.", "افحص زيت الفرامل والفحمات.", "لا تمسح لمبة الفرامل قبل الفحص."],
    severity: "critical",
    canContinueDriving: false,
  },
  {
    test: /بطاري|ما تدور|ما تشتغل|دينمو|سلف/,
    title: "السيارة لا تدور أو الشحن ضعيف",
    answer: "إذا ما تدور، ابدأ بالبطارية والأقطاب والسلف. إذا تدور ثم تطفي أو الأنوار تضعف أثناء المشي، المشكلة أقرب للدينمو أو السير. جهد منخفض يطلع أكواد كثيرة دفعة واحدة، لذلك افحص الشحن قبل تغيير حساسات.",
    causes: ["بطارية ضعيفة", "أقطاب مرتخية", "دينمو لا يشحن"],
    actions: ["افحص جهد البطارية.", "نظف الأقطاب.", "افحص شحن الدينمو إذا الأنوار تضعف."],
    severity: "high",
    canContinueDriving: null,
  },
  {
    test: /زيت المكينة|لمبة الزيت|ضغط الزيت/,
    title: "ضغط زيت المحرك",
    answer: "لمبة الزيت الحمراء تعني أوقف المحرك فورًا. كمل مشي والزيت ناقص أو الضغط ضعيف يخرب المكينة. بعد الإيقاف، افحص مستوى الزيت. إذا المستوى سليم واللمبة باقية، لا تشغلها وودها فحص.",
    causes: ["زيت ناقص", "ضغط زيت ضعيف", "حساس ضغط الزيت"],
    actions: ["أوقف المحرك فورًا.", "افحص مستوى الزيت.", "لا تكمل القيادة واللمبة حمراء."],
    severity: "critical",
    canContinueDriving: false,
  },
  {
    test: /قير|ناقل|جير|تعليق النقل/,
    title: "مشكلة ناقل الحركة",
    answer: "تعليق القير أو تأخير النقل أو الطرق غالبًا من زيت القير أو حساس أو صمامات التحكم. إذا القير يفصل أو ما ينقل، قلل القيادة وافحص مستوى الزيت. لا تكمل مشوار طويل والقير يطرق.",
    causes: ["زيت قير متأخر", "حساس سرعة", "صمام تحكم"],
    actions: ["افحص مستوى وحالة زيت القير.", "اقرأ أكواد القير.", "قلل القيادة إذا النقل غير منتظم."],
    severity: "high",
    canContinueDriving: false,
  },
];

let lookupCache;

function officialLookup() {
  if (lookupCache) return lookupCache;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "../data/dtc-lookup.json"),
    path.join(here, "data/dtc-lookup.json"),
    path.join(process.cwd(), "src/data/dtc-lookup.json"),
    path.join(process.cwd(), "dist/data/dtc-lookup.json"),
    path.join(process.cwd(), "artifacts/api-server/src/data/dtc-lookup.json"),
  ];
  for (const candidate of candidates) {
    try {
      lookupCache = JSON.parse(readFileSync(candidate, "utf8"));
      return lookupCache;
    } catch {
      // Try the next packaged location.
    }
  }
  lookupCache = {};
  return lookupCache;
}

export function extractDtcCodes(text) {
  const found = String(text || "").toUpperCase().match(CODE_RE) || [];
  return [...new Set(found)];
}

function familyFor(code) {
  const normalized = code.trim().toUpperCase();
  return FAMILY[normalized.slice(0, 3)] || FAMILY[`${normalized[0]}0${normalized[2]}`] || null;
}

export function explainFaultCode(code, extra = {}) {
  const normalized = String(code || "").trim().toUpperCase();
  const exact = EXACT[normalized];
  const family = familyFor(normalized);
  const official = officialLookup()[normalized] || extra.descriptionEn || null;
  const storedTitle = String(extra.descriptionAr || "").trim();
  const storedCauses = Array.isArray(extra.possibleCauses) ? extra.possibleCauses.filter(Boolean).slice(0, 3) : [];
  const storedAction = String(extra.actionReasonAr || "").trim();
  const base = exact || family || {
    title: storedTitle || official || "كود من وحدة التحكم",
    summary: official
      ? `الكود ${normalized} يعني: ${official}.`
      : `الكود ${normalized} من نظام ${SYSTEM[normalized[0]] || "السيارة"}.`,
    drive: "راقب الأعراض ولا تمسح الكود قبل ما تسجله.",
    actions: ["سجّل متى يظهر الكود.", "افحص السبب قبل مسح الكود."],
    severity: extra.severity || "medium",
  };

  const officialBit = official && !String(base.summary).includes(official) ? ` المعنى الفني: ${official}.` : "";
  const summary = storedCauses.length
    ? `${base.summary}${officialBit} الأسباب المسجلة: ${storedCauses.join("، ")}.`
    : `${base.summary}${officialBit}`;

  return {
    code: normalized,
    title: storedTitle || base.title,
    summary,
    drive: base.drive,
    actions: storedAction ? [storedAction, ...base.actions].slice(0, 3) : base.actions,
    official,
    system: SYSTEM[normalized[0]] || "السيارة",
    severity: extra.severity || base.severity,
  };
}

export function formatFaultGuideLine(fault) {
  const guide = explainFaultCode(fault.code, fault);
  return `- ${guide.code}: ${guide.title}. ${guide.summary} القيادة: ${guide.drive} الحل: ${guide.actions.join(" ")}`;
}

export function formatAskedCodeGuide(message) {
  const codes = extractDtcCodes(message);
  if (!codes.length) return "";
  return ["دليل الأكواد المذكورة في السؤال:", ...codes.slice(0, 6).map((code) => formatFaultGuideLine({ code }))].join("\n");
}

function vehicleName(vehicle) {
  const name = [vehicle.make, vehicle.model].filter(Boolean).join(" ");
  return `${name}${vehicle.year ? ` ${vehicle.year}` : ""}`.trim() || "مركبتك";
}

function result(answer, severity, canContinueDriving, causes, actions) {
  return {
    answer,
    severity,
    canContinueDriving,
    possibleCauses: causes.slice(0, 5),
    recommendations: actions.slice(0, 5),
    requiredData: [],
    disclaimer: "هذا شرح من أكواد القطعة وبيانات سيارتك. إذا العرض مستمر، الفني يتأكد على السيارة.",
  };
}

function asksAboutFaults(message) {
  return /عطل|أعطال|اعطال|كود|أكواد|اكواد|لمبة|القطعة|تشخيص|DTC|مكينة/i.test(message);
}

function asksAboutMaintenanceOnly(message) {
  return /صيانة|زيت|موعد|فرامل الدورية|تغيير/.test(message) && !asksAboutFaults(message) && !extractDtcCodes(message).length;
}

export function localFaultAnswer(message, snapshot) {
  const text = String(message || "").trim();
  if (!text || asksAboutMaintenanceOnly(text)) return null;

  const codes = extractDtcCodes(text);
  const symptom = SYMPTOMS.find((item) => item.test.test(text));
  if (!codes.length && !symptom && !asksAboutFaults(text)) return null;

  const vehicles = Array.isArray(snapshot?.vehicles) ? snapshot.vehicles : [];
  const primary = vehicles[0];
  const name = primary ? vehicleName(primary) : "سيارتك";

  if (codes.length) {
    const guides = codes.slice(0, 4).map((code) => explainFaultCode(code));
    const answer = guides
      .map((guide) => `${guide.code} على ${name}: ${guide.title}. ${guide.summary} ${guide.drive} الحل: ${guide.actions.join(" ")}`)
      .join(" ");
    const worst = guides.some((guide) => guide.severity === "high" || guide.severity === "critical") ? "high" : "medium";
    return result(
      answer,
      worst,
      worst === "high" ? false : true,
      guides.map((guide) => guide.title),
      guides.flatMap((guide) => guide.actions),
    );
  }

  if (symptom) {
    return result(`${name}: ${symptom.answer}`, symptom.severity, symptom.canContinueDriving, symptom.causes, symptom.actions);
  }

  if (!vehicles.length) {
    return result(
      "ما فيه مركبة مسجلة في الحساب. أضف السيارة واربط القطعة عشان أقرأ الأكواد وأعطيك الحل.",
      "low",
      null,
      [],
      ["أضف المركبة.", "اربط القطعة واعمل فحص."],
    );
  }

  const blocks = vehicles.map((vehicle) => {
    const faults = Array.isArray(vehicle.faults) ? vehicle.faults : [];
    if (!faults.length) {
      return `${vehicleName(vehicle)}: ما فيه أكواد أعطال نشطة مسجلة من القطعة. إذا لمبة المكينة طافية، السيارة ما سجلت كود حاليًا. إذا اللمبة شغالة، اربط القطعة واعمل فحص عشان الكود يطلع وأعطيك حله.`;
    }
    return faults
      .slice(0, 6)
      .map((fault) => {
        const guide = explainFaultCode(fault.code, fault);
        return `${vehicleName(vehicle)} فيها ${guide.code}: ${guide.title}. ${guide.summary} ${guide.drive} الحل: ${guide.actions.join(" ")}`;
      })
      .join(" ");
  });

  const hasFault = vehicles.some((vehicle) => Array.isArray(vehicle.faults) && vehicle.faults.length);
  return result(
    blocks.join(" "),
    hasFault ? "high" : "none",
    hasFault ? null : true,
    hasFault ? vehicles.flatMap((vehicle) => (vehicle.faults || []).map((fault) => explainFaultCode(fault.code, fault).title)) : [],
    hasFault
      ? ["لا تمسح الكود قبل فهم السبب.", "نفّذ خطوة الفحص المذكورة للكود.", "إذا رجع الكود بعد المسح، افحص عند فني."]
      : ["إذا ظهرت لمبة، اربط القطعة واعمل فحص.", "صف العرض إذا ما فيه كود: حرارة، تقطيع، فرامل، أو صوت."],
  );
}
