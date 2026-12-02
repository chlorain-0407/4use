import { CheckCircle2, CircleAlert } from 'lucide-react';
import { CheckItem } from '../types/workspace';

interface ChecklistPanelProps {
  title?: string;
  items: CheckItem[];
}

export default function ChecklistPanel({
  title = '作品達標檢核點',
  items,
}: ChecklistPanelProps) {
  const passedCount = items.filter((item) => item.passed).length;
  const allPassed = passedCount === items.length && items.length > 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <span className="text-sm font-semibold text-[#1E293B]">{title}</span>
        <span
          className={`text-xs font-semibold font-mono-num ${
            allPassed ? 'text-[#007A5E]' : 'text-amber-700'
          }`}
        >
          {passedCount} / {items.length} 項完成
        </span>
      </div>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-start gap-2.5 text-sm">
            {item.passed ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[#007A5E]"
                aria-hidden="true"
              />
            ) : (
              <CircleAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <span
                  className={
                    item.passed
                      ? 'font-medium text-[#1E293B]'
                      : 'font-medium text-slate-700'
                  }
                >
                  {item.label}
                </span>
                <span
                  className={`text-xs ${
                    item.passed ? 'text-[#007A5E]' : 'text-amber-700'
                  }`}
                >
                  {item.passed ? '已達標' : '待補齊'}
                </span>
              </div>
              {!item.passed && item.hint && (
                <p className="mt-0.5 text-xs text-slate-500">{item.hint}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
