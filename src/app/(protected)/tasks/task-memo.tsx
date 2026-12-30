'use client';

import { ChevronDown, ChevronUp, MessageSquare } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

const MEMO_TEXT_CLASS = 'whitespace-pre-wrap text-sm leading-5 text-slate-800 [overflow-wrap:anywhere]';

export function TaskMemo({ memo, title }: { memo: string | null; title: string }) {
  const [expanded, setExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const measurementRef = useRef<HTMLDivElement>(null);
  const memoId = useId();
  const isExpanded = expanded && hasOverflow;

  useLayoutEffect(() => {
    const measurement = measurementRef.current;
    if (!measurement) {
      setHasOverflow(false);
      setExpanded(false);
      return;
    }

    // 버튼이 없는 전체 너비의 미리보기를 기준으로 측정해 버튼 자체가 줄바꿈을 유발하지 않게 한다.
    const measure = () => {
      const overflows = measurement.scrollHeight > measurement.clientHeight;
      setHasOverflow(overflows);
      if (!overflows) setExpanded(false);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(measurement);
    document.fonts.addEventListener('loadingdone', measure);

    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [memo]);

  if (memo === null || memo.trim().length === 0) {
    return null;
  }

  return (
    <div className="flex min-w-0 items-start gap-1.5 rounded-md bg-slate-50 px-2.5 py-1.5">
      <MessageSquare className="mt-[3px] h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
      <div className="relative flex min-w-0 flex-1 items-start gap-2">
        <div
          ref={measurementRef}
          aria-hidden="true"
          className={cn(
            MEMO_TEXT_CLASS,
            'pointer-events-none invisible absolute inset-x-0 top-0 max-h-10 overflow-hidden',
          )}
        >
          {memo}
        </div>
        <div
          id={memoId}
          data-testid="task-memo-box"
          role="region"
          aria-label={title + ' 메모'}
          tabIndex={isExpanded ? 0 : undefined}
          className={cn(
            MEMO_TEXT_CLASS,
            'min-w-0 flex-1',
            isExpanded
              ? 'max-h-36 overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'
              : 'line-clamp-2',
          )}
        >
          {memo}
        </div>
        {hasOverflow && (
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={memoId}
            onClick={() => setExpanded((previous) => !previous)}
            className="inline-flex shrink-0 items-center gap-0.5 self-start rounded py-0.5 text-xs font-medium text-slate-600
            hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            {isExpanded ? '접기' : '펼치기'}
            {isExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        )}
      </div>
    </div>
  );
}
