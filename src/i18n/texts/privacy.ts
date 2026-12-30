import type { PolicySection } from "@/src/data/privacy-policy";
import type { Language } from "../core";
import { defineTexts } from "../core";

/** Privacy screen. */
export const tPrivacy = defineTexts({
  fr: {
    back: "Retour",
    declineText:
      "Sans votre accord, l’application ne peut pas enregistrer vos données de santé. Vous pouvez vous déconnecter, ou supprimer définitivement le compte et toutes les données de ce téléphone. Pour supprimer aussi votre jardin en ligne, écrivez-nous à l’adresse indiquée dans cette politique.",
    declineWeb: "OK : supprimer mon compte et mes données. Annuler : me déconnecter.",
    declineTitle: "Refuser la politique de confidentialité",
    cancel: "Annuler",
    signOut: "Me déconnecter",
    deleteData: "Supprimer mes données",
    eyebrow: "CONFIDENTIALITÉ",
    titleStart: "Vos données de santé\nvous ",
    titleAccent: "appartiennent.",
    version: "Version du {date}",
    mustAccept:
      "Pour continuer, lisez et acceptez cette politique. Elle explique comment vos données de santé sont traitées.",
    translationNote: "",
    saving: "Enregistrement…",
    accept: "J’accepte",
    decline: "Je refuse",
    acceptedOn: "Acceptée le {date}.",
  },
  ar: {
    back: "رجوع",
    declineText:
      "دون موافقتكِ، لا يمكن للتطبيق تسجيل بياناتكِ الصحية. يمكنكِ تسجيل الخروج، أو حذف حساب هذا الهاتف وكل بياناته نهائيًا. لحذف حديقتكِ على الإنترنت أيضًا، راسلينا على العنوان المذكور في هذه السياسة.",
    declineWeb: "موافق: حذف حسابي وبياناتي. إلغاء: تسجيل الخروج.",
    declineTitle: "رفض سياسة الخصوصية",
    cancel: "إلغاء",
    signOut: "تسجيل الخروج",
    deleteData: "حذف بياناتي",
    eyebrow: "الخصوصية",
    titleStart: "بياناتكِ الصحية\n",
    titleAccent: "ملككِ.",
    version: "نسخة {date}",
    mustAccept: "للمتابعة، اقرئي هذه السياسة ووافقي عليها. تشرح كيفية معالجة بياناتكِ الصحية.",
    translationNote: "ترجمة للإعلام. في حال وجود اختلاف، تكون النسخة الفرنسية هي المعتمدة.",
    saving: "جارٍ الحفظ…",
    accept: "أوافق",
    decline: "أرفض",
    acceptedOn: "تمت الموافقة بتاريخ {date}.",
  },
  en: {
    back: "Back",
    declineText:
      "Without your consent, the app cannot store your health data. You can sign out, or permanently delete the account and all the data on this phone. To delete your online garden too, write to us at the address given in this policy.",
    declineWeb: "OK: delete my account and data. Cancel: sign me out.",
    declineTitle: "Decline the privacy policy",
    cancel: "Cancel",
    signOut: "Sign me out",
    deleteData: "Delete my data",
    eyebrow: "PRIVACY",
    titleStart: "Your health data\nbelongs to ",
    titleAccent: "you.",
    version: "Version of {date}",
    mustAccept: "To continue, read and accept this policy. It explains how your health data is processed.",
    translationNote: "Translation for information. In case of discrepancy, the French version prevails.",
    saving: "Saving…",
    accept: "I accept",
    decline: "I decline",
    acceptedOn: "Accepted on {date}.",
  },
  aeb: {
    back: "رجوع",
    declineText:
      "من غير موافقتك، التطبيقة ما تنجّمش تسجّل المعلومات الصحّية متاعك. تنجّم تخرج، ولّا تفسخ نهائيًا الكونت وكل المعلومات اللي في التليفون هذا. باش تفسخ الجنينة على الإنترنت زادة، اكتبلنا على العنوان اللي في السياسة هذي.",
    declineWeb: "باهي: افسخ الكونت والمعلومات متاعي. بطّل: خرّجني.",
    declineTitle: "ارفض سياسة الخصوصية",
    cancel: "بطّل",
    signOut: "خرّجني",
    deleteData: "افسخ المعلومات متاعي",
    eyebrow: "الخصوصية",
    titleStart: "المعلومات الصحّية متاعك\n",
    titleAccent: "ملكك.",
    version: "نسخة {date}",
    mustAccept: "باش تكمّل، اقرا السياسة هذي ووافق عليها. تفسّر كيفاش المعلومات الصحّية متاعك تتعالج.",
    translationNote: "ترجمة للإعلام. كان فمّا اختلاف، النسخة الفرنسية هي اللي تتحسب.",
    saving: "قاعد يتسجّل…",
    accept: "موافق",
    decline: "نرفض",
    acceptedOn: "تقبلت نهار {date}.",
  },
});

