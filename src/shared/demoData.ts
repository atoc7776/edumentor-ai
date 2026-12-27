import type { ErrorRecord } from '@/src/modules/errorAnalysis';
import type { StudentProfile } from '@/src/modules/profiles';
import type { StudySessionRecord } from '@/src/modules/progress';
import type { QuizAttempt, QuizDefinition } from '@/src/modules/quizzes';
import type { TextbookChunkRecord, TextbookRecord } from '@/src/modules/textbookBase';
import type { TutorSession } from '@/src/modules/tutor';
import type { SubjectId, UiLanguage } from './types';

export const DEMO_OWNER_UID = 'demo';
export const DEMO_PROFILE_ID = 'demo_student_6';

export const DEMO_PROFILE: StudentProfile = {
  id: DEMO_PROFILE_ID,
  ownerUid: DEMO_OWNER_UID,
  displayName: 'Demo · Ana',
  grade: 6,
  language: 'ro',
  pinHash: null,
  createdAt: '2026-01-15T10:00:00.000Z',
  lastActiveAt: '2026-02-10T16:30:00.000Z',
};

export const DEMO_TEXTBOOKS: TextbookRecord[] = [
  {
    id: 'demo_tb_istorie_6',
    parentUid: DEMO_OWNER_UID,
    subjectId: 'istorie',
    title: 'Istorie · clasa a VI-a (exemplu demo)',
    authors: 'Manual demonstrativ',
    publisher: 'EduMentor Demo',
    year: 2024,
    grade: 6,
    language: 'ro',
    createdAt: '2026-01-15T10:00:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
  },
  {
    id: 'demo_tb_romana_6',
    parentUid: DEMO_OWNER_UID,
    subjectId: 'limba_romana',
    title: 'Limba și literatura română · clasa a VI-a (exemplu demo)',
    authors: 'Manual demonstrativ',
    publisher: 'EduMentor Demo',
    year: 2024,
    grade: 6,
    language: 'ro',
    createdAt: '2026-01-15T10:00:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
  },
];

export const DEMO_CHUNKS: TextbookChunkRecord[] = [
  {
    id: 'demo_ch_ist_1',
    parentUid: DEMO_OWNER_UID,
    textbookId: 'demo_tb_istorie_6',
    chapter: 'Epoca modernă timpurie',
    topic: 'Umanismul și Renașterea',
    page: 28,
    text: 'Umanismul și Renașterea au apărut în orașele italiene (Florența, Veneția, Roma) în secolele XIV–XVI. Umaniștii au pus omul și rațiunea în centrul culturii, redescoperind valorile Antichității greco-romane. Inventarea tiparului cu litere mobile de către Johannes Gutenberg (circa 1440–1450) a permis răspândirea rapidă a cărților și a ideilor noi în întreaga Europă.',
    wordCount: 54,
    chunkIndex: 0,
    needsReview: false,
    createdAt: '2026-01-15T10:00:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
  },
  {
    id: 'demo_ch_ist_2',
    parentUid: DEMO_OWNER_UID,
    textbookId: 'demo_tb_istorie_6',
    chapter: 'Epoca modernă timpurie',
    topic: 'Marile descoperiri geografice',
    page: 34,
    text: 'La sfârșitul secolului al XV-lea, navigatorii europeni au căutat noi rute comerciale spre India și China. În anul 1492, Cristofor Columb a ajuns în America, navigând sub pavilionul Spaniei. În 1498, Vasco da Gama a atins coastele Indiei ocolind Africa, iar expediția lui Fernando Magellan (1519–1522) a realizat prima călătorie în jurul Pământului.',
    wordCount: 55,
    chunkIndex: 1,
    needsReview: false,
    createdAt: '2026-01-15T10:00:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
  },
  {
    id: 'demo_ch_ro_1',
    parentUid: DEMO_OWNER_UID,
    textbookId: 'demo_tb_romana_6',
    chapter: 'Textul literar',
    topic: 'Descrierea literară și figurile de stil',
    page: 42,
    text: 'Descrierea literară prezintă trăsăturile unui peisaj, ale unui obiect sau ale unui personaj, exprimând emoțiile autorului. În descriere se folosesc adesea substantive și adjective cu rol artistic, dar și figuri de stil precum epitetul (însușire expresivă) și comparația (alăturarea a doi termeni prin cuvintele „ca”, „precum”, „asemenea”).',
    wordCount: 49,
    chunkIndex: 0,
    needsReview: false,
    createdAt: '2026-01-15T10:00:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
  },
];

export function getDemoChunksForSubject(subjectId: SubjectId): TextbookChunkRecord[] {
  const targetBook = DEMO_TEXTBOOKS.find((b) => b.subjectId === subjectId);
  if (!targetBook) return [];
  return DEMO_CHUNKS.filter((c) => c.textbookId === targetBook.id);
}

