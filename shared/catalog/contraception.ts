import type { EducationContent } from "../types";
import { REF } from "./references";

/**
 * What to do when late, by method. Thresholds of the French leaflets (patch
 * 24 h, ring 3 h), stricter than the American ones (48 h); injection: 15 weeks
 * after the last one (CDC 2024; the WHO allows 17). To be reviewed.
 */
export const CONTRACEPTION_SHEET_SLUG = "contraception-in-practice";

/** Order of the sections, the same in every language: the screen picks those of her method. */
export const CONTRACEPTION_SECTIONS = [
  "patch",
  "ring",
  "injection",
  "implant",
  "iud",
  "condom",
  "emergency",
  "oestrogen",
] as const;
export type ContraceptionSection = (typeof CONTRACEPTION_SECTIONS)[number];

export const CONTRACEPTION_TEXTS: Record<
  "fr" | "en" | "ar" | "aeb",
  Pick<EducationContent, "title" | "summary" | "sections"> & { warningSigns: string[] }
> = {
  fr: {
    title: "Ma contraception : oubli, retard, signes d'alerte",
    summary: "La conduite à tenir dépend de la méthode. La notice de votre produit et l'avis de votre médecin priment.",
    sections: [
      {
        heading: "Patch décollé ou changé en retard",
        body: "Décollé depuis moins de 24 heures : recollez-le s'il colle encore, sinon mettez-en un nouveau. Vous restez protégée et le jour de changement ne bouge pas. Décollé depuis 24 heures ou plus, ou vous ne savez pas depuis quand : mettez un nouveau patch, qui commence un nouveau cycle, et utilisez un préservatif pendant 7 jours. Deuxième ou troisième patch changé avec moins de 48 heures de retard : vous restez protégée. Avec 48 heures ou plus, ou si le premier patch du cycle est posé en retard : nouveau cycle et préservatif pendant 7 jours.",
      },
      {
        heading: "Anneau sorti ou posé en retard",
        body: "Sorti depuis moins de 3 heures : rincez-le à l'eau froide ou tiède et remettez-le. Vous restez protégée. Sorti depuis plus de 3 heures, ou en cas de doute : remettez-le dès que possible et utilisez un préservatif pendant 7 jours. Si cela arrive la troisième semaine, mettez plutôt un nouvel anneau tout de suite. Posé en retard après la semaine de pause : posez-le et utilisez un préservatif pendant 7 jours.",
      },
      {
        heading: "Injection en retard",
        body: "Elle se fait tous les 3 mois. Jusqu'à 15 semaines après la dernière, vous restez protégée : faites-la sans attendre. Au-delà, utilisez un préservatif et consultez : un test de grossesse peut être nécessaire avant l'injection, puis le préservatif reste utile 7 jours.",
      },
      {
        heading: "Implant",
        body: "Il se garde 3 ans et se sent sous la peau du bras. Si vous ne le sentez plus, utilisez un préservatif et consultez. Consultez aussi si le bras est rouge, chaud ou douloureux. Des saignements irréguliers sont fréquents ; parlez-en s'ils sont abondants ou vous gênent.",
      },
      {
        heading: "Stérilet (DIU)",
        body: "Sa durée dépend du modèle : la date de retrait est sur votre carte. Si vous ne sentez plus les fils, ou si vous sentez le stérilet lui-même, utilisez un préservatif et consultez. Consultez vite en cas de forte douleur du bas-ventre, de fièvre ou de pertes inhabituelles. Un test de grossesse positif avec un stérilet demande un avis médical le jour même.",
      },
      {
        heading: "Préservatif",
        body: "Un nouveau à chaque rapport, du début à la fin. Avec un préservatif en latex, prenez un lubrifiant à l'eau ou au silicone, jamais d'huile ni de crème grasse. S'il se rompt ou glisse, demandez une contraception d'urgence et parlez d'un dépistage. C'est la seule méthode qui protège aussi des infections sexuellement transmissibles.",
      },
      {
        heading: "Contraception d'urgence",
        body: "Le plus tôt est le mieux. La pilule au lévonorgestrel se prend dans les 3 jours. L'ulipristal, s'il est disponible, et le stérilet au cuivre sont possibles jusqu'à 5 jours ; le stérilet est le plus efficace. En cas de vomissement dans les 3 heures, il faut reprendre un comprimé. Après l'ulipristal, attendez 5 jours avant de reprendre une contraception hormonale. Utilisez un préservatif jusqu'aux règles suivantes. Sans règles au bout de 3 semaines, faites un test de grossesse.",
      },
      {
        heading: "Pilule, patch ou anneau : ce qu'il faut dire à votre médecin",
        body: "Tabac après 35 ans, migraines avec troubles de la vue, tension élevée, phlébite ou embolie (vous ou votre famille proche), AVC, maladie du cœur ou du foie, cancer du sein, accouchement récent, allaitement. Dites aussi vos médicaments : certains traitements de l'épilepsie ou de la tuberculose, et le millepertuis, rendent la contraception hormonale moins efficace.",
      },
    ],
    warningSigns: [
      "Jambe gonflée, rouge ou douloureuse, d'un seul côté",
      "Douleur dans la poitrine ou essoufflement brutal",
      "Mal de tête brutal et inhabituel, trouble de la vue ou de la parole, faiblesse d'un côté",
      "Forte douleur du bas-ventre avec malaise, surtout si les règles sont en retard ou le test positif",
    ],
  },
  en: {
    title: "My contraception: missed, late, warning signs",
    summary: "What to do depends on the method. Your product's leaflet and your doctor's advice prevail.",
    sections: [
      {
        heading: "Patch detached or changed late",
        body: "Off for less than 24 hours: stick it back if it still holds, otherwise put on a new one. You are still protected and the change day stays the same. Off for 24 hours or more, or you do not know since when: put on a new patch, which starts a new cycle, and use a condom for 7 days. Second or third patch changed less than 48 hours late: you are still protected. With 48 hours or more, or if the first patch of the cycle is late: new cycle and condom for 7 days.",
      },
      {
        heading: "Ring out or inserted late",
        body: "Out for less than 3 hours: rinse it with cold or lukewarm water and put it back. You are still protected. Out for more than 3 hours, or if in doubt: put it back as soon as possible and use a condom for 7 days. If this happens in the third week, insert a new ring straight away instead. Inserted late after the ring-free week: insert it and use a condom for 7 days.",
      },
      {
        heading: "Late injection",
        body: "It is given every 3 months. Up to 15 weeks after the last one you are still protected: have it without waiting. Beyond that, use a condom and see a professional: a pregnancy test may be needed before the injection, and a condom remains useful for 7 days after it.",
      },
      {
        heading: "Implant",
        body: "It lasts 3 years and can be felt under the skin of the arm. If you can no longer feel it, use a condom and see a professional. Do so too if the arm is red, hot or painful. Irregular bleeding is common; mention it if it is heavy or bothers you.",
      },
      {
        heading: "Intrauterine device (IUD)",
        body: "How long it lasts depends on the model: the removal date is on your card. If you can no longer feel the threads, or can feel the device itself, use a condom and see a professional. See one quickly for strong pain in the lower belly, fever or unusual discharge. A positive pregnancy test with an IUD needs medical advice the same day.",
      },
      {
        heading: "Condom",
        body: "A new one each time, from start to finish. With a latex condom use a water or silicone lubricant, never oil or a greasy cream. If it breaks or slips, ask for emergency contraception and about screening. It is the only method that also protects against sexually transmitted infections.",
      },
      {
        heading: "Emergency contraception",
        body: "The sooner the better. The levonorgestrel pill is taken within 3 days. Ulipristal, where available, and the copper IUD are possible up to 5 days; the IUD is the most effective. If you vomit within 3 hours, another tablet is needed. After ulipristal, wait 5 days before restarting hormonal contraception. Use a condom until the next period. With no period after 3 weeks, take a pregnancy test.",
      },
      {
        heading: "Pill, patch or ring: what to tell your doctor",
        body: "Smoking after 35, migraines with visual disturbances, high blood pressure, a blood clot (you or close family), stroke, heart or liver disease, breast cancer, a recent birth, breastfeeding. Mention your medicines too: some treatments for epilepsy or tuberculosis, and St John's wort, make hormonal contraception less effective.",
      },
    ],
    warningSigns: [
      "One leg swollen, red or painful",
      "Chest pain or sudden shortness of breath",
      "Sudden unusual headache, trouble seeing or speaking, weakness on one side",
      "Strong pain in the lower belly with faintness, above all if the period is late or the test positive",
    ],
  },
  ar: {
    title: "وسيلة منع الحمل: النسيان والتأخير وعلامات الخطر",
    summary: "يتوقف التصرف على الوسيلة. نشرة المنتج ورأي طبيبكِ هما المرجع.",
    sections: [
      {
        heading: "انفصال اللصقة أو التأخر في تغييرها",
        body: "منفصلة منذ أقل من 24 ساعة: أعيديها إن كانت ما تزال تلتصق، وإلا فضعي لصقة جديدة. تبقين محمية ولا يتغير يوم التبديل. منذ 24 ساعة أو أكثر، أو لا تعرفين منذ متى: ضعي لصقة جديدة تبدأ دورة جديدة واستعملوا الواقي 7 أيام. تأخر تبديل اللصقة الثانية أو الثالثة أقل من 48 ساعة: تبقين محمية. مع 48 ساعة أو أكثر، أو إذا وُضعت اللصقة الأولى متأخرة: دورة جديدة وواقٍ 7 أيام.",
      },
      {
        heading: "خروج الحلقة أو وضعها متأخرة",
        body: "خرجت منذ أقل من 3 ساعات: اغسليها بماء بارد أو فاتر وأعيديها. تبقين محمية. منذ أكثر من 3 ساعات أو عند الشك: أعيديها في أقرب وقت واستعملوا الواقي 7 أيام. إذا حدث ذلك في الأسبوع الثالث فضعي حلقة جديدة فورًا. وُضعت متأخرة بعد أسبوع التوقف: ضعيها واستعملوا الواقي 7 أيام.",
      },
      {
        heading: "تأخر الحقنة",
        body: "تؤخذ كل 3 أشهر. حتى 15 أسبوعًا بعد الأخيرة تبقين محمية: خذيها دون انتظار. بعد ذلك استعملوا الواقي واستشيري: قد يلزم اختبار حمل قبل الحقنة، ثم يبقى الواقي مفيدًا 7 أيام.",
      },
      {
        heading: "الغرسة",
        body: "تدوم 3 سنوات ويمكن لمسها تحت جلد الذراع. إذا لم تعودي تشعرين بها فاستعملوا الواقي واستشيري. استشيري أيضًا إذا كانت الذراع حمراء أو ساخنة أو مؤلمة. النزف غير المنتظم شائع؛ تحدثي عنه إن كان غزيرًا أو مزعجًا.",
      },
      {
        heading: "اللولب",
        body: "تتوقف مدته على النوع: تاريخ النزع مكتوب على بطاقتكِ. إذا لم تعودي تشعرين بالخيوط أو شعرتِ باللولب نفسه فاستعملوا الواقي واستشيري. استشيري بسرعة عند ألم شديد أسفل البطن أو حمى أو إفرازات غير معتادة. اختبار حمل إيجابي مع لولب يستدعي رأيًا طبيًا في اليوم نفسه.",
      },
      {
        heading: "الواقي",
        body: "واقٍ جديد في كل علاقة من البداية إلى النهاية. مع اللاتكس استعملوا مزلقًا مائيًا أو من السيليكون، لا الزيت ولا الكريمات الدهنية. إذا تمزق أو انزلق فاطلبي منع الحمل الطارئ واسألي عن الفحص. هو الوسيلة الوحيدة التي تحمي أيضًا من العدوى المنقولة جنسيًا.",
      },
      {
        heading: "منع الحمل الطارئ",
        body: "كلما كان أبكر كان أفضل. حبة الليفونورجيستريل تؤخذ خلال 3 أيام. الأوليبريستال، إن توفر، واللولب النحاسي ممكنان حتى 5 أيام، واللولب هو الأنجع. عند التقيؤ خلال 3 ساعات يجب أخذ حبة أخرى. بعد الأوليبريستال انتظري 5 أيام قبل استئناف وسيلة هرمونية. استعملوا الواقي حتى الدورة التالية. إن لم تأتِ الدورة بعد 3 أسابيع فأجري اختبار حمل.",
      },
      {
        heading: "الحبوب أو اللصقة أو الحلقة: ما يجب إخبار الطبيب به",
        body: "التدخين بعد 35 سنة، الشقيقة مع اضطراب في الرؤية، ارتفاع الضغط، جلطة لديكِ أو لدى أقاربكِ، سكتة دماغية، مرض في القلب أو الكبد، سرطان الثدي، ولادة حديثة، الرضاعة. اذكري أدويتكِ أيضًا: بعض علاجات الصرع أو السل ونبتة سانت جون تُضعف منع الحمل الهرموني.",
      },
    ],
    warningSigns: [
      "ساق منتفخة أو حمراء أو مؤلمة من جهة واحدة",
      "ألم في الصدر أو ضيق تنفس مفاجئ",
      "صداع مفاجئ غير معتاد، اضطراب في الرؤية أو الكلام، ضعف في جهة واحدة",
      "ألم شديد أسفل البطن مع إغماء، خاصة إذا تأخرت الدورة أو كان الاختبار إيجابيًا",
    ],
  },
  aeb: {
    title: "منع الحمل متاعي: النسيان، التأخير وعلامات الخطر",
    summary: "التصرّف يتبدّل حسب الوسيلة. الورقة متاع الدواء ورأي الطبيب متاعك هوما المرجع.",
    sections: [
      {
        heading: "الباتش تنحّى ولّا تبدّل متأخّر",
        body: "تنحّى من أقل من 24 ساعة: عاود لصّقو كان مازال يلصق، وكان لا حطّ واحد جديد. مازلت محمية ونهار التبديل ما يتبدّلش. تنحّى من 24 ساعة ولّا أكثر، ولّا ما تعرفش من وقتاش: حطّ باتش جديد، يبدا بيه سيكل جديد، واستعملوا الواقي 7 أيام. الباتش الثاني ولّا الثالث تبدّل بأقل من 48 ساعة تأخير: مازلت محمية. بـ 48 ساعة ولّا أكثر، ولّا الباتش الأوّل تحطّ متأخّر: سيكل جديد والواقي 7 أيام.",
      },
      {
        heading: "الحلقة خرجت ولّا تحطّت متأخّرة",
        body: "خرجت من أقل من 3 سوايع: اغسلها بماء بارد ولّا دافي ورجّعها. مازلت محمية. خرجت من أكثر من 3 سوايع، ولّا ما كش متأكّدة: رجّعها في أقرب وقت واستعملوا الواقي 7 أيام. كان صارت في الجمعة الثالثة، حطّ حلقة جديدة طول. تحطّت متأخّرة بعد جمعة الراحة: حطّها واستعملوا الواقي 7 أيام.",
      },
      {
        heading: "الزريقة متأخّرة",
        body: "تتعمل كل 3 شهور. حتى لـ 15 جمعة بعد آخر وحدة مازلت محمية: اعملها من غير ما تستنّى. بعد هكّا، استعملوا الواقي وشوف الطبيب: ينجّم يلزم تحليل حمل قبل الزريقة، وبعدها الواقي 7 أيام.",
      },
      {
        heading: "الإمبلان",
        body: "يقعد 3 سنين وتنجّم تحسّ بيه تحت الجلدة متاع الذراع. كان ما عادش تحسّ بيه، استعملوا الواقي وشوف الطبيب. شوف الطبيب زادة كان الذراع أحمر، سخون ولّا يوجع. الدم اللي يجي ويمشي عادي برشا، احكي عليه كان قوي ولّا مقلّقك.",
      },
      {
        heading: "الستيريلي (اللولب)",
        body: "قدّاش يقعد يتبدّل حسب النوع: تاريخ التنحية مكتوب في الكارطة متاعك. كان ما عادش تحسّ بالخيوط، ولّا تحسّ بالستيريلي بيدو، استعملوا الواقي وشوف الطبيب. شوف الطبيب فيسع كان فمّا وجيعة قويّة في أسفل الكرش، سخانة ولّا إفرازات موش عادية. تحليل حمل إيجابي ومعاك ستيريلي يلزمو رأي طبيب في نفس النهار.",
      },
      {
        heading: "الواقي",
        body: "واحد جديد كل مرّة، من الأوّل للآخر. مع اللاتكس، استعملوا مزلّق بالماء ولّا بالسيليكون، عمركم لا الزيت ولا الكريمة الدسمة. كان تقطّع ولّا زلق، اطلب حربوشة الطوارئ واسأل على التحاليل. هو الوسيلة الوحيدة اللي تحمي زادة من الأمراض المنقولة جنسيًا.",
      },
      {
        heading: "منع الحمل متاع الطوارئ",
        body: "كل ما بكّرت كل ما خير. حربوشة الليفونورجيستريل تتاخذ في 3 أيام. الأوليبريستال، كان موجود، والستيريلي بالنحاس ممكنين حتى لـ 5 أيام، والستيريلي هو اللي يخدم أكثر. كان ترجّع في 3 سوايع، يلزم حربوشة أخرى. بعد الأوليبريستال استنّى 5 أيام قبل ما ترجع لوسيلة فيها هرمونات. استعملوا الواقي حتى للعادة الجاية. كان ما جاتش العادة بعد 3 جمعات، اعمل تحليل حمل.",
      },
      {
        heading: "حربوشة، باتش ولّا حلقة: شنوّة تقول للطبيب",
        body: "الدخان بعد 35 سنة، شقيقة مع تشويش في النظر، ضغط طالع، جلطة عندك ولّا في العايلة القريبة، سكتة دماغية، مرض في القلب ولّا الكبدة، سرطان الثدي، ولادة قريبة، الرضاعة. قول زادة الدواء اللي تاخذو: فمّا أدوية متاع الصرع ولّا السلّ، وعشبة الميلبرتوي، ينقّصو من مفعول منع الحمل بالهرمونات.",
      },
    ],
    warningSigns: [
      "ساق منفوخة، حمرا ولّا توجع من جيهة وحدة",
      "وجيعة في الصدر ولّا ضيقة نفس جات فجأة",
      "وجيعة راس فجأة وموش عادية، مشكل في النظر ولّا الكلام، ضعف في جيهة وحدة",
      "وجيعة قويّة في أسفل الكرش مع دوخة، خاصّة كان العادة متأخّرة ولّا التحليل إيجابي",
    ],
  },
};

export function contraceptionSheetContent(base: Pick<EducationContent, "author" | "reviewDueAt">): EducationContent {
  return {
    slug: CONTRACEPTION_SHEET_SLUG,
    version: 1,
    category: "reproductive_health",
    targetPopulation: "Femmes qui utilisent une contraception",
    ...CONTRACEPTION_TEXTS.fr,
    references: [REF.hasContraception, REF.cdcContraception, REF.hasPatchRing],
    jurisdictions: ["TN", "INT"],
    author: base.author,
    reviewDueAt: base.reviewDueAt,
    status: "in_review",
  };
}
