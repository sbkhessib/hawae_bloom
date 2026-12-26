import type { Reference } from "../types";

/**
 * Reference library. URLs point to the source organisations' public pages;
 * the medical reviewer checks each one (title, version, jurisdiction) before
 * approving a content item.
 */
export const REF = {
  whoAntenatal: {
    organisation: "OMS",
    title: "Recommandations sur les soins prénatals pour une expérience positive de la grossesse",
    url: "https://www.who.int/publications/i/item/9789241549912",
    year: 2016,
  },
  whoPostnatal: {
    organisation: "OMS",
    title: "Recommandations sur les soins maternels et néonatals pour une expérience postnatale positive",
    url: "https://www.who.int/publications/i/item/9789240045989",
    year: 2022,
  },
  whoMenopause: {
    organisation: "OMS",
    title: "Ménopause — principaux faits",
    url: "https://www.who.int/news-room/fact-sheets/detail/menopause",
    year: 2024,
  },
  whoActivity: {
    organisation: "OMS",
    title: "Activité physique — principaux faits",
    url: "https://www.who.int/news-room/fact-sheets/detail/physical-activity",
    year: 2024,
  },
  whoCervical: {
    organisation: "OMS",
    title: "Lignes directrices pour le dépistage et le traitement des lésions précancéreuses du col",
    url: "https://www.who.int/publications/i/item/9789240030824",
    year: 2021,
  },
  whoHpv: {
    organisation: "OMS",
    title: "Papillomavirus humain et cancer",
    url: "https://www.who.int/news-room/fact-sheets/detail/human-papilloma-virus-and-cancer",
    year: 2024,
  },
  whoMentalHealth: {
    organisation: "OMS",
    title: "Santé mentale maternelle",
    url: "https://www.who.int/teams/mental-health-and-substance-use/promotion-prevention/maternal-mental-health",
  },
  whoBreastfeeding: {
    organisation: "OMS",
    title: "Allaitement — principaux faits",
    url: "https://www.who.int/health-topics/breastfeeding",
  },
  whoNutrition: {
    organisation: "OMS",
    title: "Alimentation saine — principaux faits",
    url: "https://www.who.int/news-room/fact-sheets/detail/healthy-diet",
  },
  acogDysmenorrhea: {
    organisation: "ACOG",
    title: "Dysmenorrhea: Painful Periods",
    url: "https://www.acog.org/womens-health/faqs/dysmenorrhea-painful-periods",
  },
  acogPms: {
    organisation: "ACOG",
    title: "Premenstrual Syndrome (PMS)",
    url: "https://www.acog.org/womens-health/faqs/premenstrual-syndrome",
  },
  acogVaginitis: { organisation: "ACOG", title: "Vaginitis", url: "https://www.acog.org/womens-health/faqs/vaginitis" },
  acogPrepregnancy: {
    organisation: "ACOG",
    title: "Good Health Before Pregnancy: Prepregnancy Care",
    url: "https://www.acog.org/womens-health/faqs/good-health-before-pregnancy-prepregnancy-care",
  },
  acogInfertility: {
    organisation: "ACOG",
    title: "Evaluating Infertility",
    url: "https://www.acog.org/womens-health/faqs/evaluating-infertility",
  },
  acogMonthToMonth: {
    organisation: "ACOG",
    title: "Your Pregnancy and Childbirth: Month to Month",
    url: "https://www.acog.org/womens-health/faqs/your-pregnancy-and-childbirth-month-to-month",
  },
  acogLabor: {
    organisation: "ACOG",
    title: "How to Tell When Labor Begins",
    url: "https://www.acog.org/womens-health/faqs/how-to-tell-when-labor-begins",
  },
  acogBreastfeeding: {
    organisation: "ACOG",
    title: "Breastfeeding Your Baby",
    url: "https://www.acog.org/womens-health/faqs/breastfeeding-your-baby",
  },
  acogPpd: {
    organisation: "ACOG",
    title: "Postpartum Depression",
    url: "https://www.acog.org/womens-health/faqs/postpartum-depression",
  },
  acogExercisePostpartum: {
    organisation: "ACOG",
    title: "Exercise After Pregnancy",
    url: "https://www.acog.org/womens-health/faqs/exercise-after-pregnancy",
  },
  acogMenopause: {
    organisation: "ACOG",
    title: "The Menopause Years",
    url: "https://www.acog.org/womens-health/faqs/the-menopause-years",
  },
  acogHormoneTherapy: {
    organisation: "ACOG",
    title: "Hormone Therapy for Menopause",
    url: "https://www.acog.org/womens-health/faqs/hormone-therapy-for-menopause",
  },
  acogOsteoporosis: {
    organisation: "ACOG",
    title: "Osteoporosis",
    url: "https://www.acog.org/womens-health/faqs/osteoporosis",
  },
  niceAntenatal: {
    organisation: "NICE",
    title: "Antenatal care (NG201)",
    url: "https://www.nice.org.uk/guidance/ng201",
    year: 2021,
  },
  nicePostnatal: {
    organisation: "NICE",
    title: "Postnatal care (NG194)",
    url: "https://www.nice.org.uk/guidance/ng194",
    year: 2021,
  },
  niceMenopause: {
    organisation: "NICE",
    title: "Menopause: identification and management (NG23)",
    url: "https://www.nice.org.uk/guidance/ng23",
    year: 2024,
  },
  niceFertility: {
    organisation: "NICE",
    title: "Fertility problems: assessment and treatment (CG156)",
    url: "https://www.nice.org.uk/guidance/cg156",
  },
  hasPregnancyFollowUp: {
    organisation: "HAS",
    title: "Suivi et orientation des femmes enceintes en fonction des situations à risque identifiées",
    url: "https://www.has-sante.fr/jcms/c_547976/fr/suivi-et-orientation-des-femmes-enceintes-en-fonction-des-situations-a-risque-identifiees",
  },
  cngofGestationalDiabetes: {
    organisation: "CNGOF / SFD",
    title: "Diabète gestationnel : recommandations pour la pratique clinique (décembre 2026)",
    url: "https://doi.org/10.1016/j.gofs.2026.10.003",
  },
  hasBirthPreparation: {
    organisation: "HAS",
    title: "Préparation à la naissance et à la parentalité",
    url: "https://www.has-sante.fr/jcms/c_272500/fr/preparation-a-la-naissance-et-a-la-parentalite",
  },
  hasCervicalScreening: {
    organisation: "HAS",
    title: "Dépistage du cancer du col de l'utérus : le test HPV recommandé chez les femmes de plus de 30 ans",
    url: "https://www.has-sante.fr/jcms/p_3192618/fr/depistage-du-cancer-du-col-de-l-uterus-le-test-hpv-recommande-chez-les-femmes-de-plus-de-30-ans",
  },
  hasHpvVaccine: {
    organisation: "HAS",
    title: "Papillomavirus : vaccination et rattrapage",
    url: "https://www.has-sante.fr/jcms/p_3605077/fr/papillomavirus-hpv-le-rattrapage-vaccinal-recommande-chez-les-femmes-et-les-hommes-jusqu-a-26-ans-revolus",
  },
  hasContraception: {
    organisation: "HAS",
    title: "Contraception chez la femme adulte et l'adolescente",
    url: "https://www.has-sante.fr/jcms/c_1752542/fr/contraception-chez-la-femme-adulte-et-de-l-adolescente-en-age-de-procreer-hors-post-partum-et-post-ivg",
  },
  cdcContraception: {
    organisation: "CDC",
    title: "U.S. Selected Practice Recommendations for Contraceptive Use, 2024",
    url: "https://www.cdc.gov/contraception/hcp/usspr/index.html",
  },
  hasPatchRing: {
    organisation: "HAS",
    title: "Contraception estroprogestative transdermique ou vaginale : dispensation en officine",
    url: "https://www.has-sante.fr/jcms/c_1759931",
  },
  cngofPostpartum: {
    organisation: "CNGOF",
    title: "Recommandations pour la pratique clinique : le post-partum",
    url: "https://cngof.fr/espace-professionnel/recommandations-pour-la-pratique-clinique/",
  },
  cngofMenopause: {
    organisation: "CNGOF / GEMVi",
    title: "Recommandations pour la prise en charge de la femme ménopausée",
    url: "https://cngof.fr/espace-professionnel/recommandations-pour-la-pratique-clinique/",
  },
  figo: {
    organisation: "FIGO",
    title: "Ressources de la Fédération internationale de gynécologie et d'obstétrique",
    url: "https://www.figo.org/resources",
  },
  imsMenopause: {
    organisation: "International Menopause Society",
    title: "Informations pour les femmes sur la ménopause",
    url: "https://www.imsociety.org/education/menopause-information-for-women/",
  },
  tnEssentialCare: {
    organisation: "Ministère de la Santé (Tunisie) / UNFPA",
    title: "Paniers des soins essentiels en santé (périnatalité)",
    url: "https://tunisia.unfpa.org/sites/default/files/pub-pdf/paniers%20des%20soins%20essentiels.pdf",
  },
  /** Press report of the ministry's circular: the circular itself could not be read (23/12/2026). */
  tnPregnancyVaccine: {
    organisation: "La Presse de Tunisie, d'après une circulaire du ministère de la Santé",
    title: "Femmes enceintes : le vaccin trivalent dTCa intégré au calendrier vaccinal (13/02/2026)",
    url: "https://www.lapresse.tn/2026/02/13/femmes-enceintes-le-vaccin-trivalent-dtca-integre-au-calendrier-vaccinal/",
  },
  tnMaternalStrategy: {
    organisation: "Ministère de la Santé (Tunisie) / UNFPA",
    title: "Stratégie nationale de santé maternelle et néonatale",
    url: "https://tunisia.unfpa.org/sites/default/files/pub-pdf/Rapport%20strate%CC%81gie%20SMNN-web.pdf",
  },
  idfDarRamadan: {
    organisation: "IDF-DAR",
    title: "Diabetes and Ramadan: Practical guidelines 2021",
    url: "https://doi.org/10.1016/j.diabres.2021.109185",
    year: 2022,
  },
  ramadanPregnancyReview: {
    organisation: "Int J Gynaecol Obstet",
    title: "Impacts of Ramadan fasting during pregnancy on pregnancy and birth outcomes: an umbrella review",
    url: "https://doi.org/10.1002/ijgo.16127",
    year: 2025,
  },
  ramadanOffspring: {
    organisation: "Hum Reprod Update",
    title: "Ramadan during pregnancy and offspring health outcomes over the life course",
    url: "https://doi.org/10.1093/humupd/dmae026",
    year: 2024,
  },
  ramadanHumanMilk: {
    organisation: "Children",
    title: "Acute maternal fasting or fluid abstention and macronutrient composition of human milk",
    url: "https://doi.org/10.3390/children7060060",
    year: 2020,
  },
  tnHpvVaccine: {
    organisation: "La Presse de Tunisie",
    title: "Lancement de la vaccination gratuite contre le cancer du col de l'utérus",
    url: "https://www.lapresse.tn/2025/03/07/tunisie-lancement-de-la-vaccination-gratuite-contre-le-cancer-du-col-de-luterus/",
    year: 2025,
  },
} satisfies Record<string, Reference>;