export function getDemoQuizzes(uiLang: UiLanguage): QuizDefinition[] {
  const isRu = uiLang === 'ru';
  return [
    {
      id: 'demo_quiz_istorie',
      subjectId: 'istorie',
      grade: 6,
      title: isRu
        ? 'Демо-тест: Гуманизм и географические открытия'
        : 'Test demo: Umanismul și marile descoperiri',
      lessonId: null,
      sourceChunkIds: ['demo_ch_ist_1', 'demo_ch_ist_2'],
      requestedQuestionCount: 3,
      questions: [
        {
          id: 'demo_q_ist_1',
          type: 'multiple_choice',
          prompt: isRu
            ? 'Кто изобрёл книгопечатание подвижными литерами около 1440–1450 гг.?'
            : 'Cine a inventat tiparul cu litere mobile în jurul anilor 1440–1450?',
          options: [
            'Vasco da Gama',
            'Johannes Gutenberg',
            'Cristofor Columb',
            'Fernando Magellan',
          ],
          correctOptionIndex: 1,
          explanation: 'În fragmentul din manual (pag. 28) se menționează Johannes Gutenberg.',
          explanationRu: 'В фрагменте учебника (стр. 28) указано, что книгопечатание изобрёл Иоганн Гутенберг.',
          sourcePage: 28,
          topicTitle: 'Umanismul și Renașterea',
          category: 'terminology',
        },
        {
          id: 'demo_q_ist_2',
          type: 'true_false',
          prompt: isRu
            ? 'Экспедиция Фернана Магеллана (1519–1522) совершила первое кругосветное путешествие.'
            : 'Expediția lui Fernando Magellan (1519–1522) a realizat prima călătorie în jurul Pământului.',
          options: isRu ? ['Верно', 'Неверно'] : ['Adevărat', 'Fals'],
          correctOptionIndex: 0,
          correctBoolean: true,
          explanation: 'Adevărat: acest fapt este menționat la pag. 34.',
          explanationRu: 'Верно: об этом прямо говорится на стр. 34.',
          sourcePage: 34,
          topicTitle: 'Marile descoperiri geografice',
          category: 'chronology',
        },
        {
          id: 'demo_q_ist_3',
          type: 'short_answer',
          prompt: isRu
            ? 'В каком году Христофор Колумб достиг Америки?'
            : 'În ce an a ajuns Cristofor Columb în America?',
          options: [],
          correctOptionIndex: 0,
          expectedAnswer: '1492',
          acceptedKeywords: ['1492'],
          explanation: 'Răspuns corect: anul 1492 (pag. 34).',
          explanationRu: 'Правильный ответ: 1492 год (стр. 34).',
          sourcePage: 34,
          topicTitle: 'Marile descoperiri geografice',
          category: 'chronology',
        },
      ],
      createdAt: '2026-02-10T10:00:00.000Z',
    },
    {
      id: 'demo_quiz_romana',
      subjectId: 'limba_romana',
      grade: 6,
      title: isRu
        ? 'Демо-тест: Литературное описание и фигуры речи'
        : 'Test demo: Descrierea literară și figurile de stil',
      lessonId: null,
      sourceChunkIds: ['demo_ch_ro_1'],
      requestedQuestionCount: 2,
      questions: [
        {
          id: 'demo_q_ro_1',
          type: 'multiple_choice',
          prompt: isRu
            ? 'Какая фигура речи соединяет два понятия через слова „ca”, „precum”, „asemenea”?'
            : 'Ce figură de stil alătură doi termeni prin cuvintele „ca”, „precum”, „asemenea”?',
          options: isRu
            ? ['Epitetul', 'Comparația', 'Dialogul', 'Rezumatul']
            : ['Epitetul', 'Comparația', 'Dialogul', 'Rezumatul'],
          correctOptionIndex: 1,
          explanation: 'Comparația alătură doi termeni prin „ca”, „precum”, „asemenea” (pag. 42).',
          explanationRu: 'Сравнение (comparația) соединяет два слова с помощью „ca”, „precum”, „asemenea” (стр. 42).',
          sourcePage: 42,
          topicTitle: 'Descrierea literară și figurile de stil',
          category: 'terminology',
        },
        {
          id: 'demo_q_ro_2',
          type: 'true_false',
          prompt: isRu
            ? 'В литературном описании выражаются эмоции автора и используются художественные определения.'
            : 'În descrierea literară se exprimă emoțiile autorului și se folosesc adjective cu rol artistic.',
          options: isRu ? ['Верно', 'Неверно'] : ['Adevărat', 'Fals'],
          correctOptionIndex: 0,
          correctBoolean: true,
          explanation: 'Adevărat, aceasta este trăsătura de bază descrisă la pag. 42.',
          explanationRu: 'Верно, это основная черта описания на стр. 42.',
          sourcePage: 42,
          topicTitle: 'Descrierea literară și figurile de stil',
          category: 'comprehension',
        },
      ],
      createdAt: '2026-02-10T11:00:00.000Z',
    },
  ];
}

