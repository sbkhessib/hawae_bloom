import type { ContentLanguage, EducationContent } from "../../types";
import { PREGNANCY_GUIDE_SLUG } from "../pregnancy-weeks";
import { RAMADAN_GUIDE_SLUG, RAMADAN_TEXTS, ramadanSections } from "../ramadan";
import { CONTRACEPTION_SHEET_SLUG, CONTRACEPTION_TEXTS } from "../contraception";
import { PILL_SHEET_SLUG, PILL_TEXTS } from "../pill";
import { VACCINE_SHEET_SLUG, vaccineSheetText } from "../vaccines";
import { AEB } from "./aeb";
import { AEB_EDUCATION } from "./aeb-education";
import { AR } from "./ar";
import { AR_EDUCATION } from "./ar-education";
import { EN } from "./en";
import { EN_EDUCATION } from "./en-education";
import { type ContentTranslation, translatedContents, type TranslatedLanguage } from "./index";
import { pregnancyGuideTranslation } from "./pregnancy-weeks";

function ramadanTranslation(language: TranslatedLanguage): ContentTranslation {
  const { title, summary, warningSigns } = RAMADAN_TEXTS[language];
  return { title, summary, warningSigns, sections: ramadanSections(language) };
}

const BY_LANGUAGE: Record<TranslatedLanguage, Record<string, ContentTranslation>> = {
  en: {
    ...EN,
    ...EN_EDUCATION,
    [PREGNANCY_GUIDE_SLUG]: pregnancyGuideTranslation("en"),
    [RAMADAN_GUIDE_SLUG]: ramadanTranslation("en"),
    [PILL_SHEET_SLUG]: PILL_TEXTS.en,
    [CONTRACEPTION_SHEET_SLUG]: CONTRACEPTION_TEXTS.en,
    [VACCINE_SHEET_SLUG]: vaccineSheetText("en"),
  },
  ar: {
    ...AR,
    ...AR_EDUCATION,
    [PREGNANCY_GUIDE_SLUG]: pregnancyGuideTranslation("ar"),
    [RAMADAN_GUIDE_SLUG]: ramadanTranslation("ar"),
    [PILL_SHEET_SLUG]: PILL_TEXTS.ar,
    [CONTRACEPTION_SHEET_SLUG]: CONTRACEPTION_TEXTS.ar,
    [VACCINE_SHEET_SLUG]: vaccineSheetText("ar"),
  },
  aeb: {
    ...AEB,
    ...AEB_EDUCATION,
    [PREGNANCY_GUIDE_SLUG]: pregnancyGuideTranslation("aeb"),
    [RAMADAN_GUIDE_SLUG]: ramadanTranslation("aeb"),
    [PILL_SHEET_SLUG]: PILL_TEXTS.aeb,
    [CONTRACEPTION_SHEET_SLUG]: CONTRACEPTION_TEXTS.aeb,
    [VACCINE_SHEET_SLUG]: vaccineSheetText("aeb"),
  },
};

/** Every translated content, as reviewable versions (status in_review). */
export const TRANSLATED_CONTENTS: EducationContent[] = (Object.keys(BY_LANGUAGE) as TranslatedLanguage[]).flatMap(
  (language) => translatedContents(language, BY_LANGUAGE[language]),
);

/** The translation of a content in a language, if any (French returns undefined: use the source). */
export function translationOf(slug: string, language: ContentLanguage): ContentTranslation | undefined {
  return language === "fr" ? undefined : BY_LANGUAGE[language][slug];
}
