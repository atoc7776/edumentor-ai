import {
  AlertCircle,
  BookOpen,
  ClipboardList,
  Compass,
  History,
  Lightbulb,
  Repeat2,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import type { ParentAuthUser } from '@/src/modules/auth';
import type { StudentProfile } from '@/src/modules/profiles';
import { TextbookBaseManager } from '@/src/modules/textbookBase';
import type { ParentSectionId } from '@/src/shared/types';
import { buildParentDashboardSnapshot } from '../service';
import { ParentReviewNotes } from './ParentReviewNotes';
import { ParentSettings } from './ParentSettings';

interface ParentCabinetProps {
  section: ParentSectionId;
  profiles: StudentProfile[];
  parentUser: ParentAuthUser | null;
  selectedProfileId: string | null;
  onSelectProfileId: (profileId: string | null) => void;
  testMode: boolean;
  onToggleTestMode: (enabled: boolean) => void;
  onProfilesChanged: (profiles: StudentProfile[]) => void;
  onParentPinChanged: () => void;
  onParentUserChanged: (user: ParentAuthUser | null) => void;
  onSyncFromCloud: () => Promise<void>;
  onSignOutParent: () => Promise<void>;
  onOpenParentAuth: () => void;
  onResetAllData: () => void;
}

const SECTION_META: Record<ParentSectionId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Общая картина',
    subtitle: 'Сводка по реальным локальным занятиям выбранного ученика без вымышленных оценок.',
  },
  textbook_base: {
    title: 'Учебная база',
    subtitle:
      'Метаданные двух учебников, локальное извлечение текста из PDF и нарезка на фрагменты без Firebase Storage.',
  },
  subjects: {
    title: 'Прогресс по предметам',
    subtitle: 'Состояние подключения учебников и накопленные результаты по каждому предмету.',
  },
  quizzes: {
    title: 'Результаты тестов',
    subtitle: 'Реальные попытки прохождения тестов из локального хранилища.',
  },
  history: {
    title: 'История занятий',
    subtitle: 'Хронологический журнал уроков, заданий и повторений.',
  },
  problem_topics: {
    title: 'Проблемные темы',
    subtitle: 'Темы, в которых остались неразобранные ошибки.',
  },
  recurring_errors: {
    title: 'Повторяющиеся ошибки',
    subtitle: 'Группировка повторяющихся ошибок по темам и категориям.',
  },
  recommendations: {
    title: 'Рекомендации',
    subtitle: 'Формируются только после накопления реальных занятий и тестов.',
  },
  settings: {
    title: 'Настройки',
    subtitle: 'Управление профилями учеников (1–2), локальными PIN-кодами и режимом проверки.',
  },
};

