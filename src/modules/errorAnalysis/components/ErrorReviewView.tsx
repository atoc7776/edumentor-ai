import { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { InspectionNote } from '@/src/components/InspectionNote';
import { markErrorResolved } from '@/src/modules/progress';
import { listErrorRecords } from '../service';
import type { ErrorRecord } from '../types';

interface ErrorReviewViewProps {
  profileId: string;
  parentUid: string | null;
  syncCloud: boolean;
  testMode: boolean;
}

const CATEGORY_LABEL_RO: Record<ErrorRecord['category'], string> = {
  chronology: 'Cronologie',
  terminology: 'Termeni',
  comprehension: 'Înțelegere',
  carelessness: 'Atenție',
  other: 'Altele',
};

export function ErrorReviewView({
  profileId,
  parentUid,
  syncCloud,
  testMode,
}: ErrorReviewViewProps) {
  const [errors, setErrors] = useState<ErrorRecord[]>(() => listErrorRecords(profileId));

  useEffect(() => {
    setErrors(listErrorRecords(profileId));
  }, [profileId]);

  const unresolved = errors.filter((item) => !item.resolved);

  const handleResolve = async (record: ErrorRecord) => {
    await markErrorResolved(record, true, { parentUid, syncCloud }).catch(() => {});
    setErrors(listErrorRecords(profileId));
  };

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#6E7C8E]">Consolidare · Clasa a VI-a</p>
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
          Repetarea greșelilor
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
          Întrebările la care vei dori să revii după teste și sarcini se adună în această listă,
          pentru o repetare liniștită.
        </p>
      </div>

      <InspectionNote enabled={testMode} title="Модуль errorAnalysis">
        В обычном режиме ученик видит только <code>noteRo</code>. В режиме «Тест / Проверка» рядом
        с каждой записью ошибки отображается русское пояснение <code>noteRu</code> для родителя
        или разработчика. Всего записей: {errors.length}, открыто: {unresolved.length}.
      </InspectionNote>

      {unresolved.length === 0 ? (
        <EmptyState
          icon={RotateCcw}
          meta="0 greșeli de revăzut"
          title="Nu există greșeli de repetat"
          description="După ce vei parcurge primele teste din manual, punctele care necesită atenție suplimentară vor apărea aici."
        />
      ) : (
        <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
          {unresolved.map((record) => (
            <div key={record.id} className="space-y-3 px-6 py-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E7C8E]">
                    <span>{record.topicTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span>{CATEGORY_LABEL_RO[record.category] ?? record.category}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#141923]">{record.questionSummary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleResolve(record)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3 py-1.5 text-xs font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
                >
                  <Check className="h-3.5 w-3.5 text-[#1E6B4F]" aria-hidden="true" />
                  <span>Marchează ca revăzut</span>
                </button>
              </div>
              {record.noteRo && <p className="text-sm leading-relaxed text-[#526071]">{record.noteRo}</p>}
              {testMode && record.noteRu && (
                <p
                  lang="ru"
                  className="rounded-xl bg-[#FAF3EA] px-3 py-2 text-xs text-[#5C3409]"
                >
                  Пояснение (тест): {record.noteRu}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
