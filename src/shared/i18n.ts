import type { GradeLevel, ParentSectionId, StudentTabId, SubjectId, UiLanguage } from './types';

const ROMANIAN_GRADE_ORDINALS: Record<GradeLevel, string> = {
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
  11: 'XI',
  12: 'XII',
};

export function formatGradeLabel(grade: GradeLevel, lang: UiLanguage): string {
  if (lang === 'ro') {
    return `Clasa a ${ROMANIAN_GRADE_ORDINALS[grade]}-a`;
  }
  return `${grade} класс`;
}

export function formatGradeShort(grade: GradeLevel, lang: UiLanguage): string {
  return lang === 'ro' ? `cl. a ${ROMANIAN_GRADE_ORDINALS[grade]}-a` : `${grade} кл.`;
}

const STANDARD_SUBJECT_META: Record<
  string,
  {
    titleRo: string;
    shortRo: string;
    titleRu: string;
    shortRu: string;
    descRo: string;
    descRu: string;
  }
> = {
  istorie: {
    titleRo: 'Istorie',
    shortRo: 'Istorie',
    titleRu: 'История',
    shortRu: 'История',
    descRo: 'Structură pregătită pentru manualul și lecțiile tale.',
    descRu: 'Базовый предмет, готовый к подключению учебника и тем.',
  },
  limba_romana: {
    titleRo: 'Limba și literatura română',
    shortRo: 'Română',
    titleRu: 'Румынский язык и литература',
    shortRu: 'Румынский',
    descRo: 'Secțiune pentru lectură, înțelegerea textului și manuale încărcate.',
    descRu: 'Раздел для чтения, разбора текстов и загруженных учебников.',
  },
  matematica: {
    titleRo: 'Matematică',
    shortRo: 'Matematică',
    titleRu: 'Математика',
    shortRu: 'Матем.',
    descRo: 'Formule, exerciții pas cu pas și reguli din manual.',
    descRu: 'Формулы, пошаговые решения и правила из учебника.',
  },
  geografia: {
    titleRo: 'Geografie',
    shortRo: 'Geografie',
    titleRu: 'География',
    shortRu: 'Геогр.',
    descRo: 'Regiuni, hărți, climă și noțiuni din manual.',
    descRu: 'Регионы, карты, климат и понятия из учебника.',
  },
  biologia: {
    titleRo: 'Biologie',
    shortRo: 'Biologie',
    titleRu: 'Биология',
    shortRu: 'Биол.',
    descRo: 'Procese naturale, organisme și definiții din manual.',
    descRu: 'Природные процессы, организмы и термины из учебника.',
  },
  informatica: {
    titleRo: 'Informatică',
    shortRo: 'Informatică',
    titleRu: 'Информатика',
    shortRu: 'Информ.',
    descRo: 'Algoritmi, logică și concepte digitale din manual.',
    descRu: 'Алгоритмы, логика и цифровые понятия из учебника.',
  },
  fizica: {
    titleRo: 'Fizică',
    shortRo: 'Fizică',
    titleRu: 'Физика',
    shortRu: 'Физика',
    descRo: 'Legi, mărimi fizice și exemple din manual.',
    descRu: 'Законы, физические величины и примеры из учебника.',
  },
  chimia: {
    titleRo: 'Chimie',
    shortRo: 'Chimie',
    titleRu: 'Химия',
    shortRu: 'Химия',
    descRo: 'Substanțe, reacții și formule din manual.',
    descRu: 'Вещества, реакции и формулы из учебника.',
  },
  limba_engleza: {
    titleRo: 'Limba engleză',
    shortRo: 'Engleză',
    titleRu: 'Английский язык',
    shortRu: 'Англ.',
    descRo: 'Vocabular, gramatică și texte din manual.',
    descRu: 'Лексика, грамматика и тексты из учебника.',
  },
};

export function getSubjectTitle(
  subjectId: SubjectId,
  lang: UiLanguage,
  customTitle?: string,
): string {
  const meta = STANDARD_SUBJECT_META[subjectId];
  if (meta) return lang === 'ro' ? meta.titleRo : meta.titleRu;
  if (customTitle?.trim()) return customTitle.trim();
  return subjectId.replace(/^custom_/, '').replace(/_/g, ' ');
}

export function getSubjectShortTitle(
  subjectId: SubjectId,
  lang: UiLanguage,
  customTitle?: string,
): string {
  const meta = STANDARD_SUBJECT_META[subjectId];
  if (meta) return lang === 'ro' ? meta.shortRo : meta.shortRu;
  if (customTitle?.trim()) return customTitle.trim().slice(0, 18);
  return subjectId.replace(/^custom_/, '').replace(/_/g, ' ').slice(0, 18);
}

export function getSubjectDescription(
  subjectId: SubjectId,
  grade: GradeLevel,
  lang: UiLanguage,
): string {
  const g = formatGradeLabel(grade, lang);
  const meta = STANDARD_SUBJECT_META[subjectId];
  if (meta) {
    return `${g} · ${lang === 'ro' ? meta.descRo : meta.descRu}`;
  }
  return lang === 'ro'
    ? `${g} · Materie adăugată de părinte, pregătită pentru manual și fragmente.`
    : `${g} · Предмет, добавленный родителем, готов к загрузке учебника и тем.`;
}

export function getErrorCategoryLabel(category: string, lang: UiLanguage): string {
  const map: Record<string, { ro: string; ru: string }> = {
    chronology: { ro: 'Cronologie', ru: 'Хронология' },
    terminology: { ro: 'Termeni', ru: 'Термины' },
    comprehension: { ro: 'Înțelegere', ru: 'Понимание' },
    carelessness: { ro: 'Atenție', ru: 'Внимательность' },
    other: { ro: 'Altele', ru: 'Другое' },
  };
  return map[category]?.[lang] ?? category;
}

export function getSessionKindLabel(kind: string, lang: UiLanguage): string {
  const map: Record<string, { ro: string; ru: string }> = {
    lesson: { ro: 'Lecție', ru: 'Урок' },
    task: { ro: 'Sarcină', ru: 'Задание' },
    quiz: { ro: 'Test', ru: 'Тест' },
    review: { ro: 'Repetare', ru: 'Повторение' },
  };
  return map[kind]?.[lang] ?? kind;
}

export function getQuestionTypeLabel(type: string, lang: UiLanguage): string {
  const map: Record<string, { ro: string; ru: string }> = {
    multiple_choice: { ro: 'Alegere multiplă', ru: 'Выбор ответа' },
    true_false: { ro: 'Adevărat / Fals', ru: 'Верно / Неверно' },
    short_answer: { ro: 'Răspuns scurt', ru: 'Короткий ответ' },
  };
  return map[type]?.[lang] ?? type;
}

export function getStudentNavItems(
  lang: UiLanguage,
): Record<StudentTabId, { label: string; shortLabel: string }> {
  if (lang === 'ru') {
    return {
      home: { label: 'Главная', shortLabel: 'Главная' },
      tutor: { label: 'Уроки и вопросы', shortLabel: 'Уроки' },
      quizzes: { label: 'Тесты', shortLabel: 'Тесты' },
      errors: { label: 'Повторение ошибок', shortLabel: 'Ошибки' },
      progress: { label: 'Прогресс', shortLabel: 'Прогресс' },
    };
  }
  return {
    home: { label: 'Acasă', shortLabel: 'Acasă' },
    tutor: { label: 'Lecții și întrebări', shortLabel: 'Lecții' },
    quizzes: { label: 'Teste', shortLabel: 'Teste' },
    errors: { label: 'Repetarea greșelilor', shortLabel: 'Greșeli' },
    progress: { label: 'Progres', shortLabel: 'Progres' },
  };
}

