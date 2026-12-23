import { BarChart3 } from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { InspectionNote } from '@/src/components/InspectionNote';
import { getOverallProgress, getSubjectProgress, listStudySessions } from '../service';

interface StudentProgressViewProps {
  profileId: string;
  testMode: boolean;
}

export function StudentProgressView({ profileId, testMode }: StudentProgressViewProps) {
  const overall = getOverallProgress(profileId);
  const istorie = getSubjectProgress('istorie', profileId);
  const romana = getSubjectProgress('limba_romana', profileId);
  const sessions = listStudySessions(profileId);

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#6E7C8E]">Rezumat personal · Clasa a VI-a</p>
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
          Progres
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
          Aici vezi doar date reale din sesiunile tale de lucru, fără estimări sau note fictive.
        </p>
      </div>

      <InspectionNote enabled={testMode} title="Модуль progress">
        Все показатели вычисляются из реальных записей (<code>localStorage</code> + синхронизация с
        Firestore). При отсутствии попыток тестов средняя точность равна <code>null</code> и
        отображается как «—».
      </InspectionNote>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">Sesiuni</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.sessionsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">Timp studiat</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.totalMinutes} min
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">Teste finalizate</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.quizAttemptsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">Acuratețe medie</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.averageAccuracyPercent === null ? '—' : `${overall.averageAccuracyPercent}%`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">Istorie</h2>
            <span className="text-xs text-[#6E7C8E] tabular-nums">
              {istorie.sessionsCount} sesiuni · {istorie.unresolvedErrorsCount} puncte de revăzut
            </span>
          </div>
          <p className="mt-2 text-sm text-[#526071]">
            {istorie.averageAccuracyPercent === null
              ? 'Încă nu există rezultate la teste pentru Istorie.'
              : `Acuratețe medie calculată: ${istorie.averageAccuracyPercent}%.`}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              Limba și literatura română
            </h2>
            <span className="text-xs text-[#6E7C8E] tabular-nums">
              {romana.sessionsCount} sesiuni · {romana.unresolvedErrorsCount} puncte de revăzut
            </span>
          </div>
          <p className="mt-2 text-sm text-[#526071]">
            {romana.averageAccuracyPercent === null
              ? 'Încă nu există rezultate la teste pentru Limba română.'
              : `Acuratețe medie calculată: ${romana.averageAccuracyPercent}%.`}
          </p>
        </div>
      </div>

      {sessions.length === 0 && (
        <EmptyState
          icon={BarChart3}
          meta="Istoric local gol"
          title="Activitatea ta va apărea aici"
          description="Când vei începe prima lecție sau vei finaliza primul test, acest ecran va păstra automat evoluția ta reală."
        />
      )}
    </section>
  );
}
