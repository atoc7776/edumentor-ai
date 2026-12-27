// Verbatim limits and regexes synced with firebase-blueprint.json and firestore.rules
export const BLUEPRINT_LIMITS = {
  idMin: 1,
  idMax: 128,
  emailMin: 3,
  emailMax: 254,
  displayNameMin: 1,
  displayNameMax: 60,
  pinSaltMin: 32,
  pinSaltMax: 64,
  pinHashExact: 64,
  topicTitleMax: 160,
  questionSummaryMax: 300,
  errorNoteMax: 500,
  textbookTitleMax: 200,
  textbookAuthorsMax: 200,
  textbookPublisherMax: 160,
  textbookYearMin: 1990,
  textbookYearMax: 2100,
  chunkChapterMax: 200,
  chunkTopicMax: 200,
  chunkPageMax: 2000,
  chunkTextMax: 12000,
  subjectIdMin: 2,
  subjectIdMax: 64,
  subjectTitleMax: 100,
  activeSubjectsMax: 30,
  academicYearMin: 4,
  academicYearMax: 16,
  weakTopicsMax: 20,
  sessionChecksMax: 30,
  checkQuestionMax: 600,
  checkChildAnswerMax: 800,
  checkFeedbackMax: 1000,
  statusLabelMax: 80,
} as const;

export const BLUEPRINT_PATTERNS = {
  id: /^[a-zA-Z0-9_-]+$/,
  subjectId: /^[a-zA-Z0-9_-]+$/,
  hex: /^[a-f0-9]+$/,
  academicYear: /^[0-9-]+$/,
} as const;

export function sanitizeDisplayName(raw: string): string {
  return raw.trim().slice(0, BLUEPRINT_LIMITS.displayNameMax);
}

export function isValidFirestoreId(id: string): boolean {
  return (
    id.length >= BLUEPRINT_LIMITS.idMin &&
    id.length <= BLUEPRINT_LIMITS.idMax &&
    BLUEPRINT_PATTERNS.id.test(id)
  );
}

export function isValidSubjectId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= BLUEPRINT_LIMITS.subjectIdMin &&
    value.length <= BLUEPRINT_LIMITS.subjectIdMax &&
    BLUEPRINT_PATTERNS.subjectId.test(value)
  );
}

export function isValidHexString(value: string, minLen: number, maxLen: number): boolean {
  return value.length >= minLen && value.length <= maxLen && BLUEPRINT_PATTERNS.hex.test(value);
}