export function getParentNavItems(
  lang: UiLanguage,
): Record<ParentSectionId, { label: string; shortLabel: string; subtitle: string }> {
  if (lang === 'ro') {
    return {
      overview: {
        label: 'Acasă',
        shortLabel: 'Acasă',
        subtitle: 'Rezumat bazat pe activitatea reală a elevului selectat, fără note fictive.',
      },
      textbook_base: {
        label: 'Manuale',
        shortLabel: 'Manuale',
        subtitle:
          'Fiecare manual este legat de un copil, o clasă și o limbă, păstrat în foldere separate cu arhivă și ștergere sigură.',
      },
      yearly_progress: {
        label: 'Progres pe ani',
        shortLabel: 'Pe ani',
        subtitle:
          'Istoric multianual pe ani școlari și clase: reușite, teme repetitive și comparație între ani.',
      },
      quizzes: {
        label: 'Teste',
        shortLabel: 'Teste',
        subtitle: 'Încercările reale de parcurgere a testelor (cu eticheta clasei).',
      },
      history: {
        label: 'Istoric',
        shortLabel: 'Istoric',
        subtitle: 'Jurnal cronologic al lecțiilor, testelor și repetărilor.',
      },
      problem_topics: {
        label: 'Erori și teme',
        shortLabel: 'Erori',
        subtitle: 'Răspunsurile greșite concrete și statisticile agregate pe teme și categorii.',
      },
      recommendations: {
        label: 'Sfaturi',
        shortLabel: 'Sfaturi',
        subtitle: 'Se formează doar după acumularea lecțiilor și testelor reale.',
      },
      settings: {
        label: 'Setări',
        shortLabel: 'Setări',
        subtitle: 'Profilurile elevilor (clasele V–XII), materiile, codurile PIN și modul de verificare.',
      },
    };
  }
  return {
    overview: {
      label: 'Главная',
      shortLabel: 'Главная',
      subtitle: 'Сводка по реальным занятиям выбранного ученика без вымышленных оценок.',
    },
    textbook_base: {
      label: 'Учебники',
      shortLabel: 'Учебники',
      subtitle:
        'Каждый учебник привязан к конкретному ребёнку, классу и языку — хранится отдельной книгой с архивом и безопасным удалением.',
    },
    yearly_progress: {
      label: 'Прогресс по годам',
      shortLabel: 'По годам',
      subtitle:
        'Многолетняя история по учебным годам и классам: успехи, повторяющиеся темы и сравнение классов.',
    },
    quizzes: {
      label: 'Тесты',
      shortLabel: 'Тесты',
      subtitle: 'Реальные попытки прохождения тестов (с сохранением метки класса).',
    },
    history: {
      label: 'История',
      shortLabel: 'История',
      subtitle: 'Хронологический журнал уроков, заданий, тестов и повторений.',
    },
    problem_topics: {
      label: 'Ошибки и темы',
      shortLabel: 'Ошибки',
      subtitle: 'Конкретные неверные ответы и агрегированная статистика по темам и категориям.',
    },
    recommendations: {
      label: 'Советы',
      shortLabel: 'Советы',
      subtitle: 'Формируются только после накопления реальных занятий и тестов.',
    },
    settings: {
      label: 'Настройки',
      shortLabel: 'Настройки',
      subtitle: 'Управление профилями учеников (5–12 классы), предметами, PIN-кодами и режимом проверки.',
    },
  };
}