/**
 * Privacy policy in the other languages. Translation for information only:
 * the French text in src/data/privacy-policy.ts is the reference, and the
 * whole policy is a draft to be reviewed by a lawyer.
 */
export const POLICY_TEXTS: Record<Exclude<Language, "fr">, PolicySection[]> = {
  ar: [
    {
      title: "من المسؤول عن بياناتكِ؟",
      paragraphs: [
        "يُصدر تطبيق Hawae Bloom من قِبل [الاسم التجاري، الشكل القانوني، العنوان، رقم التسجيل]. للتواصل بشأن بياناتكِ: [بريد إلكتروني مخصّص].",
      ],
    },
    {
      title: "ما هي البيانات؟",
      paragraphs: [
        "اسمكِ وبريدكِ الإلكتروني وكلمة مرور (مسجّلة مشفّرة، وليس أبدًا بشكل واضح).",
        "بيانات صحية تدخلينها: تواريخ الحيض، منع الحمل، الحمل، مسار الإنجاب المساعد، الأعراض، القياسات (الوزن، الضغط، السكر، التحاليل الهرمونية)، سجلّات الحمل وما بعد الولادة والإياس، تذكيرات الأدوية والفحوص، المواعيد، ملفكِ (فصيلة الدم، الحساسية، السوابق، العلاجات)، الملاحظات والوثائق المرفقة.",
        "لحديقة بلوم: حديقتكِ ومهامكِ ومكافآتكِ، وفقط إذا فعّلتِ ذلك، مراحل الحياة التي تختارينها (مثلًا «الحمل») لتكييف المهام.",
        "إذا كانت الهدايا متاحة في التطبيق: نقاطكِ والهدايا التي اخترتِها، محفوظة على خادم الحديقة. لا يرى الشريك إلا الرمز الذي تعرضينه: لا نعطيه اسمكِ ولا عنوانكِ ولا أي معلومة صحية. لا تتوقف نقاطكِ أبدًا على إجاباتكِ الصحية. نحصي عدد مرات فتح العرض دون معرفة من فتحه.",
        "إذا استعملتِ دفتر الرضيع أو أدوات الحمل: تاريخ ولادة طفلكِ ورضعاته وحفاضاته ولقاحاته، والحركات التي تشعرين بها والانقباضات. تبقى على هذا الهاتف فقط، مثل بياناتكِ الصحية الأخرى.",
        "إذا استعملتِ أدوات الصحة الحميمة: المواضيع التي تشغلكِ، وأسئلتكِ وملاحظاتكِ للاستشارة، ومقالاتكِ المفضّلة، وملاحظاتكِ في «طريق الياسمين». تبقى هذه البيانات على هذا الهاتف فقط. ولا تُسجَّل أبدًا الحالات العاجلة التي تختارينها.",
        "إذا ربطتِ ساعة أو خاتمًا ذكيًا: نومكِ وحرارة الليل ونبض القلب عند الراحة وخطواتكِ وتواريخ دورتكِ، تُقرأ من «صحة» من Apple أو من Health Connect بإذنكِ، معلومة بمعلومة. يعرضها التطبيق دون الاحتفاظ بنسخة ودون إرسالها إلى أي خادم، ولا يكتب شيئًا في «صحة» أو Health Connect. إذا أنشأتِ ملخص PDF لطبيبكِ، فأنتِ من تختارين المرسل إليه وتطبيق الإرسال. لا يُضاف تاريخ دورة إلى تقويمكِ إلا بموافقتكِ. يمكنكِ التوقف في أي وقت من التطبيق أو من إعدادات الهاتف.",
      ],
    },
    {
      title: "لماذا؟",
      paragraphs: [
        "فقط لتمكينكِ من متابعة صحتكِ: الرزنامة، المعالم، علامات الخطر، التذكيرات وتصدير متابعتكِ. لا تُباع بياناتكِ أبدًا ولا تُستعمل لأغراض إشهارية.",
        "إذا فعّلتِ النشرة الإخبارية من الإعدادات، يُستعمل بريدكِ الإلكتروني ولغة التطبيق أيضًا لإرسالها إليكِ، عبر مزوّد خدمة بريد إلكتروني. لا تُستعمل أي بيانات صحية. يمكنكِ التوقّف في أي وقت، من الإعدادات أو من الرابط الموجود في كل رسالة.",
        "البيانات الصحية بيانات حسّاسة: لا تُعالج إلا بموافقتكِ الصريحة، التي يمكنكِ سحبها في أي وقت بحذف حسابكِ.",
        "إذا نسيتِ كلمة المرور، يُستعمل بريدكِ الإلكتروني لإرسال رمز إليكِ، عبر مزوّد خدمة بريد إلكتروني.",
      ],
    },
    {
      title: "أين تُحفظ؟",
      paragraphs: [
        "تبقى بياناتكِ الصحية (الدورة، الحمل، الأعراض، القياسات، السجلّات، التذكيرات، الوثائق) على هذا الهاتف فقط، في قاعدة بيانات مشفّرة يحمي النظام مفتاحها (سلسلة مفاتيح iOS أو Keystore أندرويد). لا تُرسل إلى أي خادم، لا إلى HawaeMD ولا إلى فريق رعايتكِ.",
        "تُحفظ حديقة بلوم على خادم HawaeMD كي لا تضيع: حسابكِ (الاسم، البريد الإلكتروني، كلمة المرور المشفّرة)، حديقتكِ، مهامكِ ومكافآتكِ، ومراحل الحياة التي اخترتِ مشاركتها. لا يُرسل إليه أي تاريخ أو عرض أو قياس. إحصاءات الاستعمال مجمّعة ومجهولة الهوية، دون أي خدمة تحليل خارجية.",
        "لا تعرض إشعارات التذكير أي تفصيل صحي على شاشة القفل، إلا إذا فعّلتِ ذلك في الإعدادات.",
        "قد تحتوي النسخ الاحتياطية لهاتفكِ (iCloud، Google) على هذه البيانات بشكل مشفّر. لا تعتمدي عليها: إن فقدتِ هذا الهاتف أو غيّرتِه فقد تضيع بياناتكِ الصحية نهائيًا.",
      ],
    },
    {
      title: "المشاركة مع فريق رعايتكِ",
      paragraphs: [
        "المشاركة مع فريق رعاية غير متاحة بعد. عند توفّرها، لن تتم إلا بموافقتكِ، بيانًا ببيان، وستُحدَّث هذه السياسة قبل أي إرسال.",
        "يمكنكِ أن ترسلي بنفسكِ رسالة إلى شريككِ: أنتِ تختارين محتواها وتطبيق الإرسال والشخص. بعد إرسالها، لا يعود لـ Hawae Bloom تحكّم فيها.",
      ],
    },
    {
      title: "إلى متى؟",
      paragraphs: [
        "ما دمتِ تستعملين التطبيق. يمكنكِ حذف كل شيء في أي وقت من الملف الشخصي › حذف حسابي وبياناتي: الحذف فوري ونهائي، على هذا الهاتف وعلى خادم حديقة بلوم.",
      ],
    },
    {
      title: "حقوقكِ",
      paragraphs: [
        "يمكنكِ الاطلاع على بياناتكِ وتصحيحها وتصديرها (الإعدادات › تصدير متابعتي بصيغة PDF) وحذفها مباشرة في التطبيق، وسحب موافقتكِ بحذف حسابكِ.",
        "لأي سؤال: [بريد إلكتروني مخصّص]. يمكنكِ أيضًا اللجوء إلى الهيئة الوطنية لحماية المعطيات الشخصية (تونس) أو، إذا كنتِ تقيمين في الاتحاد الأوروبي، إلى سلطة حماية البيانات في بلدكِ.",
      ],
    },
    {
      title: "معلومة طبية",
      paragraphs: ["يقدّم التطبيق معالم عامة ولا يعوّض الرأي الطبي ولا وسيلة منع الحمل ولا التكفّل الطارئ."],
    },
  ],
  en: [
    {
      title: "Who is responsible for your data?",
      paragraphs: [
        "The Hawae Bloom app is published by [company name, legal form, address, registration number]. Contact for your data: [dedicated email address].",
      ],
    },
    {
      title: "What data?",
      paragraphs: [
        "Your first name, email address and a password (stored encrypted, never in plain text).",
        "Health data you enter: period dates, contraception, pregnancy, fertility treatment, symptoms, measurements (weight, blood pressure, glucose, hormone tests), pregnancy, postpartum and menopause journals, medicine and test reminders, appointments, your record (blood group, allergies, medical history, treatments), notes and attached documents.",
        "For the Bloom garden: your garden, missions and rewards and, only if you turn it on, the life stages you choose (for example “pregnancy”) to adapt missions.",
        "If gifts are open in the app: your points and the gifts you chose, stored on the garden server. The partner only sees the code you show: we give them neither your name, your address nor any health information. Your points never depend on your health answers. We count how many times an offer is opened, without knowing by whom.",
        "If you use the baby book or the pregnancy tools: your child's date of birth, feeds, nappies and vaccines, the movements you feel and your contractions. Like your other health data, they stay only on this phone.",
        "If you use the intimate-health tools: the subjects that concern you, your questions and notes for the consultation, your favourite articles, and your notes in “The jasmine path”. These data stay only on this phone. The urgent situations you tick are never recorded.",
        "If you connect a watch or a smart ring: your sleep, night temperature, resting heart rate, steps and period dates, read from Apple Health or Health Connect with your permission, type by type. The app shows them without keeping a copy or sending them to a server, and writes nothing to Apple Health or Health Connect. If you create a PDF summary for your doctor, you choose the recipient and the app yourself. A period date is added to your calendar only if you accept it. You can stop at any time in the app or in the phone's settings.",
      ],
    },
    {
      title: "Why?",
      paragraphs: [
        "Only to let you follow your health: calendar, landmarks, warning signs, reminders and exporting your follow-up. Your data is never sold or used for advertising.",
        "If you turn on the newsletter in the settings, your email address and the language of the app are also used to send it to you, through an email delivery provider. No health data is used. You can stop at any time, in the settings or with the link in every email.",
        "Health data is sensitive data: it is processed only with your explicit consent, which you can withdraw at any time by deleting your account.",
        "If you forget your password, your email address is used to send you a code, through an email delivery provider.",
      ],
    },
    {
      title: "Where is it stored?",
      paragraphs: [
        "Your health data (cycle, pregnancy, symptoms, measurements, journals, reminders, documents) stays only on this phone, in an encrypted database whose key is protected by the system (iOS keychain or Android Keystore). It is sent to no server, neither to HawaeMD nor to your care team.",
        "The Bloom garden is stored on a HawaeMD server so it is never lost: your account (first name, email address, encrypted password), your garden, missions and rewards, and the life stages you chose to share. No dates, symptoms or measurements are sent to it. Usage statistics are aggregated and anonymised, with no third-party analytics service.",
        "Reminder notifications show no health details on the lock screen, unless you turn this on in settings.",
        "Your phone's backups (iCloud, Google) may contain this data in encrypted form. Do not rely on them: if you lose or change this phone, your health data may be lost for good.",
      ],
    },
    {
      title: "Sharing with your care team",
      paragraphs: [
        "Sharing with a care team is not available yet. When it is, it will only happen with your agreement, item by item, and this policy will be updated before anything is sent.",
        "You can send a message to your partner yourself: you choose its content, the app used and the person. Once sent, the message is no longer under Hawae Bloom's control.",
      ],
    },
    {
      title: "For how long?",
      paragraphs: [
        "As long as you use the app. You can delete everything at any time from Profile › Delete my account and data: deletion is immediate and permanent, on this phone and on the Bloom garden server.",
      ],
    },
    {
      title: "Your rights",
      paragraphs: [
        "You can view, correct, export (Settings › Export my follow-up as PDF) and delete your data directly in the app, and withdraw your consent by deleting your account.",
        "For any question: [dedicated email address]. You can also contact the Tunisian data protection authority (INPDP) or, if you live in the European Union, your country's data protection authority.",
      ],
    },
    {
      title: "Medical information",
      paragraphs: [
        "The app gives general landmarks and does not replace medical advice, contraception or emergency care.",
      ],
    },
  ],
  aeb: [
    {
      title: "شكون المسؤول على المعلومات متاعك؟",
      paragraphs: [
        "تطبيقة Hawae Bloom تصدرها [الاسم التجاري، الشكل القانوني، العنوان، رقم التسجيل]. باش تتّصل على المعلومات متاعك: [إيمايل مخصّص].",
      ],
    },
    {
      title: "آما معلومات؟",
      paragraphs: [
        "اسمك، الإيمايل وكلمة سرّ (مسجّلة مشفّرة، عمرها ما تبان).",
        "معلومات صحّية تكتبهم إنتي: تواريخ العادة، منع الحمل، الحمل، مسار الإنجاب، الأعراض، القياسات (الميزان، الضغط، السكّر، التحاليل الهرمونية)، كرارس الحمل وبعد الولادة وانقطاع العادة، تذكيرات الدواء والتحاليل، المواعيد، الملف متاعك (فصيلة الدم، الحساسية، السوابق، الدواء)، الملاحظات والوثائق.",
        "لجنينة بلوم: الجنينة، المهمات والهدايا متاعك، وكان تشعّلها برك، مراحل الحياة اللي تختارهم (مثلًا «الحمل») باش نظبطو المهمات.",
        "كان الهدايا محلولة في التطبيقة: النقاط متاعك والهدايا اللي اخترتهم، مسجّلين في سيرفر الجنينة. الشريك يشوف كان الكود اللي تورّيه: ما نعطيوه لا اسمك، لا الإيمايل متاعك، لا حتى معلومة صحّية. النقاط متاعك عمرهم ما يتبدّلو حسب الأجوبة على صحّتك. نحسبو قدّاش من مرّة تتحلّ الهديّة، من غير ما نعرفو شكون.",
        "كان تستعمل كرني الصغير ولا أدوات الحمل: تاريخ ولادة صغيرك، الرضعات، الكوش والتلاقح، الحركات اللي تحسّ بيها والتقلّصات. كيف معلوماتك الصحّية الأخرى، تقعد في التليفون هذا برك.",
        "كان تستعمل أدوات الصحّة الحميمية: المواضيع اللي شاغلة بالك، أسئلتك وملاحظاتك للاستشارة، المقالات المفضّلة، وملاحظاتك في « ثنيّة الياسمين ». المعلومات هذي تقعد في التليفون هذا برك. والحالات الاستعجالية اللي تختارهم ما يتسجّلو أبدا.",
        "كان تربط ساعة ولّا خاتم ذكي: نومك، سخانة الليل، القلب وقت الراحة، الخطوات وتواريخ العادة، نقراوهم من «صحة» متاع Apple ولّا من Health Connect بالإذن متاعك، حاجة بحاجة. التطبيقة تورّيهم من غير ما تخلّي نسخة ومن غير ما تبعثهم لحتى سيرفر، وما تكتب شي في «صحة» ولا في Health Connect. كان تعمل ملخّص PDF للطبيب متاعك، إنتي تختار لشكون تبعثو وبأنا تطبيقة. تاريخ عادة ما يتزاد للروزنامة متاعك كان إذا قبلت. تنجّم توقّف وقت اللي تحب، من التطبيقة ولّا من إعدادات التليفون.",
      ],
    },
    {
      title: "علاش؟",
      paragraphs: [
        "كان باش تتبّع صحّتك: الروزنامة، المعالم، علامات الخطر، التذكيرات وتصدير المتابعة متاعك. المعلومات متاعك عمرها ما تتباع ولا تتستعمل للإشهار.",
        "كان تفعّل النيوزليتر من الإعدادات، عنوان الإيمايل متاعك ولغة التطبيقة يتستعملو زادة باش نبعثوهالك، عن طريق مزوّد خدمة إيمايل. حتى معلومة صحّية ما تتستعمل. تنجّم توقّفها وقت اللي تحب، من الإعدادات ولّا من الرابط اللي في كل إيمايل.",
        "المعلومات الصحّية حسّاسة: ما تتعالجش كان بموافقتك الواضحة، وتنجّم تنحّيها وقتلي تحب كي تفسخ الكونت متاعك.",
        "كان نسيت كلمة السرّ، الإيمايل متاعك يتستعمل باش نبعثولك كود، عن طريق شركة تبعث الإيمايلات.",
      ],
    },
    {
      title: "وين يتحفظو؟",
      paragraphs: [
        "المعلومات الصحّية متاعك (الدورة، الحمل، الأعراض، القياسات، الكرارس، التذكيرات، الوثائق) يبقاو كان في التليفون هذا، في قاعدة مشفّرة والمفتاح متاعها يحميه السيستام (trousseau iOS ولّا Keystore أندرويد). ما يتبعثو لحتى سيرفور، لا لـ HawaeMD ولا لفريق العلاج متاعك.",
        "جنينة بلوم تتسجّل على سيرفور HawaeMD باش ما تضيعش: الكونت متاعك (الاسم، الإيمايل، كلمة السرّ المشفّرة)، الجنينة، المهمات والهدايا، ومراحل الحياة اللي اخترت تشاركهم. حتى تاريخ، عرض ولا قياس ما يتبعث. إحصائيات الاستعمال مجمّعة ومن غير أسامي، من غير حتى خدمة تحليل خارجية.",
        "إشعارات التذكير ما تورّي حتى تفصيل صحّي في الشاشة المسكّرة، كان كي تشعّلها في الإعدادات.",
        "النسخ الاحتياطية متاع التليفون (iCloud، Google) ينجّمو يكون فيهم المعلومات هذي مشفّرة. ما تعوّلش عليهم: كان يضيع التليفون هذا ولّا تبدّلو، معلومات صحتك تنجّم تضيع للأبد.",
      ],
    },
    {
      title: "المشاركة مع فريق العلاج",
      paragraphs: [
        "المشاركة مع فريق علاج مازالت موش متوفّرة. كي تولّي متوفّرة، ما تصيرش كان بموافقتك، معلومة بمعلومة، والسياسة هذي تتحدّث قبل ما يتبعث أي شي.",
        "تنجّم تبعث وحدك ميساج لراجلك: إنتي تختار شنوّة فيه، والتطبيقة والشخص. كي يتبعث، Hawae Bloom ما عادش يتحكّم فيه.",
      ],
    },
    {
      title: "قدّاش من وقت؟",
      paragraphs: [
        "ما دامك تستعمل التطبيقة. تنجّم تفسخ كل شي وقتلي تحب من البروفيل › افسخ الكونت متاعي والمعلومات: الفسخ طول ونهائي، في التليفون هذا وفي سيرفور جنينة بلوم.",
      ],
    },
    {
      title: "حقوقك",
      paragraphs: [
        "تنجّم تشوف، تصلّح، تصدّر (الإعدادات › صدّر المتابعة متاعي PDF) وتفسخ المعلومات متاعك في التطبيقة، وتنحّي الموافقة كي تفسخ الكونت.",
        "لأي سؤال: [إيمايل مخصّص]. تنجّم زادة تتّصل بالهيئة الوطنية لحماية المعطيات الشخصية (تونس) ولّا، كان ساكنة في الاتحاد الأوروبي، بسلطة حماية المعطيات في بلادك.",
      ],
    },
    {
      title: "معلومة طبّية",
      paragraphs: ["التطبيقة تعطي معالم عامة وما تعوّضش رأي الطبيب، منع الحمل ولا التكفّل في حالة طارئة."],
    },
  ],
};
