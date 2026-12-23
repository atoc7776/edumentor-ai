import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  meta?: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, meta, action }: EmptyStateProps) {
  return (
    <div className="rounded-2xl border border-[#E2E6EC] bg-white px-6 py-8 sm:px-8 sm:py-10">
      <div className="flex flex-col items-start gap-4 max-w-xl">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F0F2F5] text-[#526071]">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="space-y-1.5">
          {meta && <p className="text-xs font-medium text-[#6E7C8E]">{meta}</p>}
          <h3 className="font-editorial text-lg font-semibold text-[#141923]">{title}</h3>
          <p className="text-sm leading-relaxed text-[#526071]">{description}</p>
        </div>
        {action && <div className="pt-1">{action}</div>}
      </div>
    </div>
  );
}