export const UI_TEXT = {
  ru: {
    common: {
      cancel: 'Отмена',
      save: 'Сохранить',
      saveChanges: 'Сохранить изменения',
      delete: 'Удалить',
      back: 'Назад',
      continue: 'Продолжить',
      loading: 'Подождите...',
      off: 'Выключить',
      on: 'Включить',
      active: 'Активен',
      comingSoon: 'Скоро / Подготовка',
      parent: 'Родитель',
      parentCabinet: 'Кабинет родителя',
      switchProfile: 'Сменить профиль',
      toStudents: 'К ученикам',
      toStudentProfiles: 'К профилям учеников',
      grade: 'Класс',
      language: 'Язык',
      pinActive: 'PIN включён',
      noPin: 'Без PIN',
      testModeBannerStudent: 'Тест / Проверка · подсказки включены',
      testModeBannerParent: 'Тест / Проверка · активен в режиме ученика',
      testModeBannerEntry: 'Тест / Проверка · режим активен',
      langSwitchAria: 'Переключение языка интерфейса',
      modeSwitchAria: 'Переключение режима: ученик или родитель',
      studentMode: 'Ученик',
      parentMode: 'Родитель',
      rename: 'Переименовать',
      add: 'Добавить',
    },
    entry: {
      eyebrow: 'Классы 5–12 · Учебное пространство',
      heroTitle: 'Учись спокойно, в своём темпе.',
      heroDesc:
        'Выбери свой профиль, чтобы перейти к урокам, тестам и повторению ошибок. Все данные сохраняются на этом устройстве и при необходимости синхронизируются с Firestore.',
      istorieActive: 'История активна',
      romanaReady: 'Румынский язык готов к загрузке',
      cardTitle: 'Кто занимается сейчас?',
      cardDesc: 'Можно создать до {max} профилей учеников (5–12 классы).',
      addProfile: 'Добавить профиль',
      emptyProfiles: 'Профили учеников ещё не созданы.',
      newStudentName: 'Имя ученика',
      newStudentPlaceholder: 'Например: Ана или Михай',
      newStudentGrade: 'Класс',
      signInRequiredTitle: 'Войдите как родитель, чтобы начать',
      signInRequiredDesc:
        'Создание профилей учеников, загрузка учебников и сохранение прогресса доступны только в аккаунте родителя (Firebase Auth). Чтобы просто посмотреть интерфейс, откройте демо-режим.',
      signInParentBtn: 'Войти / Зарегистрироваться как родитель',
      demoViewBtn: 'Демо-просмотр (только чтение)',
      demoHint: 'Примеры 6 класса: Istorie и Limba și literatura română, без сохранения данных.',
    },
    pin: {
      parentTitle: 'Вход для родителя',
      parentDesc: 'Введите 4-значный PIN-код родителя.',
      studentTitle: 'Профиль · {name}',
      studentDesc: 'Введите 4-значный PIN-код.',
      invalid4: 'Нужно ввести ровно 4 цифры.',
      incorrectStudent: 'Неверный PIN-код.',
      incorrectParent: 'Неверный PIN-код.',
      cryptoUnavailable: 'Невозможно проверить PIN в этом браузере.',
      setupParentTitle: 'Локальный PIN родителя',
      setupStudentTitle: 'PIN для {name}',
      setupDesc: 'Введите 4 цифры для нового локального PIN-кода.',
      setupConfirm: 'Повторите 4 цифры для подтверждения.',
      mismatch: 'PIN-коды не совпадают.',
      saveError: 'Не удалось сохранить хеш PIN в текущем браузере.',
      forgotPin: 'Забыли PIN?',
      resetChildPinDesc: 'Введите новый 4-значный PIN без старого кода или отключите защиту ниже.',
      disablePinAction: 'Отключить PIN',
    },
    studentHome: {
      eyebrow: '{grade} · Личное пространство',
      greeting: 'Привет, {name}',
      subtitle: 'Здесь находятся текущий урок, твои предметы, тесты и список повторения.',
      continuationEyebrow: 'Продолжение урока',
      continuationResume: 'Продолжи последнюю сохранённую сессию.',
      readyTitle: 'Готово к первому вопросу',
      noLessonsTitle: 'Урок ещё не начат',
      readyDesc: 'Для {grade} загружено {count} чистых фрагментов учебника. Можно задавать вопросы и создавать тесты.',
      noLessonsDesc: 'Учебник для {grade} ещё не загружен. Как только фрагменты появятся, ты сможешь начать здесь.',
      continueBtn: 'Продолжить урок',
      openLessonsBtn: 'Открыть уроки',
      subjectsTitle: 'Предметы',
      allSubjects: 'Все предметы',
      cleanChunks: '{count} чистых фрагментов',
      enterSubject: 'Открыть предмет',
      quizzesTitle: 'Тесты',
      quizzesCompleted: '{count} завершено',
      errorsTitle: 'Повторение ошибок',
      errorsOpen: '{count} к повторению',
    },
    subjects: {
      eyebrow: '{grade} · Учебная программа',
      title: 'Предметы',
      subtitle: 'Выбери предмет. Отображаются учебники и чистые фрагменты, загруженные для {grade}.',
      connected: 'Активен · Учебник подключён',
      cleanAvailable: '{count} чистых фрагментов доступно',
      unitsLessons: '{units} разделов · {lessons} уроков',
      notConnected: 'Учебник для этого класса ещё не загружен',
      openLessons: 'Открыть уроки',
    },
    tutor: {
      eyebrow: '{subject} · {grade} · {count} чистых фрагментов',
      title: 'Уроки и вопросы',
      subtitle:
        'Задай вопрос по уроку. Ответы опираются строго на проверенные фрагменты учебника для {grade} с указанием страницы.',
      allTopics: 'Все темы',
      newQuestion: 'Новый вопрос',
      emptyMeta: 'База · 0 фрагментов для {grade}',
      emptyTitle: 'Для этого класса пока нет фрагментов',
      emptyDesc: 'Чтобы получать ответы по предмету {subject} ({grade}), добавь чистые фрагменты учебника в кабинете родителя.',
      seeSubjects: 'К предметам',
      startTitle: 'С какого вопроса начнём?',
      startDesc: 'Напиши год, понятие, имя или вопрос из урока. Ответ укажет точную страницу учебника.',
      searching: 'Ищу подходящие фрагменты учебника...',
      foundReady: 'Найдено релевантных фрагментов: {count} · можно сразу потренироваться',
      generateQuizBtn: 'Создать тест по теме',
      placeholderIstorie: 'Например: Объясни кратко причины события из учебника...',
      placeholderRomana: 'Например: Какова главная мысль текста?',
      askBtn: 'Спросить',
      recentSessions: 'Недавние сессии',
      noSessions: 'По этому предмету ещё нет сессий.',
      questionsCount: '{count} вопр.',
      sourcePrefix: 'Источник',
      notInBaseNoChunks:
        'В загруженной базе учебников для {subject} ({grade}) пока нет проверенных уроков. Попроси родителя добавить фрагменты.',
      notInBaseNoMatch:
        'Эта тема пока не найдена в загруженных фрагментах учебника ({subject}, {grade}). Я не выдумываю факты, которых нет в базе. Попробуй другие ключевые слова или выбери тему.',
    },
    quizzes: {
      eyebrow: 'Проверка · {subject} · {grade}',
      title: 'Тесты',
      subtitle:
        'Создай тест (5, 7 или 10 вопросов) строго по чистым фрагментам учебника: выбор ответа, верно/неверно и 1–2 коротких ответа.',
      emptyMeta: '0 фрагментов · 0 попыток',
      emptyTitle: 'Тесты пока недоступны',
      emptyDesc: 'Тесты можно создавать только после загрузки чистых фрагментов учебника для {grade}.',
      backToLessons: 'Назад к урокам',
      questionsOf: '{count} из {total} вопр.',
      questionsSimple: '{count} вопр.',
      chooseOtherChunks: 'Выбрать другие темы',
      yourResult: 'Твой результат',
      savedSynced: 'Результат сохранён и синхронизирован.',
      savedLocal: 'Результат сохранён локально.',
      retryBtn: 'Попробовать снова',
      addedToReview: 'Вопросов добавлено в раздел «Повторение ошибок»: {count}.',
      questionIndex: 'Вопрос {index}',
      correct: 'Верно',
      needsReview: 'Повторить',
      trueLabel: 'Верно',
      falseLabel: 'Неверно',
      shortPlaceholder: 'Напиши короткий ответ (1–5 слов или год)...',
      correctAnswerLabel: 'Правильный ответ:',
      checkAnswers: 'Проверить ответы',
      createTitle: 'Создать тест из учебника',
      createDesc:
        'Выбери тему или конкретную часть (выбрано частей: {selected} из 5) и число вопросов.',
      questionsLabel: 'Вопросов:',
      generating: 'Генерируется...',
      generateBtn: 'Создать тест ({count})',
      recentQuizzes: 'Недавние тесты',
      noQuizzes: 'По этому предмету ещё не создано ни одного теста.',
      resumeQuiz: 'пройти снова',
      recentAttempts: 'Последние попытки',
      noAnswer: 'Без ответа',
      insufficientFallback:
        'В выбранных фрагментах хватило фактов на {count} уникальных вопросов. Чтобы получить более длинный тест, добавь больше фрагментов темы.',
    },
    errors: {
      eyebrow: 'Закрепление · {grade}',
      title: 'Повторение ошибок',
      subtitle: 'Вопросы из тестов, к которым стоит спокойно вернуться, собираются здесь.',
      emptyMeta: '0 ошибок к повторению',
      emptyTitle: 'Ошибок для повторения нет',
      emptyDesc: 'После первых тестов сложные вопросы появятся в этом списке.',
      markReviewed: 'Отметить как разобранное',
    },
    progress: {
      eyebrow: 'Личная сводка · {grade}',
      title: 'Прогресс',
      subtitle: 'Только реальные данные из твоих занятий и тестов (история сохраняется при смене класса).',
      sessions: 'Сессии',
      timeStudied: 'Время учёбы',
      quizzesDone: 'Тесты завершены',
      avgAccuracy: 'Средняя точность',
      noQuizResults: 'Пока нет результатов тестов по предмету {subject}.',
      accuracyValue: 'Средняя точность: {percent}%.',
      pointsToReview: '{count} к повторению',
      sessionsCount: '{count} сессий',
      emptyMeta: 'История пуста',
      emptyTitle: 'Твоя активность появится здесь',
      emptyDesc: 'Когда начнётся первый урок или завершится первый тест, здесь сохранится реальный прогресс.',
    },
    parent: {
      eyebrow: 'Кабинет родителя',
      sessions: 'Занятий',
      studyTime: 'Время занятий',
      quizzesDone: 'Тестов пройдено',
      avgAccuracy: 'Средняя точность',
      noProfilesMeta: 'Профили учеников: 0',
      noProfilesTitle: 'Сначала создайте профиль ученика',
      noProfilesDesc: 'Перейдите в раздел «Настройки», чтобы добавить 1–2 учеников (5–12 классы) и при желании задать PIN-коды.',
      noDataTitle: 'Данных о занятиях пока нет',
      noDataDesc: 'Учебники, оценки и статистика не подставляются заранее. Как только ученик задаст вопрос или пройдёт тест, здесь появится реальная картина.',
      recentTests: 'Последние тесты',
      noTestsYet: 'Завершённых тестов пока нет.',
      weakTopics: 'Слабые темы и ошибки',
      noErrorsYet: 'Открытых ошибок пока не зафиксировано.',
      errShort: 'ош.',
      unitsLessons: 'Разделов / уроков:',
      cleanChunks: 'Чистых фрагментов:',
      quizzesLabel: 'Тестов:',
      accuracyLabel: 'Точность:',
      minUnit: 'мин',
      emptyQuizzesMeta: '0 попыток',
      emptyQuizzesTitle: 'Результаты тестов появятся здесь',
      emptyQuizzesDesc: 'Сейчас нет ни одного завершённого теста. Тестовые задания и баллы не выдумываются.',
      emptyHistoryMeta: '0 записей',
      emptyHistoryTitle: 'История занятий пуста',
      emptyHistoryDesc: 'После подключения учебника и начала уроков здесь отобразится время и состав каждой сессии.',
      emptyTopicsMeta: '0 проблемных тем',
      emptyTopicsTitle: 'Проблемных тем пока не зафиксировано',
      emptyTopicsDesc: 'Раздел заполняется автоматически, когда в тестах появляются неразобранные ошибки.',
      unresolvedCount: 'Неразобранных ошибок: {count}',
      recentErrorsHeading: 'Недавние ошибки ученика',
      emptyRecurringMeta: '0 повторяющихся групп',
      emptyRecurringTitle: 'Повторяющихся ошибок пока нет',
      emptyRecurringDesc: 'Когда ученик допустит несколько однотипных ошибок по одной теме, здесь появится группировка.',
      categoryLabel: 'Категория:',
      totalLabel: 'Всего:',
      openLabel: 'Открыто:',
      emptyRecMeta: 'Ожидание реальной истории',
      emptyRecTitle: 'Рекомендации пока не сформированы',
      emptyRecDesc: 'Советы родителям формируются только на основе реальных занятий и результатов тестов.',
      studentPrefix: 'Ученик:',
    },
    reviewNotes: {
      title: 'Заметки проверки',
      subtitle:
        'Фиксируйте замечания по румынскому языку и истории, копируйте или выгружайте список проблемных тем и вопросов из тестов.',
      copied: 'Скопировано',
      copyBtn: 'Копировать сводку',
      downloadBtn: 'Скачать .txt',
      general: 'Общее',
      placeholder: 'Например: перепроверить диакритики на стр. 24 или добавить фрагмент темы...',
      addBtn: 'Добавить',
      savedNotice: 'Заметка сохранена локально.',
      copiedNotice: 'Сводка скопирована в буфер обмена.',
      copyFailNotice: 'Не удалось скопировать. Используйте кнопку «Скачать .txt».',
      downloadNotice: 'Файл сводки (.txt) скачан.',
      empty: 'Заметок пока нет. Здесь удобно хранить пометки при проверке ответов и тестов.',
      deleteAria: 'Удалить заметку',
    },
    settings: {
      cloudTitle: 'Firebase Auth и Firestore',
      envMissing:
        'Переменные окружения VITE_FIREBASE_* не заданы — приложение работает локально через localStorage.',
      missingKeys: 'Отсутствуют:',
      projectConnected:
        'Проект подключён ({projectId}). Войдите через Email/Password для синхронизации профилей и прогресса в Firestore.',
      account: 'Аккаунт:',
      project: 'Проект:',
      emailVerified: 'Email подтверждён (синхронизация активна)',
      emailNotVerified: 'Email не подтверждён (запись в Firestore заблокирована правилами)',
      signInBtn: 'Войти (Email / Password)',
      syncBtn: 'Синхронизировать',
      signOutBtn: 'Выйти',
      verifyBanner:
        'Подтвердите email по ссылке из письма, чтобы Security Rules разрешили запись профилей и настроек в Firestore.',
      checkStatus: 'Проверить статус',
      resendEmail: 'Отправить снова',
      testModeTitle: 'Режим «Тест / Проверка»',
      testModeDesc:
        'Когда режим включён, в интерфейсе ученика появляются дополнительные пояснения для проверки. Также переключается долгим нажатием на логотип «EduMentor AI».',
      testModeOn: 'Включён · Выключить',
      testModeOff: 'Выключен · Включить',
      profilesTitle: 'Профили учеников (5–12 классы)',
      profilesDesc:
        'Поддерживается до {max} учеников. Можно менять класс при переходе в следующий — старая история сохраняется с меткой класса. В Firestore хранятся только соль и хеш SHA-256 PIN-кода.',
      noProfiles: 'Пока не добавлен ни один профиль.',
      studentNamePlaceholder: 'Имя ученика',
      newStudentPlaceholder: 'Имя ученика (например, Mihai или Ana)',
      pinSet: 'PIN установлен (SHA-256)',
      changePin: 'Сбросить / изменить PIN',
      setPin: 'Задать PIN',
      removePin: 'Отключить PIN',
      addStudentBtn: 'Добавить ученика',
      parentPinTitle: 'PIN-код кабинета родителя',
      parentPinOn: 'Защита кабинета включена. В localStorage и Firestore хранится только соль и хеш SHA-256. Если забудете PIN, его можно сбросить через повторный вход.',
      parentPinOff: 'Дополнительная блокировка кабинета родителя не задана.',
      parentPinChange: 'Изменить PIN',
      parentPinSet: 'Установить PIN',
      parentPinDisable: 'Отключить PIN',
      resetTitle: 'Локальный кэш и черновики',
      resetDesc:
        'Очищает локальные черновики тестов, импорта и кэш (localStorage / sessionStorage), не выходя из аккаунта родителя. После очистки реальные данные подтягиваются из Firestore, а удалённые тестовые профили не восстанавливаются.',
      confirmReset: 'Очистить кэш и черновики',
      resetBtn: 'Очистить локальный кэш / черновики',
      resetDoneNotice:
        'Локальный кэш и черновики очищены. Вы остаётесь в аккаунте родителя.',
      resetAndSignOutBtn: 'Выйти и сбросить всё',
      resetAndSignOutConfirm: 'Подтвердить выход и сброс',
      resetAndSignOutWarn:
        'Выход из аккаунта и удаление всех локальных настроек (включая PIN и язык интерфейса) на этом устройстве. Облачные данные Firestore не удаляются.',
      deleteProfileBtn: 'Удалить профиль',
      deleteProfileModalTitle: 'Удалить профиль ученика?',
      deleteProfileCloudDesc:
        'Профиль и все связанные с ним данные в Firestore (прогресс, сессии, попытки тестов, ошибки) будут удалены пакетом без возможности восстановления.',
      deleteProfileLocalDesc:
        'Профиль и все локально сохранённые сессии, тесты и ошибки этого ученика будут удалены без возможности восстановления.',
      deleteProfileTextbooksNote:
        'Учебники и фрагменты учебников (textbooks / textbookChunks) привязаны к аккаунту родителя и являются общими для всех детей — при удалении одного ученика они сохраняются. Удалить учебник можно отдельно в разделе «Учебная база».',
      deleteProfileTypeNameLabel: 'Для подтверждения введите имя ученика: «{name}»',
      deleteProfileAcknowledge:
        'Понимаю, что безвозвратно удалятся профиль, прогресс, тесты, сессии и ошибки этого ребёнка.',
      deleteProfileConfirmBtn: 'Удалить навсегда',
      deleteProfileDeleting: 'Удаление...',
      deleteProfileSuccessCloud:
        'Профиль «{name}» и связанные записи ({count}) удалены из Firestore и локального кэша.',
      deleteProfileSuccessLocal: 'Профиль «{name}» и локальная история удалены.',
      deleteProfileErrorCloud:
        'Не удалось удалить профиль из Firestore. Проверьте интернет, подтверждение email и правила безопасности.',
      uiLangTitle: 'Язык интерфейса',
      uiLangDesc: 'Переключает все меню, кнопки, подсказки и ответы AI-репетитора между русским и румынским.',
      uiLangManagedInHeader: 'Язык интерфейса управляется переключателем RU / RO в шапке.',
      activeSubjectsLabel: 'Активные предметы ученика:',
      activeSubjectsMinHint: 'Должен оставаться хотя бы 1 активный предмет.',
      customSubjectsTitle: 'Свои предметы',
      customSubjectsDesc:
        'Добавьте любой школьный предмет с названием на русском и румынском (например, Литература, Обществознание, Музыка). Он сразу появится в профилях детей и в учебниках.',
      customSubjectRuPlaceholder: 'Название на русском (напр. Литература)',
      customSubjectRoPlaceholder: 'Denumire în română (ex. Literatură)',
      customSubjectAddBtn: 'Добавить предмет',
      customSubjectAdded: 'Предмет «{name}» добавлен и доступен для выбора.',
      customSubjectRemoved: 'Свой предмет удалён.',
      customSubjectEmpty: 'Своих предметов пока нет. Можно выбрать из 9 стандартных или добавить свой.',
    },
    textbookManager: {
      storageCloud:
        'Хранение: Firestore (коллекции textbooks и textbookChunks) + локальный кэш. Оригинальные PDF остаются в браузере.',
      storageLocal:
        'Хранение: локально в браузере (localStorage). После подключения VITE_FIREBASE_*, входа родителя и подтверждения email фрагменты записываются в Firestore.',
      refreshCloud: 'Обновить из Firestore',
      gradeFilter: 'Класс учебника:',
      allGrades: 'Все классы',
      activeSubject: 'Активный предмет',
      readyToUpload: 'Готов к загрузке',
      dropHint: 'Перетащите PDF прямо на карточку или нажмите «Загрузить PDF».',
      chunksCount: '{count} фрагментов',
      uploadPdf: 'Загрузить PDF',
      tabImport: 'Импорт PDF / текста',
      tabChunks: 'Темы и поиск ({count})',
      tabMetadata: 'Метаданные',
    },
    textbookMeta: {
      editTitle: 'Редактировать метаданные учебника',
      addTitle: 'Добавить метаданные учебника',
      desc: 'Заполните данные реального печатного или PDF-учебника. Оригинальный PDF не загружается — в коллекцию textbooks сохраняются только эти поля.',
      titleLabel: 'Название учебника *',
      titlePlaceholder: 'Например, название с обложки вашего учебника',
      authorsLabel: 'Авторы',
      authorsPlaceholder: 'Укажите авторов с титульной страницы',
      publisherLabel: 'Издательство',
      publisherPlaceholder: 'Название издательства',
      yearLabel: 'Год издания *',
      gradeLabel: 'Класс *',
      langLabel: 'Язык учебника *',
      saveCreate: 'Сохранить учебник',
      saving: 'Сохранение...',
      errTitle: 'Укажите реальное название учебника.',
      errYear: 'Укажите год издания в диапазоне {min}–{max}.',
    },
    bulkChunks: {
      fixAll: 'Исправить все',
      fixing: 'Исправление {current} из {total}...',
      cancelFix: 'Отменить',
      acceptAll: 'Принять все',
      accepting: 'Сохранение...',
      progressTitle: 'Очистка и восстановление диакритик: {current} / {total}',
      doneAll: 'Исправлено фрагментов: {count}. Проверьте результат или нажмите «Принять все».',
      doneWithFallback:
        'Исправлено фрагментов: {count} (ИИ-восстановление диакритик: {ai}, базовая чистка: {local}). Проверьте текст перед сохранением.',
      doneCancelled:
        'Пакетная очистка отменена. Обработано фрагментов: {done} из {total}.',
      acceptBlocked:
        'Сохранено чистых фрагментов: {saved}. Оставлено на ручную проверку (есть битые символы): {remaining}.',
      acceptAllDone: 'Принято и сохранено фрагментов: {count}.',
      acceptNoneClean:
        'Среди выбранных фрагментов ещё остались битые символы. Нажмите «Исправить все» или поправьте их вручную.',
      fixHint: 'Пакетная очистка убирает квадратики, склейки и восстанавливает ă, â, î, ș, ț. Любой фрагмент можно затем доправить вручную.',
      acceptFlagged: 'Принять все ({count})',
      fixFlagged: 'Исправить все ({count})',
      selectedScope: 'выбранные',
      flaggedScope: 'требующие проверки',
      updatedCount: 'Обновлено и принято фрагментов: {count}.',
    },
    demo: {
      bannerStudent:
        'Демо-режим (только чтение) · Данные не сохраняются. Войдите как родитель, чтобы работать со своими детьми.',
      bannerParent:
        'Демо-кабинет (только чтение) · Импорт PDF, изменение профилей, классов и PIN заблокированы. Данные не сохраняются.',
      signInBtn: 'Войти как родитель',
      exitDemo: 'Выйти из демо',
      readOnlyNotice: 'Только чтение · в демо-режиме изменения и сохранение отключены.',
      tutorDisabledHint:
        'В демо-режиме отправка новых вопросов отключена. Войдите как родитель, чтобы загрузить свои учебники.',
      quizNotSaved:
        'Демо-просмотр: результат проверен локально и никуда не сохраняется.',
      quizGenerateDisabled:
        'В демо-режиме генерация новых тестов отключена. Вы можете пройти готовый пример теста ниже.',
      errorResolveDisabled: 'Недоступно в демо-режиме (только чтение)',
      settingsBannerTitle: 'Демо-режим: все действия записи заблокированы',
      settingsBannerDesc:
        'Вы просматриваете безопасный пример для 6 класса. Создание учеников, смена класса, загрузка PDF, смена PIN и сохранение прогресса недоступны без входа родителя.',
      pdfBlockedTitle: 'Импорт и редактирование заблокированы в демо-режиме',
      pdfBlockedDesc:
        'Ниже показаны учебные примеры 6 класса (Istorie и Limba și literatura română). Войдите или зарегистрируйтесь как родитель, чтобы загружать свои PDF и редактировать фрагменты.',
      notesReadOnly: 'В демо-режиме добавление и удаление заметок отключены.',
    },
    draftImport: {
      title: 'Импортировать локальный черновик в мой аккаунт?',
      desc: 'В памяти этого браузера обнаружены старые локальные данные без привязки к аккаунту: учеников — {profiles}, учебников — {textbooks}, фрагментов — {chunks}. Они не привязываются автоматически.',
      verifyFirst:
        'Сначала подтвердите ваш email, чтобы правила Firestore разрешили запись черновика в ваш аккаунт.',
      importBtn: 'Импортировать в мой аккаунт',
      importing: 'Перенос...',
      discardBtn: 'Удалить черновик',
      laterBtn: 'Позже',
      importedOk:
        'Черновик перенесён в ваш аккаунт (учеников: {profiles}, учебников: {textbooks}, фрагментов: {chunks}).',
      importedSkipped:
        ' Перенесено с ограничением до 2 профилей (пропущено: {skipped}).',
      discardedOk: 'Старый локальный черновик удалён из браузера.',
      importError:
        'Не удалось импортировать черновик в Firestore. Проверьте подтверждение email, интернет и правила безопасности.',
    },
  },
  ro: {
    common: {
      cancel: 'Renunță',
      save: 'Salvează',
      saveChanges: 'Salvează modificările',
      delete: 'Șterge',
      back: 'Înapoi',
      continue: 'Continuă',
      loading: 'Așteaptă...',
      off: 'Oprește',
      on: 'Pornește',
      active: 'Activ',
      comingSoon: 'În curând / Pregătire',
      parent: 'Părinte',
      parentCabinet: 'Cabinetul părintelui',
      switchProfile: 'Schimbă profilul',
      toStudents: 'La elevi',
      toStudentProfiles: 'La profilurile elevilor',
      grade: 'Clasă',
      language: 'Limbă',
      pinActive: 'PIN activ',
      noPin: 'Fără PIN',
      testModeBannerStudent: 'Test / Verificare · indicii active',
      testModeBannerParent: 'Test / Verificare · activ în modul elev',
      testModeBannerEntry: 'Test / Verificare · mod activ',
      langSwitchAria: 'Schimbă limba interfeței',
      modeSwitchAria: 'Comutare mod: elev sau părinte',
      studentMode: 'Elev',
      parentMode: 'Părinte',
      rename: 'Redenumește',
      add: 'Adaugă',
    },
    entry: {
      eyebrow: 'Clasele V–XII · Spațiu de studiu',
      heroTitle: 'Învață liniștit, în ritmul tău.',
      heroDesc:
        'Alege profilul tău pentru a intra la lecții, teste și repetarea greșelilor. Toate datele rămân salvate pe acest dispozitiv și se sincronizează opțional cu Firestore.',
      istorieActive: 'Istorie activă',
      romanaReady: 'Limba română pregătită',
      cardTitle: 'Cine studiază acum?',
      cardDesc: 'Poți crea până la {max} profiluri de elevi (clasele V–XII).',
      addProfile: 'Adaugă profil',
      emptyProfiles: 'Niciun profil creat încă.',
      newStudentName: 'Numele elevului',
      newStudentPlaceholder: 'Ex: Ana sau Mihai',
      newStudentGrade: 'Clasa',
      signInRequiredTitle: 'Autentifică-te ca părinte pentru a începe',
      signInRequiredDesc:
        'Crearea profilurilor de elevi, încărcarea manualelor și salvarea progresului sunt disponibile doar în contul părintelui (Firebase Auth). Pentru o previzualizare rapidă, deschide modul demo.',
      signInParentBtn: 'Autentificare / Înregistrare părinte',
      demoViewBtn: 'Vizualizare demo (doar citire)',
      demoHint: 'Exemple clasa a VI-a: Istorie și Limba și literatura română, fără salvare de date.',
    },
    pin: {
      parentTitle: 'Acces părinte',
      parentDesc: 'Introdu codul PIN din 4 cifre al părintelui.',
      studentTitle: 'Profil · {name}',
      studentDesc: 'Introdu codul PIN din 4 cifre.',
      invalid4: 'Introdu exact 4 cifre.',
      incorrectStudent: 'Cod PIN incorect.',
      incorrectParent: 'Cod PIN incorect.',
      cryptoUnavailable: 'Nu se poate verifica codul PIN în acest browser.',
      setupParentTitle: 'PIN local părinte',
      setupStudentTitle: 'PIN pentru {name}',
      setupDesc: 'Introdu 4 cifre pentru noul cod PIN local.',
      setupConfirm: 'Repetă cele 4 cifre pentru confirmare.',
      mismatch: 'Codurile PIN nu coincid.',
      saveError: 'Nu s-a putut salva hash-ul PIN în acest browser.',
      forgotPin: 'Ai uitat PIN-ul?',
      resetChildPinDesc: 'Introdu un nou PIN din 4 cifre fără codul vechi sau dezactivează blocarea mai jos.',
      disablePinAction: 'Dezactivează PIN',
    },
    studentHome: {
      eyebrow: '{grade} · Spațiu personal',
      greeting: 'Salut, {name}',
      subtitle: 'Aici găsești lecția curentă, materiile tale, testele și lista de repetare.',
      continuationEyebrow: 'Continuarea lecției',
      continuationResume: 'Reia ultima sesiune salvată.',
      readyTitle: 'Gata pentru prima întrebare',
      noLessonsTitle: 'Nicio lecție începută încă',
      readyDesc: 'Pentru {grade} sunt încărcate {count} fragmente curate din manual. Poți pune întrebări și genera teste.',
      noLessonsDesc: 'Manualul pentru {grade} nu este încă încărcat. Când fragmentele vor fi disponibile, vei putea începe de aici.',
      continueBtn: 'Continuă lecția',
      openLessonsBtn: 'Deschide lecțiile',
      subjectsTitle: 'Materii',
      allSubjects: 'Toate materiile',
      cleanChunks: '{count} fragmente curate',
      enterSubject: 'Intră la materie',
      quizzesTitle: 'Teste',
      quizzesCompleted: '{count} finalizate',
      errorsTitle: 'Repetarea greșelilor',
      errorsOpen: '{count} de revăzut',
    },
    subjects: {
      eyebrow: '{grade} · Programa de studiu',
      title: 'Materii',
      subtitle: 'Alege materia. Sunt afișate manualele și fragmentele curate încărcate pentru {grade}.',
      connected: 'Activ · Manual conectat',
      cleanAvailable: '{count} fragmente curate disponibile',
      unitsLessons: '{units} unități · {lessons} lecții',
      notConnected: 'Manualul pentru această clasă nu este încă încărcat',
      openLessons: 'Deschide lecțiile',
    },
    tutor: {
      eyebrow: '{subject} · {grade} · {count} fragmente curate',
      title: 'Lecții și întrebări',
      subtitle:
        'Pune o întrebare din lecție. Răspunsurile se bazează strict pe fragmentele verificate pentru {grade}, cu indicarea paginii.',
      allTopics: 'Toate temele',
      newQuestion: 'Întrebare nouă',
      emptyMeta: 'Bază · 0 fragmente pentru {grade}',
      emptyTitle: 'Încă nu există fragmente pentru această clasă',
      emptyDesc: 'Pentru a primi răspunsuri la {subject} ({grade}), adaugă fragmente curate în cabinetul părintelui.',
      seeSubjects: 'Vezi materiile',
      startTitle: 'Cu ce întrebare începem?',
      startDesc: 'Scrie un an, un concept, o personalitate sau o întrebare din lecție. Răspunsul va cita direct pagina din manual.',
      searching: 'Caut în fragmentele manualului...',
      foundReady: '{count} fragmente relevante găsite · poți exersa imediat',
      generateQuizBtn: 'Generează un test din temă',
      placeholderIstorie: 'Ex.: Explică pe scurt cauzele evenimentului din manual...',
      placeholderRomana: 'Ex.: Care este ideea principală a textului?',
      askBtn: 'Întreabă',
      recentSessions: 'Sesiuni recente',
      noSessions: 'Nu ai început încă nicio sesiune la această materie.',
      questionsCount: '{count} întrebări',
      sourcePrefix: 'Sursă',
      notInBaseNoChunks:
        'În baza de manuale încărcată pentru {subject} ({grade}) nu există încă lecții verificate. Cere părintelui să adauge fragmente.',
      notInBaseNoMatch:
        'Nu am găsit această temă în fragmentele încărcate din manual ({subject}, {grade}). Nu inventez informații care lipsesc din manual. Încearcă alte cuvinte-cheie sau alege o temă.',
    },
    quizzes: {
      eyebrow: 'Verificare · {subject} · {grade}',
      title: 'Teste',
      subtitle:
        'Generează un test (5, 7 sau 10 întrebări) strict din fragmentele curate ale manualului: alegere multiplă, adevărat/fals și 1–2 răspunsuri scurte.',
      emptyMeta: '0 fragmente disponibile · 0 încercări înregistrate',
      emptyTitle: 'Niciun test disponibil momentan',
      emptyDesc: 'Testele pot fi generate doar după ce fragmente curate din manual sunt încărcate pentru {grade}.',
      backToLessons: 'Înapoi la lecții',
      questionsOf: '{count} din {total} întrebări',
      questionsSimple: '{count} întrebări',
      chooseOtherChunks: 'Alege alte teme',
      yourResult: 'Rezultatul tău',
      savedSynced: 'Rezultatul a fost salvat și sincronizat.',
      savedLocal: 'Rezultatul a fost salvat local.',
      retryBtn: 'Încearcă din nou',
      addedToReview: '{count} întrebări au fost adăugate în secțiunea „Repetarea greșelilor”.',
      questionIndex: 'Întrebarea {index}',
      correct: 'Corect',
      needsReview: 'De revăzut',
      trueLabel: 'Adevărat',
      falseLabel: 'Fals',
      shortPlaceholder: 'Scrie un răspuns scurt (1–5 cuvinte sau un an)...',
      correctAnswerLabel: 'Răspuns corect:',
      checkAnswers: 'Verifică răspunsurile',
      createTitle: 'Creează un test din manual',
      createDesc:
        'Alege tema sau partea dorită (părți selectate: {selected} din 5) și numărul de întrebări.',
      questionsLabel: 'Întrebări:',
      generating: 'Se generează...',
      generateBtn: 'Generează test ({count})',
      recentQuizzes: 'Teste recente',
      noQuizzes: 'Nu ai generat încă niciun test la această materie.',
      resumeQuiz: 'reia testul',
      recentAttempts: 'Ultimele încercări',
      noAnswer: 'Fără răspuns',
      insufficientFallback:
        'În fragmentele selectate au fost suficiente fapte pentru {count} întrebări distincte. Pentru un test mai lung, adaugă mai multe fragmente la această temă.',
    },
    errors: {
      eyebrow: 'Consolidare · {grade}',
      title: 'Repetarea greșelilor',
      subtitle: 'Întrebările la care vei dori să revii după teste se adună aici, pentru o repetare liniștită.',
      emptyMeta: '0 greșeli de revăzut',
      emptyTitle: 'Nu există greșeli de repetat',
      emptyDesc: 'După primele teste din manual, punctele care necesită atenție vor apărea aici.',
      markReviewed: 'Marchează ca revăzut',
    },
    progress: {
      eyebrow: 'Rezumat personal · {grade}',
      title: 'Progres',
      subtitle: 'Aici vezi doar date reale din sesiunile tale (istoricul se păstrează la schimbarea clasei).',
      sessions: 'Sesiuni',
      timeStudied: 'Timp studiat',
      quizzesDone: 'Teste finalizate',
      avgAccuracy: 'Acuratețe medie',
      noQuizResults: 'Încă nu există rezultate la teste pentru {subject}.',
      accuracyValue: 'Acuratețe medie calculată: {percent}%.',
      pointsToReview: '{count} puncte de revăzut',
      sessionsCount: '{count} sesiuni',
      emptyMeta: 'Istoric local gol',
      emptyTitle: 'Activitatea ta va apărea aici',
      emptyDesc: 'Când vei începe prima lecție sau vei finaliza primul test, acest ecran va păstra evoluția ta reală.',
    },
    parent: {
      eyebrow: 'Cabinetul părintelui',
      sessions: 'Sesiuni',
      studyTime: 'Timp studiat',
      quizzesDone: 'Teste finalizate',
      avgAccuracy: 'Acuratețe medie',
      noProfilesMeta: 'Profiluri elevi: 0',
      noProfilesTitle: 'Creează mai întâi un profil de elev',
      noProfilesDesc: 'Mergi la „Setări” pentru a adăuga 1–2 elevi (clasele V–XII) și opțional coduri PIN.',
      noDataTitle: 'Încă nu există date despre lecții',
      noDataDesc: 'Manualele, notele și statisticile nu sunt simulate. De îndată ce elevul pune o întrebare sau rezolvă un test, datele apar aici.',
      recentTests: 'Ultimele teste',
      noTestsYet: 'Încă nu există teste finalizate.',
      weakTopics: 'Teme dificile și greșeli',
      noErrorsYet: 'Nu au fost înregistrate greșeli deschise.',
      errShort: 'gr.',
      unitsLessons: 'Unități / lecții:',
      cleanChunks: 'Fragmente curate:',
      quizzesLabel: 'Teste:',
      accuracyLabel: 'Acuratețe:',
      minUnit: 'min',
      emptyQuizzesMeta: '0 încercări',
      emptyQuizzesTitle: 'Rezultatele testelor vor apărea aici',
      emptyQuizzesDesc: 'Nu există încă niciun test finalizat. Întrebările și punctajele nu sunt inventate.',
      emptyHistoryMeta: '0 înregistrări',
      emptyHistoryTitle: 'Istoricul sesiunilor este gol',
      emptyHistoryDesc: 'După conectarea manualului și începerea lecțiilor, aici apar durata și tipul fiecărei sesiuni.',
      emptyTopicsMeta: '0 teme dificile',
      emptyTopicsTitle: 'Nu au fost înregistrate teme dificile',
      emptyTopicsDesc: 'Secțiunea se completează automat atunci când apar greșeli nerezolvate în teste.',
      unresolvedCount: 'Greșeli nerezolvate: {count}',
      recentErrorsHeading: 'Greșeli recente ale elevului',
      emptyRecurringMeta: '0 grupuri repetate',
      emptyRecurringTitle: 'Nu există încă greșeli repetate',
      emptyRecurringDesc: 'Când elevul face mai multe greșeli similare la aceeași temă, acestea sunt grupate aici.',
      categoryLabel: 'Categorie:',
      totalLabel: 'Total:',
      openLabel: 'Deschise:',
      emptyRecMeta: 'Se așteaptă istoric real',
      emptyRecTitle: 'Recomandările nu au fost încă generate',
      emptyRecDesc: 'Sfaturile pentru părinți se bazează doar pe lecțiile și rezultatele reale ale testelor.',
      studentPrefix: 'Elev:',
    },
    reviewNotes: {
      title: 'Note de verificare',
      subtitle:
        'Notează observații pentru limba română și istorie, copiază sau descarcă lista temelor dificile și a întrebărilor greșite.',
      copied: 'Copiat',
      copyBtn: 'Copiază rezumatul',
      downloadBtn: 'Descarcă .txt',
      general: 'General',
      placeholder: 'Ex.: verifică diacriticele de la pag. 24 sau adaugă fragmente noi...',
      addBtn: 'Adaugă',
      savedNotice: 'Nota a fost salvată local.',
      copiedNotice: 'Rezumatul a fost copiat în clipboard.',
      copyFailNotice: 'Nu s-a putut copia. Folosește butonul „Descarcă .txt”.',
      downloadNotice: 'Fișierul rezumat (.txt) a fost descărcat.',
      empty: 'Încă nu există note. Aici poți păstra observațiile tale la verificarea testelor.',
      deleteAria: 'Șterge nota',
    },
    settings: {
      cloudTitle: 'Firebase Auth și Firestore',
      envMissing:
        'Variabilele de mediu VITE_FIREBASE_* nu sunt configurate — aplicația funcționează local în localStorage.',
      missingKeys: 'Lipsesc:',
      projectConnected:
        'Proiect conectat ({projectId}). Autentifică-te cu Email/Password pentru sincronizarea în Firestore.',
      account: 'Cont:',
      project: 'Proiect:',
      emailVerified: 'Email confirmat (sincronizare activă)',
      emailNotVerified: 'Email neconfirmat (scrierea în Firestore este blocată de reguli)',
      signInBtn: 'Autentificare (Email / Password)',
      syncBtn: 'Sincronizează',
      signOutBtn: 'Deconectare',
      verifyBanner:
        'Confirmă adresa de email din mesajul primit pentru ca Security Rules să permită salvarea în Firestore.',
      checkStatus: 'Verifică starea',
      resendEmail: 'Retrimite emailul',
      testModeTitle: 'Modul „Test / Verificare”',
      testModeDesc:
        'Când modul este activ, în interfața elevului apar explicații suplimentare pentru testare. Poate fi comutat și prin apăsare lungă pe sigla „EduMentor AI”.',
      testModeOn: 'Activ · Oprește',
      testModeOff: 'Oprit · Pornește',
      profilesTitle: 'Profilurile elevilor (clasele V–XII)',
      profilesDesc:
        'Sunt acceptați până la {max} elevi. Clasa poate fi schimbată oricând la trecerea în anul următor — istoricul vechi se păstrează cu eticheta clasei. În Firestore se salvează doar sarea și hash-ul SHA-256 al codului PIN.',
      noProfiles: 'Încă nu a fost adăugat niciun profil.',
      studentNamePlaceholder: 'Numele elevului',
      newStudentPlaceholder: 'Numele elevului (ex.: Mihai sau Ana)',
      pinSet: 'PIN setat (SHA-256)',
      changePin: 'Resetează / schimbă PIN',
      setPin: 'Setează PIN',
      removePin: 'Dezactivează PIN',
      addStudentBtn: 'Adaugă elev',
      parentPinTitle: 'Cod PIN pentru cabinetul părintelui',
      parentPinOn: 'Blocarea cabinetului este activă. În localStorage și Firestore se salvează doar sarea și hash-ul SHA-256. Dacă îl uiți, îl poți reseta prin re-autentificare.',
      parentPinOff: 'Nu este setată o blocare suplimentară pentru cabinetul părintelui.',
      parentPinChange: 'Modifică PIN',
      parentPinSet: 'Setează PIN',
      parentPinDisable: 'Dezactivează PIN',
      resetTitle: 'Cache local și ciorne',
      resetDesc:
        'Șterge doar ciornele locale de teste/import și cache-ul (localStorage / sessionStorage), fără a te deconecta din contul de părinte. Datele reale se încarcă din Firestore, iar profilurile șterse nu sunt restaurate.',
      confirmReset: 'Șterge cache-ul și ciornele',
      resetBtn: 'Șterge cache local / ciorne',
      resetDoneNotice:
        'Cache-ul local și ciornele au fost șterse. Rămâi autentificat în contul de părinte.',
      resetAndSignOutBtn: 'Ieși și resetează tot',
      resetAndSignOutConfirm: 'Confirmă ieșirea și resetarea',
      resetAndSignOutWarn:
        'Deconectează contul și șterge toate setările locale (inclusiv codul PIN și limba) de pe acest dispozitiv. Documentele din Firestore nu sunt șterse.',
      deleteProfileBtn: 'Șterge profilul',
      deleteProfileModalTitle: 'Ștergi profilul elevului?',
      deleteProfileCloudDesc:
        'Profilul și toate datele asociate din Firestore (progres, sesiuni, teste, greșeli) vor fi șterse definitiv.',
      deleteProfileLocalDesc:
        'Profilul și toate sesiunile, testele și greșelile salvate local pentru acest elev vor fi șterse definitiv.',
      deleteProfileTextbooksNote:
        'Manualele și fragmentele (textbooks / textbookChunks) aparțin contului de părinte și sunt comune tuturor copiilor — nu se șterg automat la eliminarea unui elev. Le poți șterge separat din „Baza de manuale”.',
      deleteProfileTypeNameLabel: 'Pentru confirmare, introdu numele elevului: „{name}”',
      deleteProfileAcknowledge:
        'Înțeleg că se vor șterge definitiv profilul, progresul, testele, sesiunile și greșelile acestui copil.',
      deleteProfileConfirmBtn: 'Șterge definitiv',
      deleteProfileDeleting: 'Se șterge...',
      deleteProfileSuccessCloud:
        'Profilul „{name}” și înregistrările asociate ({count}) au fost șterse din Firestore și din cache-ul local.',
      deleteProfileSuccessLocal: 'Profilul „{name}” și istoricul local au fost șterse.',
      deleteProfileErrorCloud:
        'Nu s-a putut șterge profilul din Firestore. Verifică internetul, confirmarea emailului și regulile de securitate.',
      uiLangTitle: 'Limba interfeței',
      uiLangDesc: 'Comută toate meniurile, butoanele, indiciile și răspunsurile AI între română și rusă.',
      uiLangManagedInHeader: 'Limba interfeței se schimbă din antet (RU / RO).',
      activeSubjectsLabel: 'Materiile active ale elevului:',
      activeSubjectsMinHint: 'Trebuie să rămână cel puțin 1 materie activă.',
      customSubjectsTitle: 'Materii personalizate',
      customSubjectsDesc:
        'Adaugă orice materie școlară cu denumire în rusă și română (ex.: Educație civică, Muzică, Franceză). Va apărea imediat în profilurile copiilor și la manuale.',
      customSubjectRuPlaceholder: 'Название на русском (ex. Французский)',
      customSubjectRoPlaceholder: 'Denumire în română (ex. Limba franceză)',
      customSubjectAddBtn: 'Adaugă materie',
      customSubjectAdded: 'Materia „{name}” a fost adăugată și poate fi selectată.',
      customSubjectRemoved: 'Materia personalizată a fost ștearsă.',
      customSubjectEmpty: 'Nu există încă materii personalizate. Poți alege din cele 9 standard sau adăuga una.',
    },
    textbookManager: {
      storageCloud:
        'Stocare: Firestore (colecțiile textbooks și textbookChunks) + cache local. PDF-urile originale rămân în browser.',
      storageLocal:
        'Stocare: local în browser (localStorage). După configurarea VITE_FIREBASE_*, autentificarea părintelui și confirmarea emailului, fragmentele se salvează în Firestore.',
      refreshCloud: 'Actualizează din Firestore',
      gradeFilter: 'Clasa manualului:',
      allGrades: 'Toate clasele',
      activeSubject: 'Materie activă',
      readyToUpload: 'Pregătit pentru încărcare',
      dropHint: 'Trage fișierul PDF pe card sau apasă „Încarcă PDF”.',
      chunksCount: '{count} fragmente',
      uploadPdf: 'Încarcă PDF',
      tabImport: 'Import PDF / text',
      tabChunks: 'Teme și căutare ({count})',
      tabMetadata: 'Metadate',
    },
    textbookMeta: {
      editTitle: 'Editează metadatele manualului',
      addTitle: 'Adaugă metadatele manualului',
      desc: 'Completează datele manualului real (tipărit sau PDF). Fișierul PDF original nu este încărcat — în colecția textbooks se salvează doar aceste câmpuri.',
      titleLabel: 'Titlul manualului *',
      titlePlaceholder: 'Ex.: titlul de pe coperta manualului',
      authorsLabel: 'Autori',
      authorsPlaceholder: 'Autorii de pe pagina de titlu',
      publisherLabel: 'Editura',
      publisherPlaceholder: 'Numele editurii',
      yearLabel: 'Anul apariției *',
      gradeLabel: 'Clasa *',
      langLabel: 'Limba manualului *',
      saveCreate: 'Salvează manualul',
      saving: 'Se salvează...',
      errTitle: 'Indică titlul real al manualului.',
      errYear: 'Indică anul apariției între {min} și {max}.',
    },
    bulkChunks: {
      fixAll: 'Corectează tot',
      fixing: 'Corectare {current} din {total}...',
      cancelFix: 'Anulează',
      acceptAll: 'Acceptă tot',
      accepting: 'Se salvează...',
      progressTitle: 'Curățare și restabilire diacritice: {current} / {total}',
      doneAll: 'Fragmente corectate: {count}. Verifică rezultatul sau apasă „Acceptă tot”.',
      doneWithFallback:
        'Fragmente corectate: {count} (AI diacritice: {ai}, curățare locală: {local}). Verifică textul înainte de salvare.',
      doneCancelled:
        'Corectarea în lot a fost anulată. Fragmente procesate: {done} din {total}.',
      acceptBlocked:
        'Fragmente curate salvate: {saved}. Rămase pentru verificare manuală (caractere defecte): {remaining}.',
      acceptAllDone: 'Fragmente acceptate și salvate: {count}.',
      acceptNoneClean:
        'Au mai rămas caractere defecte în fragmente. Apasă „Corectează tot” sau editează-le manual.',
      fixHint: 'Curățarea elimină pătrățelele, cuvintele lipite și restabilește ă, â, î, ș, ț. Orice fragment poate fi editat ulterior manual.',
      acceptFlagged: 'Acceptă tot ({count})',
      fixFlagged: 'Corectează tot ({count})',
      selectedScope: 'selectate',
      flaggedScope: 'de verificat',
      updatedCount: 'Fragmente actualizate și acceptate: {count}.',
    },
    demo: {
      bannerStudent:
        'Mod demo (doar citire) · Datele nu se salvează. Autentifică-te ca părinte pentru a lucra cu copiii tăi.',
      bannerParent:
        'Cabinet demo (doar citire) · Importul PDF, editarea profilurilor, claselor și PIN sunt blocate. Datele nu se salvează.',
      signInBtn: 'Autentificare părinte',
      exitDemo: 'Ieși din demo',
      readOnlyNotice: 'Doar citire · în modul demo modificările și salvarea sunt dezactivate.',
      tutorDisabledHint:
        'În modul demo trimiterea întrebărilor noi este dezactivată. Autentifică-te ca părinte pentru a încărca manualele tale.',
      quizNotSaved:
        'Vizualizare demo: rezultatul a fost verificat local și nu se salvează.',
      quizGenerateDisabled:
        'În modul demo generarea de teste noi este dezactivată. Poți parcurge testul exemplu de mai jos.',
      errorResolveDisabled: 'Indisponibil în modul demo (doar citire)',
      settingsBannerTitle: 'Mod demo: toate acțiunile de scriere sunt blocate',
      settingsBannerDesc:
        'Vizualizezi un exemplu sigur pentru clasa a VI-a. Crearea elevilor, schimbarea clasei, importul PDF, schimbarea PIN și salvarea progresului necesită autentificarea părintelui.',
      pdfBlockedTitle: 'Importul și editarea sunt blocate în modul demo',
      pdfBlockedDesc:
        'Mai jos sunt afișate exemple pentru clasa a VI-a (Istorie și Limba și literatura română). Autentifică-te sau înregistrează-te ca părinte pentru a încărca propriile PDF-uri.',
      notesReadOnly: 'În modul demo adăugarea și ștergerea notelor sunt dezactivate.',
    },
    draftImport: {
      title: 'Imporți ciorna locală în contul tău?',
      desc: 'În memoria acestui browser există date locale vechi fără proprietar: elevi — {profiles}, manuale — {textbooks}, fragmente — {chunks}. Acestea nu se leagă automat de contul tău.',
      verifyFirst:
        'Confirmă mai întâi adresa de email pentru ca regulile Firestore să permită salvarea ciornei în contul tău.',
      importBtn: 'Importă în contul meu',
      importing: 'Se importă...',
      discardBtn: 'Șterge ciorna',
      laterBtn: 'Mai târziu',
      importedOk:
        'Ciorna a fost importată în contul tău (elevi: {profiles}, manuale: {textbooks}, fragmente: {chunks}).',
      importedSkipped:
        ' Limită de 2 profiluri atinsă (omise: {skipped}).',
      discardedOk: 'Ciorna locală veche a fost ștearsă din browser.',
      importError:
        'Nu s-a putut importa ciorna în Firestore. Verifică emailul confirmat, rețeaua și regulile de securitate.',
    },
  },
} as const;

export function interpolate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}
