import { ArrowRight, BookOpen, Clock3 } from 'lucide-react';
import { InspectionNote } from '@/src/components/InspectionNote';
import type { SubjectId } from '@/src/shared/types';
import { getChunksForOwnerAndSubject } from '../rag';
import { getTextbookCounts, listSubjects } from '../service';

interface SubjectListProps {
  parentUid: string | null;
  selectedSubjectId: SubjectId;
  onOpenSubject: (subjectId: SubjectId) => void;
  testMode: boolean;
}

export function SubjectList({
  parentUid,
  selectedSubjectId,
  onOpenSubject,
  testMode,
}: SubjectListProps) {
  const subjects = listSubjects();

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#6E7C8E]">Clasa a VI-a · Programa de studiu</p>
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
          Materii
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
          Alege materia pe care vrei să o deschizi. Manualele și fragmentele verificate apar aici
          imediat ce sunt adăugate în baza de manuale.
        </p>
      </div>

      <InspectionNote enabled={testMode} title="Модуль textbookBase">
        Карточки предметов показывают реальное число чистых фрагментов (<code>needsReview != true</code>{' '}
        и без битых символов). Предмет «Limba și literatura română» автоматически открывается для
        ученика, как только в базе есть хотя бы один чистый фрагмент.
      </InspectionNote>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {subjects.map((subject) => {
          const chunkInfo = getChunksForOwnerAndSubject(parentUid, subject.id);
          const isActive = subject.status === 'active' || chunkInfo.cleanChunks.length > 0;
          const isSelected = subject.id === selectedSubjectId && isActive;
          const counts = getTextbookCounts(subject.id);

          return (
            <div
              key={subject.id}
              className={`flex h-full flex-col justify-between rounded-2xl border p-6 transition-colors ${
                isActive
                  ? isSelected
                    ? 'border-[#1E4E68] bg-white'
                    : 'border-[#E2E6EC] bg-white hover:border-[#CBD2DC]'
                  : 'border-[#E2E6EC] bg-[#F0F2F5]/70'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      isActive ? 'bg-[#E9F0F4] text-[#1E4E68]' : 'bg-white text-[#6E7C8E]'
                    }`}
                  >
                    {isActive ? (
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Clock3 className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-xs font-medium text-[#526071] tabular-nums">
                    {isActive
                      ? chunkInfo.cleanChunks.length > 0
                        ? 'Activ · Manual conectat'
                        : subject.statusLabelRo
                      : subject.statusLabelRo}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                    {subject.titleRo}
                  </h2>
                  <p className="text-sm leading-relaxed text-[#526071]">{subject.descriptionRo}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E6EC] pt-4 text-xs text-[#6E7C8E] tabular-nums">
                  {chunkInfo.cleanChunks.length > 0 ? (
                    <span>{chunkInfo.cleanChunks.length} fragmente curate disponibile</span>
                  ) : isActive ? (
                    <>
                      <span>{counts.unitsCount} unități încărcate</span>
                      <span aria-hidden="true">·</span>
                      <span>{counts.lessonsCount} lecții disponibile</span>
                    </>
                  ) : (
                    <span>Baza de manual nu este conectată</span>
                  )}
                </div>
              </div>

              <div className="pt-5">
                {isActive ? (
                  <button
                    type="button"
                    onClick={() => onOpenSubject(subject.id)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] whitespace-nowrap shrink-0 sm:w-auto"
                  >
                    <span>Deschide lecțiile</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2.5 text-sm font-medium text-[#6E7C8E] whitespace-nowrap shrink-0 sm:w-auto"
                  >
                    În curând / Pregătire
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
