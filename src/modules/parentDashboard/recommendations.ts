import type { ErrorCategory, ErrorRecord, RecurringErrorGroup } from '@/src/modules/errorAnalysis';
import type { OverallProgressSummary, StudySessionRecord } from '@/src/modules/progress';
import type { QuizAttempt } from '@/src/modules/quizzes';
import { resolveSubjectTitle } from '@/src/modules/textbookBase';
import { getErrorCategoryLabel } from '@/src/shared/i18n';
import type { GradeLevel, UiLanguage } from '@/src/shared/types';
import type {
  ParentRecommendation,
  RecommendationsMeta,
  TopicActivitySummary,
} from './types';

export interface BuildRecommendationsInput {
  studentName: string;
  studentGrade: GradeLevel;
  uiLang: UiLanguage;
  ownerUid?: string | null;
  quizAttempts: QuizAttempt[];
  sessionHistory: StudySessionRecord[];
  errorRecords: ErrorRecord[];
  topicSummaries: TopicActivitySummary[];
  recurringErrors: RecurringErrorGroup[];
  overall: OverallProgressSummary;
}

function getAttemptAccuracy(attempt: QuizAttempt): number {
  if (typeof attempt.percentage === 'number' && Number.isFinite(attempt.percentage)) {
    return Math.max(0, Math.min(100, Math.round(attempt.percentage)));
  }
  if (attempt.totalQuestions > 0) {
    return Math.round((attempt.correctCount / attempt.totalQuestions) * 100);
  }
  return 0;
}

function formatCountRu(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return `${count} ${many}`;
  if (last === 1) return `${count} ${one}`;
  if (last >= 2 && last <= 4) return `${count} ${few}`;
  return `${count} ${many}`;
}

