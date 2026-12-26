import type { EducationContent } from "../types";
import { DRAFT_AUTHOR, DRAFT_REVIEW_DUE, GENERAL_CONTENTS } from "./contents-general";
import { LIFE_STAGE_CONTENTS } from "./contents-life-stages";
import { pregnancyGuideContent } from "./pregnancy-weeks";
import { ramadanGuideContent } from "./ramadan";
import { contraceptionSheetContent } from "./contraception";
import { pillSheetContent } from "./pill";
import { vaccineSheetContent } from "./vaccines";

/** French reference versions of the education contents. */
export const EDUCATION_CONTENTS: EducationContent[] = [
  ...GENERAL_CONTENTS,
  ...LIFE_STAGE_CONTENTS,
  pregnancyGuideContent({ author: DRAFT_AUTHOR, reviewDueAt: DRAFT_REVIEW_DUE }),
  ramadanGuideContent({ author: DRAFT_AUTHOR, reviewDueAt: DRAFT_REVIEW_DUE }),
  pillSheetContent({ author: DRAFT_AUTHOR, reviewDueAt: DRAFT_REVIEW_DUE }),
  contraceptionSheetContent({ author: DRAFT_AUTHOR, reviewDueAt: DRAFT_REVIEW_DUE }),
  vaccineSheetContent({ author: DRAFT_AUTHOR, reviewDueAt: DRAFT_REVIEW_DUE }),
];

export const EDUCATION_CONTENTS_BY_SLUG: ReadonlyMap<string, EducationContent> = new Map(
  EDUCATION_CONTENTS.map((content) => [content.slug, content]),
);
