interface InspectionNoteProps {
  enabled: boolean;
  title: string;
  children: React.ReactNode;
}

export function InspectionNote({ enabled, title, children }: InspectionNoteProps) {
  if (!enabled) return null;

  return (
    <aside
      lang="ru"
      aria-label="Подсказка режима проверки"
      className="rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] px-4 py-3 text-sm text-[#5C3409]"
    >
      <p className="text-xs font-semibold text-[#8F4F0E]">
        Тест / Проверка · {title}
      </p>
      <div className="mt-1 leading-relaxed text-[#4A2B0A]">{children}</div>
    </aside>
  );
}