function formatCountRo(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

function getCategoryStudyTip(category: ErrorCategory, lang: UiLanguage): string {
  if (lang === 'ru') {
    if (category === 'chronology') {
      return 'Попробуйте короткую ленту времени на листе: 3–4 даты подряд с одной фразой, что за чем следовало.';
    }
    if (category === 'terminology') {
      return 'Полезно проговаривать 3–5 ключевых терминов своими словами без заучивания определения.';
    }
    if (category === 'comprehension') {
      return 'Разберите тему через простые вопросы «почему это произошло?» и «что из этого следует?».';
    }
    if (category === 'carelessness') {
      return 'Перед отправкой теста договоритесь выделять 1 минуту на спокойную перепроверку формулировок.';
    }
    return 'Выберите 2–3 самых сложных вопроса и вернитесь к ним через день.';
  }

  if (category === 'chronology') {
    return 'Încercați o scurtă axă a timpului pe hârtie: 3–4 date consecutive cu o propoziție despre ce a urmat.';
  }
  if (category === 'terminology') {
    return 'Este util să explicați 3–5 termeni-cheie cu propriile cuvinte, fără memorare mecanică.';
  }
  if (category === 'comprehension') {
    return 'Discutați tema prin întrebări simple: «de ce s-a întâmplat?» și «ce a urmat din asta?».';
  }
  if (category === 'carelessness') {
    return 'Înainte de a trimite testul, păstrați 1 minut pentru a reciti calm cerințele.';
  }
  return 'Alegeți 2–3 dintre cele mai dificile întrebări și reveniți la ele a doua zi.';
}

function buildStatusText(params: {
  lang: UiLanguage;
  studentName: string;
  quizCount: number;
  sessionsCount: number;
  unresolvedErrorsCount: number;
  tier: RecommendationsMeta['tier'];
}): string {
  const { lang, studentName, quizCount, sessionsCount, unresolvedErrorsCount, tier } = params;
  const safeName = studentName.trim() || (lang === 'ru' ? 'ученика' : 'elev');

  if (tier === 'empty') {
    return lang === 'ru'
      ? `Пока нет завершённых тестов для ${safeName}. Пройдите хотя бы 1 тест, чтобы получить первую рекомендацию.`
      : `Nu există încă teste finalizate pentru ${safeName}. Finalizați cel puțin 1 test pentru prima recomandare.`;
  }

  if (lang === 'ru') {
    if (quizCount === 0) {
      const sessLabel = formatCountRu(sessionsCount, 'занятие', 'занятия', 'занятий');
      return `Учтено ${sessLabel} (0 тестов) для ${safeName} — показана первичная подсказка.`;
    }
    const quizPhrase =
      quizCount === 1
        ? `Учтён 1 тест`
        : `Учтено ${formatCountRu(quizCount, 'тест', 'теста', 'тестов')}`;
    const errSuffix =
      unresolvedErrorsCount > 0
        ? ` и ${formatCountRu(unresolvedErrorsCount, 'открытая ошибка', 'открытые ошибки', 'открытых ошибок')}`
        : '';
    return tier === 'initial'
      ? `${quizPhrase}${errSuffix} для ${safeName} — показана первичная рекомендация (подробный разбор от 3 тестов).`
      : `${quizPhrase}${errSuffix} для ${safeName} — показан подробный разбор по темам и ошибкам.`;
  }

  if (quizCount === 0) {
    const sessLabel = formatCountRo(sessionsCount, 'sesiune', 'sesiuni');
    return `S-au luat în calcul ${sessLabel} (0 teste) pentru ${safeName} — este afișat un sfat inițial.`;
  }
  const quizPhrase =
    quizCount === 1
      ? 'S-a luat în calcul 1 test'
      : `S-au luat în calcul ${formatCountRo(quizCount, 'test', 'teste')}`;
  const errSuffix =
    unresolvedErrorsCount > 0
      ? ` și ${formatCountRo(unresolvedErrorsCount, 'greșeală deschisă', 'greșeli deschise')}`
      : '';
  return tier === 'initial'
    ? `${quizPhrase}${errSuffix} pentru ${safeName} — este afișată recomandarea inițială (analiză detaliată de la 3 teste).`
    : `${quizPhrase}${errSuffix} pentru ${safeName} — este afișată analiza detaliată pe teme și erori.`;
}

export function buildParentRecommendations(input: BuildRecommendationsInput): {
  recommendations: ParentRecommendation[];
  meta: RecommendationsMeta;
} {
  const {
    studentName,
    studentGrade,
    uiLang,
    ownerUid,
    quizAttempts,
    sessionHistory,
    errorRecords,
    topicSummaries,
    overall,
  } = input;

  const sortedAttempts = [...quizAttempts].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
  );
  const unresolvedErrors = errorRecords.filter((e) => !e.resolved);
  const generatedAt = new Date().toISOString();

  const totalSignal = sortedAttempts.length + sessionHistory.length + errorRecords.length;
  const tier: RecommendationsMeta['tier'] =
    totalSignal === 0
      ? 'empty'
      : sortedAttempts.length >= 3 || errorRecords.length >= 3
        ? 'detailed'
        : 'initial';

  const meta: RecommendationsMeta = {
    tier,
    evaluatedQuizzesCount: sortedAttempts.length,
    evaluatedSessionsCount: sessionHistory.length,
    evaluatedErrorsCount: errorRecords.length,
    unresolvedErrorsCount: unresolvedErrors.length,
    statusText: buildStatusText({
      lang: uiLang,
      studentName,
      quizCount: sortedAttempts.length,
      sessionsCount: sessionHistory.length,
      unresolvedErrorsCount: unresolvedErrors.length,
      tier,
    }),
    generatedAt,
  };

  if (tier === 'empty') {
    return { recommendations: [], meta };
  }

  const recommendations: ParentRecommendation[] = [];
  const latest = sortedAttempts[0] ?? null;

  // Primary card for 1–2 tests (or first sessions)
  if (tier === 'initial') {
    if (latest) {
      const acc = getAttemptAccuracy(latest);
      const subj = resolveSubjectTitle(latest.subjectId, uiLang, ownerUid);
      if (acc >= 85) {
        recommendations.push({
          id: 'initial-strong',
          tone: 'strength',
          title:
            uiLang === 'ru'
              ? `Уверенный старт по теме «${latest.topicTitle}»`
              : `Start bun la tema „${latest.topicTitle}”`,
          description:
            uiLang === 'ru'
              ? `Результат ${latest.correctCount}/${latest.totalQuestions} (${acc}%) по предмету «${subj}» (${studentGrade} класс). Материал усвоен хорошо — можно закрепить тему через пару дней.`
              : `Rezultat ${latest.correctCount}/${latest.totalQuestions} (${acc}%) la „${subj}” (clasa a ${studentGrade}-a). Materia este bine înțeleasă — o scurtă recapitulare peste câteva zile ajută la fixare.`,
          actionHint:
            uiLang === 'ru'
              ? 'Пройдите ещё 2 теста по другим темам, чтобы увидеть полную динамику.'
              : 'Faceți încă 2 teste la alte teme pentru a vedea evoluția completă.',
        });
      } else if (acc >= 60) {
        recommendations.push({
          id: 'initial-solid',
          tone: 'progress',
          title:
            uiLang === 'ru'
              ? `Есть база по теме «${latest.topicTitle}», стоит закрепить детали`
              : `Bază bună la „${latest.topicTitle}”, merită fixate detaliile`,
          description:
            uiLang === 'ru'
              ? `Результат ${latest.correctCount}/${latest.totalQuestions} (${acc}%) по предмету «${subj}». Полезно спокойно разобрать вопросы с ошибками из раздела «Ошибки и темы».`
              : `Rezultat ${latest.correctCount}/${latest.totalQuestions} (${acc}%) la „${subj}”. Este util să parcurgeți împreună întrebările greșite din secțiunea „Erori și teme”.`,
          actionHint:
            uiLang === 'ru'
              ? 'Хватит 10 минут повторения, затем можно пройти короткий повторный тест.'
              : 'Ajung 10 minute de recapitulare, apoi un test scurt de verificare.',
        });
      } else {
        recommendations.push({
          id: 'initial-focus',
          tone: 'attention',
          title:
            uiLang === 'ru'
              ? `Тему «${latest.topicTitle}» лучше разобрать повторно`
              : `Tema „${latest.topicTitle}” merită reluată calm`,
          description:
            uiLang === 'ru'
              ? `Первый результат — ${latest.correctCount}/${latest.totalQuestions} (${acc}%) по предмету «${subj}». Не торопитесь: попросите репетитора объяснить тему проще и с примерами.`
              : `Primul rezultat este ${latest.correctCount}/${latest.totalQuestions} (${acc}%) la „${subj}”. Fără grabă: cereți meditatorului o explicație simplă, cu exemple.`,
          actionHint:
            uiLang === 'ru'
              ? 'После короткого разбора откройте раздел «Повторение ошибок» в режиме ученика.'
              : 'După o scurtă explicație, deschideți „Revizuirea greșelilor” în modul elev.',
        });
      }
    } else if (sessionHistory.length > 0) {
      const latestSession = sessionHistory[0];
      const subj = resolveSubjectTitle(latestSession.subjectId, uiLang, ownerUid);
      recommendations.push({
        id: 'initial-session-only',
        tone: 'progress',
        title:
          uiLang === 'ru'
            ? `Занятия начались по предмету «${subj}»`
            : `Studiul a început la „${subj}”`,
        description:
          uiLang === 'ru'
            ? `Уже есть ${formatCountRu(sessionHistory.length, 'занятие', 'занятия', 'занятий')}, но пока нет завершённых тестов. Короткий тест из 5–10 вопросов покажет, что усвоено лучше всего.`
            : `Există deja ${formatCountRo(sessionHistory.length, 'sesiune', 'sesiuni')}, dar încă niciun test finalizat. Un test scurt de 5–10 întrebări arată ce s-a fixat cel mai bine.`,
      });
    }

    if (unresolvedErrors.length > 0) {
      const topErrTopic = unresolvedErrors[0];
      recommendations.push({
        id: 'initial-open-errors',
        tone: 'attention',
        title:
          uiLang === 'ru'
            ? `Открытых ошибок к повторению: ${unresolvedErrors.length}`
            : `Greșeli deschise de recapitulat: ${unresolvedErrors.length}`,
        description:
          uiLang === 'ru'
            ? `Первым делом обратите внимание на тему «${topErrTopic.topicTitle}» — разбор ошибок закрепляет материал лучше повторного чтения.`
            : `Începeți cu tema „${topErrTopic.topicTitle}” — discutarea greșelilor fixează materia mai bine decât simpla recitire.`,
      });
    } else if (sortedAttempts.length > 0 && sortedAttempts.length < 3) {
      recommendations.push({
        id: 'initial-next-step',
        tone: 'pace',
        title: uiLang === 'ru' ? 'Что дальше' : 'Următorul pas',
        description:
          uiLang === 'ru'
            ? `После 3 завершённых тестов здесь появятся динамика точности, слабые и сильные темы и разбор повторяющихся типов ошибок.`
            : `După 3 teste finalizate, aici vor apărea evoluția acurateței, temele forte/slabe și tiparele repetate de erori.`,
      });
    }

    return { recommendations, meta };
  }

  // Detailed tier (3+ tests OR 3+ recorded errors)
  const weakTopics = topicSummaries
    .filter((t) => t.needsReview)
    .sort(
      (a, b) =>
        b.unresolvedErrorsCount - a.unresolvedErrorsCount ||
        (a.latestAccuracyPercent ?? 100) - (b.latestAccuracyPercent ?? 100),
    );

  if (weakTopics.length > 0) {
    const primaryWeak = weakTopics[0];
    const subj = resolveSubjectTitle(primaryWeak.subjectId, uiLang, ownerUid);
    const detailsRu = [
      primaryWeak.unresolvedErrorsCount > 0
        ? `открытых ошибок: ${primaryWeak.unresolvedErrorsCount}`
        : null,
      primaryWeak.latestAccuracyPercent !== null
        ? `последний тест: ${primaryWeak.latestAccuracyPercent}%`
        : null,
    ]
      .filter(Boolean)
      .join(', ');
    const detailsRo = [
      primaryWeak.unresolvedErrorsCount > 0
        ? `greșeli deschise: ${primaryWeak.unresolvedErrorsCount}`
        : null,
      primaryWeak.latestAccuracyPercent !== null
        ? `ultimul test: ${primaryWeak.latestAccuracyPercent}%`
        : null,
    ]
      .filter(Boolean)
      .join(', ');

    recommendations.push({
      id: 'detailed-weak-topic',
      tone: 'attention',
      title:
        uiLang === 'ru'
          ? `Приоритет для повторения: «${primaryWeak.topicTitle}»`
          : `Prioritate la recapitulare: „${primaryWeak.topicTitle}”`,
      description:
        uiLang === 'ru'
          ? `Предмет «${subj}» (${detailsRu}). Уделите этой теме 10–15 минут в спокойном темпе, прежде чем переходить к новым главам.`
          : `Materia „${subj}” (${detailsRo}). Acordați acestei teme 10–15 minute în ritm calm, înainte de a trece la lecții noi.`,
      actionHint:
        weakTopics.length > 1
          ? uiLang === 'ru'
            ? `Всего тем, требующих внимания: ${weakTopics.length}.`
            : `Total teme care necesită atenție: ${weakTopics.length}.`
          : undefined,
    });
  }

  // Dominant error category from all error records (prioritizing unresolved)
  const errorPool = unresolvedErrors.length > 0 ? unresolvedErrors : errorRecords;
  if (errorPool.length > 0) {
    const categoryCounts = new Map<ErrorCategory, number>();
    for (const err of errorPool) {
      categoryCounts.set(err.category, (categoryCounts.get(err.category) ?? 0) + 1);
    }
    const topCategoryEntry = Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topCategoryEntry) {
      const [category, count] = topCategoryEntry;
      const catLabel = getErrorCategoryLabel(category, uiLang);
      recommendations.push({
        id: 'detailed-error-pattern',
        tone: 'progress',
        title:
          uiLang === 'ru'
            ? `Чаще всего встречаются ошибки типа «${catLabel}»`
            : `Cele mai frecvente greșeli sunt de tip „${catLabel}”`,
        description:
          uiLang === 'ru'
            ? `Зафиксировано ${formatCountRu(count, 'случай', 'случая', 'случаев')}. ${getCategoryStudyTip(category, 'ru')}`
            : `Au fost înregistrate ${formatCountRo(count, 'caz', 'cazuri')}. ${getCategoryStudyTip(category, 'ro')}`,
      });
    }
  }

  // Progress trend across quizzes
  if (sortedAttempts.length >= 3) {
    const recentSlice = sortedAttempts.slice(0, 2);
    const olderSlice = sortedAttempts.slice(2);
    const recentAvg = Math.round(
      recentSlice.reduce((sum, a) => sum + getAttemptAccuracy(a), 0) / recentSlice.length,
    );
    const olderAvg = Math.round(
      olderSlice.reduce((sum, a) => sum + getAttemptAccuracy(a), 0) / olderSlice.length,
    );
    const diff = recentAvg - olderAvg;

    if (diff >= 8) {
      recommendations.push({
        id: 'detailed-trend-up',
        tone: 'strength',
        title:
          uiLang === 'ru'
            ? `Заметный рост точности (+${diff}%)`
            : `Creștere vizibilă a acurateței (+${diff}%)`,
        description:
          uiLang === 'ru'
            ? `В последних тестах средний результат вырос с ${olderAvg}% до ${recentAvg}%. Обязательно похвалите ребёнка за стабильный прогресс!`
            : `La ultimele teste media a crescut de la ${olderAvg}% la ${recentAvg}%. Lăudați copilul pentru progresul constant!`,
      });
    } else if (diff <= -8) {
      recommendations.push({
        id: 'detailed-trend-down',
        tone: 'attention',
        title:
          uiLang === 'ru'
            ? `Точность немного снизилась (${diff}%)`
            : `Acuratețea a scăzut ușor (${diff}%)`,
        description:
          uiLang === 'ru'
            ? `Средний результат изменился с ${olderAvg}% до ${recentAvg}%. Возможно, новые темы оказались сложнее или не хватило отдыха перед тестом.`
            : `Media a coborât de la ${olderAvg}% la ${recentAvg}%. Poate temele noi sunt mai dificile sau a lipsit o pauză înainte de test.`,
      });
    } else {
      recommendations.push({
        id: 'detailed-trend-stable',
        tone: 'pace',
        title:
          uiLang === 'ru'
            ? `Стабильный средний результат (${overall.averageAccuracyPercent ?? recentAvg}%)`
            : `Rezultat mediu stabil (${overall.averageAccuracyPercent ?? recentAvg}%)`,
        description:
          uiLang === 'ru'
            ? `Последние тесты идут ровно около ${recentAvg}%. Хороший момент, чтобы чуть усложнить практику или попробовать длинный тест (10–20 вопросов).`
            : `Ultimele teste se mențin constant în jur de ${recentAvg}%. Este un moment bun pentru a consolida tema cu un test ceva mai amplu.`,
      });
    }
  }

  // Strongest mastered topic
  const strongTopics = topicSummaries
    .filter((t) => !t.needsReview && t.latestAccuracyPercent !== null && t.latestAccuracyPercent >= 80)
    .sort((a, b) => (b.bestAccuracyPercent ?? 0) - (a.bestAccuracyPercent ?? 0));
  if (strongTopics.length > 0) {
    const best = strongTopics[0];
    const subj = resolveSubjectTitle(best.subjectId, uiLang, ownerUid);
    recommendations.push({
      id: 'detailed-strength',
      tone: 'strength',
      title:
        uiLang === 'ru'
          ? `Сильная тема: «${best.topicTitle}»`
          : `Temă bine stăpânită: „${best.topicTitle}”`,
      description:
        uiLang === 'ru'
          ? `По предмету «${subj}» лучший результат — ${best.bestAccuracyPercent ?? best.latestAccuracyPercent}%, открытых ошибок нет.`
          : `La „${subj}” cel mai bun rezultat este ${best.bestAccuracyPercent ?? best.latestAccuracyPercent}%, fără greșeli deschise.`,
    });
  }

  // Pacing summary when there are sessions
  if (overall.totalMinutes > 0 && recommendations.length < 5) {
    recommendations.push({
      id: 'detailed-pace',
      tone: 'pace',
      title:
        uiLang === 'ru'
          ? `Учебный ритм: ${overall.totalMinutes} мин за ${formatCountRu(overall.sessionsCount, 'сессию', 'сессии', 'сессий')}`
          : `Ritm de studiu: ${overall.totalMinutes} min în ${formatCountRo(overall.sessionsCount, 'sesiune', 'sesiuni')}`,
      description:
        uiLang === 'ru'
          ? 'Короткие регулярные занятия по 15–20 минут работают лучше редких длинных повторений перед контрольной.'
          : 'Sesiunile scurte și regulate de 15–20 de minute funcționează mai bine decât recapitulările lungi înainte de test.',
    });
  }

  return { recommendations: recommendations.slice(0, 5), meta };
}
