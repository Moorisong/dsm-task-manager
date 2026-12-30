'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useState } from 'react';

import { cn } from '@/lib/utils';

export function TaskMemo({ memo, title }: { memo: string | null; title: string }) {
  const [expanded, setExpanded] = useState(false);
  const memoId = useId();

  if (memo === null || memo.trim().length === 0) {
    return (
      <p data-testid="task-memo-box" className="text-xs text-slate-500">
        등록된 메모가 없습니다.
      </p>
    );
  }

  return (
    <div className="flex min-w-0 items-start gap-2 rounded-md bg-slate-50 px-2.5 py-1.5">
      <div
        id={memoId}
        data-testid="task-memo-box"
        role="region"
        aria-label={title + ' 메모'}
        tabIndex={expanded ? 0 : undefined}
        className={cn(
          'min-w-0 flex-1 whitespace-pre-wrap text-sm leading-5 text-slate-800 [overflow-wrap:anywhere]',
          expanded
            ? 'max-h-36 overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'
            : 'line-clamp-2',
        )}
      >
        {memo}
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={memoId}
        onClick={() => setExpanded((previous) => !previous)}
        className="inline-flex min-h-6 shrink-0 items-center gap-0.5 rounded text-xs font-medium text-blue-700
          hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        {expanded ? '접기' : '펼치기'}
        {expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
    </div>
  );
}
