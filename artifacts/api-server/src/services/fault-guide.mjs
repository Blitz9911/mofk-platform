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
  P0301: {
    title: "تقطيع في الأسطوانة 1",
    summary: "الأسطوانة 1 ما تحترق بانتظام. ابدأ ببوجي وكويل وبخاخ هذه الأسطوانة قبل تغيير قطع عامة.",
    drive: "إذا اللمبة تومض أوقف السيارة. إذا ثابتة، مشي قصير بدون ضغط.",
    actions: ["بدّل بوجي الأسطوانة 1 مع أسطوانة سليمة للمقارنة.", "افحص كويل وبخاخ الأسطوانة 1.", "إذا التقطيع انتقل مع البوجي فالسبب البوجي."],
    severity: "high",
  },
  P0302: {
    title: "تقطيع في الأسطوانة 2",
    summary: "الأسطوانة 2 ما تحترق بانتظام. افحص بوجي وكويل وبخاخ هذه الأسطوانة تحديدًا.",
    drive: "إذا اللمبة تومض أوقف السيارة. إذا ثابتة، مشي قصير بدون ضغط.",
    actions: ["افحص بوجي وكويل الأسطوانة 2.", "قارن البخاخ إذا التقطيع ثابت على نفس الأسطوانة."],
    severity: "high",
  },
  P0303: {
    title: "تقطيع في الأسطوانة 3",
    summary: "الأسطوانة 3 ما تحترق بانتظام. افحص بوجي وكويل وبخاخ هذه الأسطوانة تحديدًا.",
    drive: "إذا اللمبة تومض أوقف السيارة. إذا ثابتة، مشي قصير بدون ضغط.",
    actions: ["افحص بوجي وكويل الأسطوانة 3.", "قارن البخاخ إذا التقطيع ثابت على نفس الأسطوانة."],
    severity: "high",
  },
  P0304: {
    title: "تقطيع في الأسطوانة 4",
    summary: "الأسطوانة 4 ما تحترق بانتظام. افحص بوجي وكويل وبخاخ هذه الأسطوانة تحديدًا.",
    drive: "إذا اللمبة تومض أوقف السيارة. إذا ثابتة، مشي قصير بدون ضغط.",
    actions: ["افحص بوجي وكويل الأسطوانة 4.", "قارن البخاخ إذا التقطيع ثابت على نفس الأسطوانة."],
    severity: "high",
  },
  P0174: {
    title: "خليط الوقود فقير في الضفة 2",
    summary: "الهواء أكثر من الوقود في الضفة الثانية. غالبًا تسريب هواء أو حساس هواء أو ضعف وقود.",
    drive: "تمشِ بحذر وتجنب التسارع العنيف.",
    actions: ["افحص خراطيم الهواء.", "افحص حساس الهواء وضغط الوقود إذا الكود رجع."],
    severity: "medium",
  },
  P0133: {
    title: "حساس الأكسجين بطيء الاستجابة",
    summary: "حساس الأكسجين الأمامي يتأخر في قراءة الخليط. قد يكون الحساس نفسه أو تسريب عادم أو فيش متسخ.",
    drive: "القيادة ممكنة غالبًا، مع استهلاك أعلى ولمبة مكينة.",
    actions: ["افحص فيش حساس الأكسجين وأسلاكه.", "افحص تسريب العادم قبل الحساس.", "غيّر الحساس إذا الإشارة باقية بطيئة."],
    severity: "medium",
  },
  P0135: {
    title: "سخان حساس الأكسجين لا يعمل",
    summary: "دائرة تسخين حساس الأكسجين مفتوحة أو ضعيفة. هذا عطل كهربائي قبل ما يكون عطل ميكانيكي.",
    drive: "القيادة ممكنة، لكن قراءة الخليط تتأخر والمحرك يصرف أكثر وهو بارد.",
    actions: ["افحص فيوز دائرة السخان.", "قس مقاومة السخان على الحساس.", "افحص الفيش قبل تغيير الحساس."],
    severity: "medium",
  },
  P0335: {
    title: "خلل في حساس عمود المرفق",
    summary: "الكمبيوتر ما يستقبل إشارة دوران المحرك صح. بدونها المكينة قد لا تدور أو تطفي فجأة.",
    drive: "إذا السيارة تطفي أو ما تدور، لا تعتمد عليها في الطريق.",
    actions: ["افحص فيش حساس الكرنك وأسلاكه.", "افحص ترس الإشارة والنظافة حوله.", "لا تغيّر الكمبيوتر قبل التأكد من الإشارة."],
    severity: "high",
  },
  P0340: {
    title: "خلل في حساس عمود الكامات",
    summary: "إشارة توقيت الكامات ضعيفة أو مقطوعة. السبب الشائع فيش أو سلك أو الحساس، وأحيانًا سير أو جنزير التوقيت.",
    drive: "قد تدور السيارة بصعوبة أو تتقطع. افحص قريب.",
    actions: ["افحص فيش حساس الكامات.", "تأكد إشارة الحساس والزيت حولها.", "افحص توقيت السير أو الجنزير إذا الإشارة سليمة والكود راجع."],
    severity: "high",
  },
  P0217: {
    title: "حرارة المحرك أعلى من الحد",
    summary: "الكمبيوتر سجل حرارة زائدة. السبب نقص ماء أو مروحة أو رديتر أو بلف حرارة.",
    drive: "أوقف السيارة إذا المؤشر مرتفع أو طلع بخار.",
    actions: ["أوقف المحرك واتركه يبرد.", "افحص مستوى الماء بعد البرودة.", "افحص المروحة والرديتر."],
    severity: "critical",
  },
  P0442: {
    title: "تسريب صغير في نظام بخار الوقود",
    summary: "نظام EVAP يسرب بخار بنزين. غالبًا غطاء التانكي أو لي صغير.",
    drive: "القيادة ممكنة. رائحة البنزين تحتاج فحص.",
    actions: ["أحكم غطاء التانكي.", "افحص ليات بخار الوقود.", "لا تتجاهل رائحة البنزين."],
    severity: "low",
  },
  P0455: {
    title: "تسريب كبير في نظام بخار الوقود",
    summary: "تسريب واضح في نظام بخار البنزين. افحص الغطاء والليات وعلبة الفحم.",
    drive: "تمشِ بحذر إذا فيه رائحة بنزين قوية.",
    actions: ["افحص غطاء التانكي.", "افحص ليات EVAP وعلبة الفحم."],
    severity: "medium",
  },
  P0507: {
    title: "دوران المحرك أعلى من المطلوب عند الوقوف",
    summary: "السلانسيه مرتفع. غالبًا تسريب هواء أو جسم خانق متسخ أو صمام هواء.",
    drive: "القيادة ممكنة مع مراقبة الدوران.",
    actions: ["افحص تسريب الهواء بعد الفلتر.", "نظّف جسم الخانق إذا الدوران عالي وثابت."],
    severity: "medium",
  },
  P0563: {
    title: "جهد النظام مرتفع",
    summary: "الشحن أعلى من الطبيعي. غالبًا منظم الدينمو.",
    drive: "الجهد العالي يضر البطارية والكمبيوتر. افحص الشحن قريب.",
    actions: ["قس جهد البطارية والمحرك شغال.", "افحص الدينمو إذا الجهد فوق 15 فولت."],
    severity: "high",
  },
  P0606: {
    title: "خلل داخلي في وحدة التحكم",
    summary: "الكمبيوتر سجل خطأ داخلي. قبل الحكم عليه افحص الشحن والأرضي والفيش، لأن ضعف الكهرباء يقلد عطل الكمبيوتر.",
    drive: "إذا السيارة تطفي أو ما تدور، أوقف الاعتماد عليها.",
    actions: ["افحص جهد البطارية والأرضي.", "افحص فيش الكمبيوتر.", "لا تغيّر الكمبيوتر قبل فحص الكهرباء."],
    severity: "high",
  },
  U0100: {
    title: "انقطاع الاتصال مع كمبيوتر المحرك",
    summary: "وحدة أو أكثر ما توصل لكمبيوتر المكينة. غالبًا ضعف بطارية أو فيش أو سلك شبكة.",
    drive: "إذا ما فيه أعراض، افحص الشحن أولًا. إذا السيارة تطفي، أوقفها.",
    actions: ["افحص جهد البطارية والأقطاب.", "افحص فيش كمبيوتر المحرك.", "لا تمسح الكود قبل تسجيله."],
    severity: "high",
  },
  C0035: {
    title: "خلل في حساس سرعة العجلة",
    summary: "حساس ABS لإحدى العجلات ما يرسل إشارة صحيحة. غالبًا الحساس أو سلكه أو الحلقة المسننة.",
    drive: "الفرامل العادية غالبًا تعمل، لكن ABS والثبات قد يفصلان.",
    actions: ["افحص سلك حساس السرعة عند العجلة.", "نظّف الحساس والحلقة.", "لا تتجاهل لمبة ABS إذا رجعت."],
    severity: "medium",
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
    test: /فيوز|ضفيرة|سلك محروق|كهرباء|ماس كهرب|شرارة كهرب/,
    title: "عطل كهربائي",
    answer: "العطل الكهربائي يتفحص بالترتيب: جهد البطارية، الأرضي، الفيوز، الفيش، ثم السلك، وآخر شيء القطعة أو الكمبيوتر. ضعف الشحن يطلع أكواد كثيرة مرة واحدة، لذلك لا تغيّر حساس قبل ما تقيس الجهد. إذا فيه ريحة احتراق أو سلك سخن، افصل البطارية ولا تشغل الدائرة.",
    causes: ["فيوز أو فيش", "سلك أو أرضي ضعيف", "شحن البطارية"],
    actions: ["قس جهد البطارية والمحرك واقف ثم شغال.", "افحص الفيوز والفيش للدائرة المذكورة.", "لا تغيّر الكمبيوتر قبل فحص الكهرباء."],
    severity: "high",
    canContinueDriving: null,
  },
  {
    test: /أنوار تضعف|الانوار تضعف|الأنوار تضعف|تطفي وهي ماشية|تطفى وهي ماشية|الشحن ضعيف/,
    title: "ضعف الشحن أثناء المشي",
    answer: "إذا الأنوار تضعف أو السيارة تطفي وهي ماشية، افحص الدينمو والسير ووصلة الشحن. البطارية وحدها غالبًا تسبب ضعف التشغيل، أما الضعف أثناء الدوران فأقرب للشحن. الجهد الطبيعي والمحرك شغال تقريبًا بين 13.5 و 14.8 فولت.",
    causes: ["دينمو لا يشحن", "سير الدينمو", "وصلة شحن أو أرضي"],
    actions: ["قس الجهد والمحرك شغال.", "افحص سير الدينمو.", "لا تكمل إذا الأنوار تضعف والطبلون يطفي."],
    severity: "high",
    canContinueDriving: false,
  },
  {
    test: /بطاري|ما تدور|ما تشتغل|دينمو|سلف|تكة|ما يدور/,
    title: "السيارة لا تدور أو الشحن ضعيف",
    answer: "إذا تسمع تكة والسلف ما يدور، ابدأ بالبطارية والأقطاب. إذا السلف يدور والمكينة ما تشتغل، انتقل للشرارة والوقود وحساس الكرنك. إذا تدور ثم تطفي أو الأنوار تضعف أثناء المشي، المشكلة أقرب للدينمو. جهد أقل من 12.2 والمحرك واقف يعني بطارية ضعيفة، وأقل من 13.4 والمحرك شغال يعني الشحن ضعيف.",
    causes: ["بطارية ضعيفة", "أقطاب أو سلف", "دينمو لا يشحن"],
    actions: ["افحص جهد البطارية والأقطاب.", "فرّق بين تكة السلف وبين دوران بدون تشغيل.", "افحص شحن الدينمو إذا الأنوار تضعف."],
    severity: "high",
    canContinueDriving: null,
  },
  {
    test: /دخان|دخان أبيض|دخان ازرق|دخان أزرق|دخان أسود/,
    title: "دخان من العادم",
    answer: "لون الدخان يحدد الاتجاه: الأبيض المستمر مع نقص ماء يشير لتسريب تبريد داخل المكينة، والأزرق يعني الزيت يحترق، والأسود يعني خليط غني أو احتراق ناقص. دخان خفيف عند التشغيل البارد قد يكون تكثف. إذا الدخان كثيف أو الحرارة ترتفع، أوقف السيارة.",
    causes: ["تسريب تبريد", "زيت يحترق", "خليط غني أو احتراق ناقص"],
    actions: ["حدد لون الدخان ومتى يظهر.", "افحص مستوى الماء والزيت.", "أوقف السيارة إذا الحرارة ترتفع مع الدخان."],
    severity: "high",
    canContinueDriving: false,
  },
  {
    test: /طقطق|يطق|طرق مكينة|صوت مكينة|بيرنق/,
    title: "صوت طرق أو طقطقة من المحرك",
    answer: "الطرق المعدني مع ضعف زيت أو لمبة زيت خطر على المكينة. طقطقة خفيفة على البارد قد تكون بخاخ أو صمام، أما الطرق الذي يزيد مع الحمل فيحتاج فحص ضغط الزيت والبيرنق. لا تكمل إذا الصوت قوي ولمبة الزيت شغالة.",
    causes: ["ضغط زيت ضعيف", "بيرنق أو صمام", "احتراق غير منتظم"],
    actions: ["أوقف السيارة إذا لمبة الزيت شغالة.", "افحص مستوى الزيت.", "لا تكمل مشوار والصوت يزيد مع الدعس."],
    severity: "high",
    canContinueDriving: false,
  },
  {
    test: /ضعف عزم|ما تسحب|سحب ضعيف|نتعة|تأخير دعسة/,
    title: "ضعف السحب",
    answer: "ضعف السحب يكون من وقود أو هواء أو حساس أو قير. ابدأ بفلتر الهواء وضغط الوقود وأكواد القطعة. إذا فيه تقطيع، افحص البواجي والكويل أولًا. إذا النقل يتأخر، افحص زيت القير وأكواده.",
    causes: ["وقود أو هواء", "تقطيع احتراق", "قير أو حساس"],
    actions: ["اقرأ أكواد القطعة.", "افحص فلتر الهواء والتقطيع.", "افحص القير إذا النقل يتأخر."],
    severity: "medium",
    canContinueDriving: true,
  },
  {
    test: /ريحة بنزين|رائحة بنزين|ريحة احتراق|رائحة احتراق/,
    title: "رائحة بنزين أو احتراق",
    answer: "ريحة البنزين تعني تسريب وقود أو بخار وقود. لا تشغل السيارة داخل مكان مغلق، وافحص غطاء التانكي والليات. ريحة الاحتراق مع دخان أو حرارة تعني أوقف السيارة وافحص الزيت والكهرباء. لا تكمل إذا الريحة قوية.",
    causes: ["تسريب وقود", "غطاء أو لي بخار", "احتراق زيت أو سلك"],
    actions: ["أوقف السيارة إذا الريحة قوية.", "افحص غطاء التانكي وليات البنزين.", "لا تشغلها في مكان مغلق."],
    severity: "critical",
    canContinueDriving: false,
  },
  {
    test: /مكيف|تكييف|كمبروسر/,
    title: "المكيف لا يبرد",
    answer: "إذا المكيف ما يبرد، فرّق بين كهرباء وميكانيكا: هل الكمبروسر يعشق وتسمع تكته؟ إذا ما يعشق، افحص الفيوز والكتاوت وضغط الفريون وحساس الضغط. إذا يعشق والهواء حار، السبب أقرب لنقص فريون أو مروحة رديتر أو ثلاجة مسدودة.",
    causes: ["الكمبروسر لا يعشق", "نقص فريون", "مروحة أو فيوز"],
    actions: ["تأكد هل الكمبروسر يعشق.", "افحص فيوز وكتاوت المكيف.", "افحص مروحة الرديتر إذا التبريد يضعف والسيارة واقفة."],
    severity: "low",
    canContinueDriving: true,
  },
  {
    test: /لمبة المكينة|لمبة مكينة|تشك انج|check engine/i,
    title: "لمبة المكينة",
    answer: "لمبة المكينة تعني الكمبيوتر سجل خلل. إذا ثابتة، اقرأ الكود من القطعة ولا تمسحه قبل ما تعرف السبب. إذا تومض، أوقف السيارة لأن التقطيع يضر المحول الحفاز. الكود يحدد هل العطل احتراق أو حساس أو كهرباء أو عادم.",
    causes: ["كود محفوظ في الكمبيوتر", "حساس أو احتراق", "دائرة كهربائية"],
    actions: ["اقرأ الكود من القطعة.", "أوقف السيارة إذا اللمبة تومض.", "لا تمسح الكود قبل تسجيله."],
    severity: "medium",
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

function practicalFromOfficial(official) {
  const text = String(official || "");
  if (!text) return "";
  const cylinder = text.match(/Cylinder\s*#?\s*(\d+)/i);
  if (/Misfire/i.test(text)) {
    return cylinder
      ? `تقطيع في الأسطوانة ${cylinder[1]}. افحص بوجي وكويل وبخاخ هذه الأسطوانة قبل القطع العامة.`
      : "احتراق غير منتظم. افحص البواجي والكويل والبخاخ وتسريب الهواء.";
  }
  if (/Oxygen Sensor/i.test(text) && /Heater/i.test(text)) {
    return "دائرة سخان حساس الأكسجين. هذا عطل كهربائي: فيوز، فيش، أو مقاومة السخان.";
  }
  if (/Oxygen Sensor/i.test(text)) {
    return "حساس الأكسجين. افحص الفيش والتسريب قبل الحساس، ولا تغيّر المحول الحفاز من هذا الكود وحده.";
  }
  if (/Camshaft|Crankshaft/i.test(text)) {
    return "حساس توقيت المحرك. ابدأ بالفيش والسلك والإشارة، ثم الحساس، ثم التوقيت الميكانيكي.";
  }
  if (/Lost Communication|Communication/i.test(text)) {
    return "انقطاع اتصال بين وحدات السيارة. افحص البطارية والأرضي والفيش قبل الوحدة نفسها.";
  }
  if (/Voltage|Charging/i.test(text)) {
    return "جهد الكهرباء خارج النطاق. قس البطارية والشحن قبل تغيير الحساسات.";
  }
  if (/Circuit|Sensor/i.test(text)) {
    return "العطل في دائرة كهربائية أو إشارة حساس. افحص الفيش والسلك والجهد ثم القطعة.";
  }
  if (/Lean/i.test(text)) return "الخليط فقير: هواء أكثر أو وقود أقل. افحص تسريب الهواء وضغط الوقود.";
  if (/Rich/i.test(text)) return "الخليط غني: وقود أكثر من اللازم. افحص البخاخ وحساس الأكسجين وضغط الوقود.";
  if (/Catalyst/i.test(text)) return "كفاءة العادم منخفضة. افحص حساسات الأكسجين وتسريب العادم قبل المحول.";
  if (/Thermostat|Coolant|Overheat/i.test(text)) return "دائرة التبريد أو قراءة الحرارة. افحص مستوى الماء والبلف والحساس.";
  if (/Transmission|Gear/i.test(text)) return "ناقل الحركة. افحص زيت القير وأكواده قبل تغيير القطع.";
  if (/Evaporative|EVAP|Purge/i.test(text)) return "نظام بخار الوقود. افحص غطاء التانكي والليات.";
  return "";
}

function faultKind(code, official) {
  const text = `${code} ${official || ""}`;
  if (/Circuit|Sensor|Communication|Voltage|Module|Heater|Relay|Switch/i.test(text) || /^[BU]/i.test(code)) {
    return "كهربائي";
  }
  if (/Misfire|Lean|Rich|Catalyst|Coolant|Pressure|Thermostat|Transmission/i.test(text)) {
    return "ميكانيكي أو خليط، مع احتمال حساس";
  }
  return SYSTEM[String(code || "")[0]] || "السيارة";
}

function finiteReading(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function readingNote(code, telemetry) {
  if (!telemetry) return "";
  const voltage = finiteReading(telemetry.batteryV);
  const coolant = finiteReading(telemetry.coolantTemp);
  const rpm = finiteReading(telemetry.rpm) ?? 0;
  if (/^P056|^U0/i.test(code) && voltage != null) {
    const state = rpm > 400 ? "والمحرك شغال" : "والمحرك واقف";
    return ` آخر جهد محفوظ ${voltage} فولت ${state}.`;
  }
  if (/^P011|^P012|^P0217/i.test(code) && coolant != null) {
    return ` آخر حرارة تبريد محفوظة ${coolant}°.`;
  }
  return "";
}

export function explainFaultCode(code, extra = {}) {
  const normalized = String(code || "").trim().toUpperCase();
  const exact = EXACT[normalized];
  const family = familyFor(normalized);
  const official = officialLookup()[normalized] || extra.descriptionEn || null;
  const practical = practicalFromOfficial(official);
  const storedTitle = String(extra.descriptionAr || "").trim();
  const storedCauses = Array.isArray(extra.possibleCauses) ? extra.possibleCauses.filter(Boolean).slice(0, 3) : [];
  const storedAction = String(extra.actionReasonAr || "").trim();
  const base = exact || (official
    ? {
        title: practical || family?.title || official,
        summary: practical || family?.summary || `الكود ${normalized} يعني: ${official}.`,
        drive: family?.drive || "راقب الأعراض ولا تمسح الكود قبل ما تسجله.",
        actions: family?.actions || ["سجّل متى يظهر الكود.", "افحص السبب قبل مسح الكود."],
        severity: extra.severity || family?.severity || "medium",
      }
    : family) || {
    title: storedTitle || "كود من وحدة التحكم",
    summary: `الكود ${normalized} من نظام ${SYSTEM[normalized[0]] || "السيارة"}.`,
    drive: "راقب الأعراض ولا تمسح الكود قبل ما تسجله.",
    actions: ["سجّل متى يظهر الكود.", "افحص السبب قبل مسح الكود."],
    severity: extra.severity || "medium",
  };

  const readingBit = readingNote(normalized, extra.telemetry);
  const summary = storedCauses.length
    ? `${base.summary}${readingBit} الأسباب المسجلة: ${storedCauses.join("، ")}.`
    : `${base.summary}${readingBit}`;

  return {
    code: normalized,
    title: storedTitle || base.title,
    summary,
    drive: base.drive,
    actions: storedAction ? [storedAction, ...base.actions].slice(0, 4) : base.actions,
    official,
    system: SYSTEM[normalized[0]] || "السيارة",
    severity: extra.severity || base.severity,
    kind: faultKind(normalized, official),
  };
}

export function formatFaultGuideLine(fault) {
  const guide = explainFaultCode(fault.code, fault);
  return `- ${guide.code}: ${guide.title}. ${guide.summary} ${guide.drive} ${guide.actions[0] || ""}`.trim();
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
    possibleCauses: causes.slice(0, 3),
    recommendations: actions.slice(0, 3),
    requiredData: [],
    disclaimer: "إذا العرض مستمر، خل الفني يشوف السيارة.",
  };
}

function spokenCode(guide, name) {
  const next = guide.actions[0] ? ` ${guide.actions[0]}` : "";
  const drive = /أوقف|لا تكمل|لا تعتمد|وقف/.test(guide.drive) ? ` ${guide.drive}` : "";
  return `${name}: ${guide.code} يعني ${guide.title}. ${guide.summary}${next}${drive}`.replace(/\s+/g, " ").trim();
}

function relevantReading(vehicle, text) {
  const telemetry = vehicle?.telemetry;
  if (!telemetry) return "";
  const voltage = finiteReading(telemetry.batteryV);
  const coolant = finiteReading(telemetry.coolantTemp);
  const rpm = finiteReading(telemetry.rpm) ?? 0;
  if (/شحن|دينمو|بطاري|أنوار|انوار|تطفي|كهرب/.test(text) && voltage != null) {
    if (rpm > 400 && voltage < 13.4) return ` الجهد المحفوظ ${voltage} والمحرك شغال، وهذا ضعيف.`;
    if (!(rpm > 400) && voltage < 12.2) return ` الجهد المحفوظ ${voltage} والمحرك واقف، والبطارية ضعيفة.`;
    return ` الجهد المحفوظ ${voltage} فولت.`;
  }
  if (/حرار|سخون|رديتر/.test(text) && coolant != null) {
    return coolant >= 110 ? ` الحرارة المحفوظة ${coolant}، وهي عالية.` : ` الحرارة المحفوظة ${coolant}.`;
  }
  return "";
}

function asksAboutFaults(message) {
  return /عطل|أعطال|اعطال|كود|أكواد|اكواد|لمبة|القطعة|تشخيص|شخص|كهرب|DTC|مكينة/i.test(message);
}

function telemetrySummary(vehicle) {
  const telemetry = vehicle?.telemetry;
  if (!telemetry) return "ما فيه قراءة محفوظة من القطعة حتى الآن.";
  const parts = [];
  if (telemetry.rpm != null) parts.push(`الدوران ${telemetry.rpm}`);
  if (telemetry.coolantTemp != null) parts.push(`حرارة التبريد ${telemetry.coolantTemp}°`);
  if (telemetry.batteryV != null) parts.push(`الجهد ${telemetry.batteryV} فولت`);
  if (telemetry.engineLoad != null) parts.push(`الحمل ${telemetry.engineLoad}%`);
  if (telemetry.speedKmh != null) parts.push(`السرعة ${telemetry.speedKmh} كم/س`);
  if (!parts.length) return "القراءة المحفوظة من القطعة ناقصة.";
  const voltage = finiteReading(telemetry.batteryV);
  const rpm = finiteReading(telemetry.rpm) ?? 0;
  let note = "";
  if (voltage != null && rpm > 400 && voltage < 13.4) note = " الجهد أثناء الدوران منخفض، افحص الشحن.";
  else if (voltage != null && !(rpm > 400) && voltage < 12.2) note = " الجهد والمحرك واقف منخفض، افحص البطارية.";
  else if (voltage != null && voltage > 15) note = " الجهد مرتفع، افحص منظم الدينمو.";
  const coolant = finiteReading(telemetry.coolantTemp);
  if (coolant != null && coolant >= 110) note += " حرارة التبريد عالية.";
  return `آخر قراءة من القطعة: ${parts.join("، ")}.${note}`;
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
    const guides = codes.slice(0, 4).map((code) => explainFaultCode(code, { telemetry: primary?.telemetry }));
    const answer = guides.map((guide) => spokenCode(guide, name)).join(" ");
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
    const reading = primary ? relevantReading(primary, text) : "";
    return result(`${symptom.answer}${reading}`, symptom.severity, symptom.canContinueDriving, symptom.causes, symptom.actions);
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
      return `${vehicleName(vehicle)} ما فيها أكواد نشطة. إذا اللمبة شغالة أو فيه صوت أو حرارة أو تقطيع، قل لي وش يصير.`;
    }
    return faults
      .slice(0, 3)
      .map((fault) => spokenCode(explainFaultCode(fault.code, { ...fault, telemetry: vehicle.telemetry }), vehicleName(vehicle)))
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