export function ParentCabinet({
  section,
  profiles,
  parentUser,
  selectedProfileId,
  onSelectProfileId,
  testMode,
  onToggleTestMode,
  onProfilesChanged,
  onParentPinChanged,
  onParentUserChanged,
  onSyncFromCloud,
  onSignOutParent,
  onOpenParentAuth,
  onResetAllData,
}: ParentCabinetProps) {
  const effectiveProfileId =
    selectedProfileId && profiles.some((item) => item.id === selectedProfileId)
      ? selectedProfileId
      : profiles[0]?.id ?? null;

  const snapshot = buildParentDashboardSnapshot(effectiveProfileId);
  const meta = SECTION_META[section];

  return (
    <section className="space-y-6" lang="ru">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#6E7C8E]">Кабинет родителя · Русский язык</p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
            {meta.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">{meta.subtitle}</p>
        </div>

        {section !== 'settings' && section !== 'textbook_base' && profiles.length > 0 && (
          <div className="flex items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1">
            {profiles.map((profile) => {
              const active = profile.id === effectiveProfileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => onSelectProfileId(profile.id)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#141923] shadow-sm'
                      : 'text-[#526071] hover:text-[#141923]'
                  }`}
                >
                  {profile.displayName}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {section === 'textbook_base' && <TextbookBaseManager parentUser={parentUser} />}

      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">Занятий</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.sessionsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">Время занятий</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.totalMinutes} мин
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">Тестов пройдено</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.quizAttemptsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">Средняя точность</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.averageAccuracyPercent === null
                  ? '—'
                  : `${snapshot.overall.averageAccuracyPercent}%`}
              </p>
            </div>
          </div>

          {profiles.length === 0 ? (
            <EmptyState
              icon={Compass}
              meta="Профили учеников: 0"
              title="Сначала создайте профиль ученика"
              description="Перейдите в раздел «Настройки», чтобы добавить одного или двух учеников 6 класса и при желании задать локальные PIN-коды."
            />
          ) : snapshot.overall.sessionsCount === 0 &&
            snapshot.overall.quizAttemptsCount === 0 &&
            snapshot.overall.unresolvedErrorsCount === 0 ? (
            <EmptyState
              icon={Compass}
              meta={`Ученик: ${profiles.find((p) => p.id === effectiveProfileId)?.displayName ?? '—'}`}
              title="Данных о занятиях пока нет"
              description="Учебники, оценки и статистика не подставляются заранее. Как только ученик задаст вопрос репетитору или пройдёт мини-тест, здесь появится фактическая картина."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
                <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                  Последние тесты
                </h2>
                {snapshot.quizAttempts.length === 0 ? (
                  <p className="mt-3 text-sm text-[#526071]">Завершённых тестов пока нет.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#E2E6EC]">
                    {snapshot.quizAttempts.slice(0, 5).map((attempt) => (
                      <li
                        key={attempt.id}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#141923]">{attempt.topicTitle}</p>
                          <p className="text-xs text-[#6E7C8E] tabular-nums">
                            {attempt.subjectId === 'limba_romana' ? 'Limba română' : 'Istorie'} ·{' '}
                            {attempt.completedAt.slice(0, 10)}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#141923] tabular-nums whitespace-nowrap shrink-0">
                          {attempt.correctCount}/{attempt.totalQuestions}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
                <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                  Слабые темы и ошибки
                </h2>
                {snapshot.problemTopics.length === 0 ? (
                  <p className="mt-3 text-sm text-[#526071]">
                    Открытых ошибок пока не зафиксировано.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#E2E6EC]">
                    {snapshot.problemTopics.slice(0, 5).map((topic) => (
                      <li
                        key={`${topic.subjectId}-${topic.topicTitle}`}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <span className="truncate font-medium text-[#141923]">
                          {topic.topicTitle}
                        </span>
                        <span className="text-xs font-medium text-[#8C4A1C] tabular-nums whitespace-nowrap shrink-0">
                          {topic.unresolvedErrorsCount} ош.
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <ParentReviewNotes
            parentUid={parentUser?.uid ?? null}
            studentName={profiles.find((p) => p.id === effectiveProfileId)?.displayName ?? '—'}
            snapshot={snapshot}
          />
        </div>
      )}

      {section === 'subjects' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {snapshot.subjects.map(({ definition, progress, unitsCount, lessonsCount }) => (
            <div
              key={definition.id}
              className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0F2F5] text-[#1E4E68]">
                    <BookOpen className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                      {definition.titleRo}
                    </h2>
                    <p className="text-xs text-[#6E7C8E]">{definition.titleRu}</p>
                  </div>
                </div>
                <span className="text-xs font-medium text-[#526071] whitespace-nowrap shrink-0">
                  {definition.statusLabelRu}
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[#526071]">{definition.descriptionRu}</p>

              <div className="grid grid-cols-2 gap-3 border-t border-[#E2E6EC] pt-4 text-xs text-[#526071] tabular-nums">
                <div>
                  <span className="text-[#6E7C8E]">Разделов / уроков:</span>{' '}
                  <span className="font-medium text-[#141923]">
                    {unitsCount} / {lessonsCount}
                  </span>
                </div>
                <div>
                  <span className="text-[#6E7C8E]">Занятий:</span>{' '}
                  <span className="font-medium text-[#141923]">{progress.sessionsCount}</span>
                </div>
                <div>
                  <span className="text-[#6E7C8E]">Тестов:</span>{' '}
                  <span className="font-medium text-[#141923]">{progress.quizAttemptsCount}</span>
                </div>
                <div>
                  <span className="text-[#6E7C8E]">Точность:</span>{' '}
                  <span className="font-medium text-[#141923]">
                    {progress.averageAccuracyPercent === null
                      ? '—'
                      : `${progress.averageAccuracyPercent}%`}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {section === 'quizzes' &&
        (snapshot.quizAttempts.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            meta="0 попыток"
            title="Результаты тестов появятся здесь"
            description="Сейчас нет ни одного завершённого теста. Тестовые задания и баллы не выдумываются."
          />
        ) : (
          <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
            {snapshot.quizAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 px-6 py-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#141923]">{attempt.topicTitle}</p>
                  <p className="text-xs text-[#6E7C8E] tabular-nums">
                    {attempt.subjectId === 'limba_romana' ? 'Limba română' : 'Istorie'} ·{' '}
                    {attempt.completedAt.slice(0, 10)}
                  </p>
                </div>
                <p className="font-mono text-sm text-[#141923] tabular-nums">
                  {attempt.correctCount} / {attempt.totalQuestions}
                </p>
              </div>
            ))}
          </div>
        ))}

      {section === 'history' &&
        (snapshot.sessionHistory.length === 0 ? (
          <EmptyState
            icon={History}
            meta="0 записей"
            title="История занятий пуста"
            description="После подключения учебника и начала реальных уроков здесь отобразится время и состав каждой сессии."
          />
        ) : (
          <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
            {snapshot.sessionHistory.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-6 py-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#141923]">{item.topicTitle}</p>
                  <p className="text-xs text-[#6E7C8E]">
                    {item.kind} · {item.completedAt.slice(0, 10)}
                  </p>
                </div>
                <p className="text-xs font-medium text-[#526071] tabular-nums">
                  {item.durationMinutes} мин
                </p>
              </div>
            ))}
          </div>
        ))}

      {section === 'problem_topics' &&
        (snapshot.problemTopics.length === 0 ? (
          <EmptyState
            icon={AlertCircle}
            meta="0 проблемных тем"
            title="Проблемных тем пока не зафиксировано"
            description="Раздел заполняется автоматически, когда в реальных тестах или заданиях появляются неразобранные ошибки."
          />
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
              {snapshot.problemTopics.map((topic) => (
                <div
                  key={`${topic.subjectId}-${topic.topicTitle}`}
                  className="flex items-center justify-between gap-4 px-6 py-4"
                >
                  <p className="text-sm font-semibold text-[#141923]">{topic.topicTitle}</p>
                  <p className="text-xs text-[#526071] tabular-nums">
                    Неразобранных ошибок: {topic.unresolvedErrorsCount}
                  </p>
                </div>
              ))}
            </div>

            {snapshot.recentErrors.filter((e) => !e.resolved).length > 0 && (
              <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
                <div className="px-6 py-3.5 text-xs font-medium text-[#6E7C8E]">
                  Недавние ошибки ученика
                </div>
                {snapshot.recentErrors
                  .filter((e) => !e.resolved)
                  .slice(0, 8)
                  .map((err) => (
                    <div key={err.id} className="space-y-1.5 px-6 py-4">
                      <p className="text-xs text-[#6E7C8E]">
                        {err.subjectId === 'limba_romana' ? 'Limba română' : 'Istorie'} ·{' '}
                        {err.topicTitle} · {err.category}
                      </p>
                      <p className="text-sm font-medium text-[#141923]">{err.questionSummary}</p>
                      {err.noteRu && (
                        <p className="text-xs leading-relaxed text-[#526071]">{err.noteRu}</p>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        ))}

      {section === 'problem_topics' && (
        <ParentReviewNotes
          parentUid={parentUser?.uid ?? null}
          studentName={profiles.find((p) => p.id === effectiveProfileId)?.displayName ?? '—'}
          snapshot={snapshot}
        />
      )}

      {section === 'recurring_errors' &&
        (snapshot.recurringErrors.length === 0 ? (
          <EmptyState
            icon={Repeat2}
            meta="0 повторяющихся групп"
            title="Повторяющихся ошибок пока нет"
            description="Когда ученик допустит несколько однотипных ошибок по одной теме, здесь появится их группировка."
          />
        ) : (
          <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
            {snapshot.recurringErrors.map((group) => (
              <div
                key={`${group.subjectId}-${group.topicTitle}-${group.category}`}
                className="flex flex-wrap items-center justify-between gap-2 px-6 py-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#141923]">{group.topicTitle}</p>
                  <p className="text-xs text-[#6E7C8E]">Категория: {group.category}</p>
                </div>
                <p className="text-xs font-medium text-[#526071] tabular-nums">
                  Всего: {group.count} · Открыто: {group.unresolvedCount}
                </p>
              </div>
            ))}
          </div>
        ))}

      {section === 'recommendations' && (
        <EmptyState
          icon={Lightbulb}
          meta="Ожидание реальной истории"
          title="Рекомендации пока не сформированы"
          description="Чтобы советы родителям опирались на факты, модуль остаётся пустым до накопления реальных занятий и результатов тестов."
        />
      )}

      {section === 'settings' && (
        <ParentSettings
          profiles={profiles}
          parentUser={parentUser}
          testMode={testMode}
          onToggleTestMode={onToggleTestMode}
          onProfilesChanged={onProfilesChanged}
          onParentPinChanged={onParentPinChanged}
          onParentUserChanged={onParentUserChanged}
          onSyncFromCloud={onSyncFromCloud}
          onSignOutParent={onSignOutParent}
          onOpenParentAuth={onOpenParentAuth}
          onResetAllData={onResetAllData}
        />
      )}
    </section>
  );
}