export function getDemoTutorSessions(subjectId: SubjectId, uiLang: UiLanguage): TutorSession[] {
  const isRu = uiLang === 'ru';
  if (subjectId === 'limba_romana') {
    return [
      {
        id: 'demo_ts_ro',
        profileId: DEMO_PROFILE_ID,
        subjectId: 'limba_romana',
        lessonId: null,
        topicTitle: 'Descrierea literară și figurile de stil',
        updatedAt: '2026-02-10T15:00:00.000Z',
        messages: [
          {
            id: 'demo_m_ro_1',
            role: 'student',
            content: isRu
              ? 'Как отличить epitet от comparație в описании?'
              : 'Cum deosebesc epitetul de comparație într-o descriere?',
            createdAt: '2026-02-10T14:59:00.000Z',
          },
          {
            id: 'demo_m_ro_2',
            role: 'mentor',
            content: isRu
              ? 'По учебнику (стр. 42): epitet — это выразительное определение (обычно прилагательное рядом с существительным), а comparație сопоставляет два понятия с помощью слов „ca”, „precum”, „asemenea”.'
              : 'Conform manualului (pag. 42): epitetul exprimă o însușire expresivă, iar comparația alătură doi termeni prin cuvintele „ca”, „precum” sau „asemenea”.',
            createdAt: '2026-02-10T15:00:00.000Z',
            sources: [
              {
                chapter: 'Textul literar',
                topic: 'Descrierea literară și figurile de stil',
                page: 42,
              },
            ],
          },
        ],
      },
    ];
  }
  return [
    {
      id: 'demo_ts_ist',
      profileId: DEMO_PROFILE_ID,
      subjectId: 'istorie',
      lessonId: null,
      topicTitle: 'Umanismul și Renașterea',
      updatedAt: '2026-02-10T14:00:00.000Z',
      messages: [
        {
          id: 'demo_m_ist_1',
          role: 'student',
          content: isRu
            ? 'Почему изобретение книгопечатания было важным в эпоху Возрождения?'
            : 'De ce a fost importantă inventarea tiparului în epoca Renașterii?',
          createdAt: '2026-02-10T13:59:00.000Z',
        },
        {
          id: 'demo_m_ist_2',
          role: 'mentor',
          content: isRu
            ? 'Согласно учебнику (стр. 28), станок с подвижными литерами, изобретённый Иоганном Гутенбергом (около 1440–1450 гг.), позволил быстро распространять книги и новые идеи гуманизма по всей Европе.'
            : 'Potrivit manualului (pag. 28), tiparul cu litere mobile inventat de Johannes Gutenberg (circa 1440–1450) a permis răspândirea rapidă a cărților și a ideilor noi în toată Europa.',
          createdAt: '2026-02-10T14:00:00.000Z',
          sources: [
            {
              chapter: 'Epoca modernă timpurie',
              topic: 'Umanismul și Renașterea',
              page: 28,
            },
          ],
        },
      ],
    },
  ];
}

export const DEMO_QUIZ_ATTEMPTS: QuizAttempt[] = [
  {
    id: 'demo_att_1',
    profileId: DEMO_PROFILE_ID,
    quizId: 'demo_quiz_istorie',
    subjectId: 'istorie',
    grade: 6,
    topicTitle: 'Umanismul și Renașterea',
    correctCount: 2,
    totalQuestions: 3,
    completedAt: '2026-02-09T17:15:00.000Z',
  },
];

export const DEMO_STUDY_SESSIONS: StudySessionRecord[] = [
  {
    id: 'demo_sess_1',
    profileId: DEMO_PROFILE_ID,
    subjectId: 'istorie',
    grade: 6,
    topicTitle: 'Umanismul și Renașterea',
    durationMinutes: 12,
    kind: 'lesson',
    completedAt: '2026-02-09T17:00:00.000Z',
    scoreCorrect: 1,
    scoreTotal: 1,
    statusLabel: 'Mini-verificări: 1/1',
    checks: [
      {
        question: 'Ce a fost pus în centrul culturii în perioada umanismului?',
        childAnswer: 'Omul și valoarea lui, educația și știința.',
        verdict: 'correct',
        feedback: 'Corect! Umanismul a readus omul și dezvoltarea prin cultură în centrul atenției.',
        timestamp: '2026-02-09T17:08:00.000Z',
      },
    ],
  },
  {
    id: 'demo_sess_2',
    profileId: DEMO_PROFILE_ID,
    subjectId: 'istorie',
    grade: 6,
    topicTitle: 'Umanismul și Renașterea',
    durationMinutes: 5,
    kind: 'quiz',
    completedAt: '2026-02-09T17:15:00.000Z',
  },
];

export const DEMO_ERROR_RECORDS: ErrorRecord[] = [
  {
    id: 'demo_err_1',
    profileId: DEMO_PROFILE_ID,
    subjectId: 'istorie',
    grade: 6,
    topicTitle: 'Marile descoperiri geografice',
    questionSummary: 'În ce an a ajuns Cristofor Columb în America?',
    category: 'chronology',
    noteRo: 'Revizuiește pag. 34: Cristofor Columb a ajuns în America în anul 1492.',
    noteRu: 'Повторите стр. 34: Христофор Колумб достиг Америки в 1492 году.',
    resolved: false,
    createdAt: '2026-02-09T17:15:00.000Z',
  },
];
