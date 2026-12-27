import type { GradeLevel, StudentLanguage, SubjectId, SubjectStatus } from '@/src/shared/types';
import type { OcrCleanupStats } from './ocrCleanup';

export interface SubjectDefinition {
  id: SubjectId;
  grade: GradeLevel;
  titleRo: string;
  shortTitleRo: string;
  titleRu: string;
  shortTitleRu?: string;
  descriptionRo: string;
  descriptionRu: string;
  status: SubjectStatus;
  statusLabelRo: string;
  statusLabelRu: string;
  isCustom?: boolean;
  parentUid?: string;
}

export interface CustomSubjectRecord {
  id: SubjectId;
  parentUid: string;
  titleRu: string;
  titleRo: string;
  shortTitleRu: string;
  shortTitleRo: string;
  createdAt: string;
}

export interface TextbookUnit {
  id: string;
  subjectId: SubjectId;
  order: number;
  title: string;
  sourceNote: string;
  createdAt: string;
}

export interface LessonEntry {
  id: string;
  subjectId: SubjectId;
  unitId: string;
  order: number;
  title: string;
  summary: string;
  pageRef: string | null;
  createdAt: string;
}

export interface TextbookRecord {
  id: string;
  parentUid: string;
  /** Жёсткая привязка к конкретному профилю ребёнка. Отсутствует только у старых архивных загрузок. */
  studentId?: string;
  /** Если true — учебник скрыт в архиве (например, за прошлый класс), но не удалён. */
  archived?: boolean;
  subjectId: SubjectId;
  title: string;
  authors: string;
  publisher: string;
  year: number;
  grade: GradeLevel;
  language: StudentLanguage;
  createdAt: string;
  updatedAt: string;
}

export interface TextbookMetadataInput {
  subjectId: SubjectId;
  studentId?: string;
  archived?: boolean;
  title: string;
  authors: string;
  publisher: string;
  year: number;
  grade: GradeLevel;
  language?: StudentLanguage;
}

export interface TextbookChunkRecord {
  id: string;
  parentUid: string;
  textbookId: string;
  chapter: string;
  topic: string;
  page: number;
  text: string;
  wordCount: number;
  chunkIndex: number;
  /** Флаг проверки качества (true для подозрительных фрагментов, требующих ручной вычитки). */
  needsReview?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChunkDraft {
  chapter: string;
  topic: string;
  page: number;
  text: string;
  wordCount: number;
  chunkIndex: number;
  /** Сохраняется в Firestore как needsReview: boolean. */
  needsReview?: boolean;
  /** Служебные поля предпросмотра (не записываются в Firestore). */
  pageEnd?: number;
  brokenGlyphCount?: number;
  sourceBrokenGlyphCount?: number;
  multiColumnDetected?: boolean;
  reviewReasons?: string[];
  ocrCleanupStats?: OcrCleanupStats;
}

export interface PdfOutlineEntry {
  title: string;
  pageNumber: number;
}

export interface PdfHeadingCandidate {
  text: string;
  isLargeFont: boolean;
  isTopRegion: boolean;
}

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  /** Количество служебных квадратов/буллитов и символов замены до чистки. */
  rawBrokenGlyphCount?: number;
  /** Количество символов замены (\uFFFD / PUA) до чистки — сигнал проблемной кодировки PDF. */
  rawReplacementGlyphCount?: number;
  /** Обнаружена многоколоночная вёрстка на странице. */
  multiColumnDetected?: boolean;
  /** Локально найденные кандидаты в заголовки на странице (только для этапа импорта). */
  headingCandidates?: PdfHeadingCandidate[];
  /** Явная глава/раздел (используется при импорте Markdown по заголовкам #, ##, ###). */
  sectionChapter?: string;
  /** Явная тема (используется при импорте Markdown по заголовкам #, ##, ###). */
  sectionTopic?: string;
  /** Статистика локальной очистки OCR (дубли строк/фраз и мусорные вставки). */
  ocrCleanupStats?: OcrCleanupStats;
}

export interface ImportedTextbookMeta {
  title?: string;
  subject?: string;
  grade?: number;
  lang?: StudentLanguage;
}

export type PdfExtractionResult =
  | {
      status: 'ok';
      totalPages: number;
      extractedPages: ExtractedPdfPage[];
      totalWords: number;
      emptyPageNumbers: number[];
      /** Заголовки/закладки из оглавления самого PDF или структурированного JSON/MD (если есть). */
      outlineEntries?: PdfOutlineEntry[];
      /** Метаданные из структурированного JSON-файла учебника. */
      importedMeta?: ImportedTextbookMeta;
    }
  | {
      status: 'no_text_layer';
      totalPages: number;
      message: string;
    }
  | {
      status: 'invalid_file';
      message: string;
    };

export interface ChunkSearchHit {
  chunk: TextbookChunkRecord;
  score: number;
  matchedTerms: string[];
}
