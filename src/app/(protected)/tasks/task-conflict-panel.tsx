'use client';

import { AlertTriangle } from 'lucide-react';

import { Button } from '@/components/web/ui/button';
import { cn } from '@/lib/utils';
import type { TaskDetail } from '@/shared/task/task.types';

export interface TaskFormDraft {
  title: string;
  assigneeName: string;
  dueDate: string;
  memo: string;
}

export interface TaskConflictPanelProps {
  latest: TaskDetail;
  currentInput: TaskFormDraft;
  disabled?: boolean;
  onApplyLatestVersion: (latestVersion: number) => void;
}

interface ComparisonRow {
  label: string;
  latestValue: string;
  inputValue: string;
  isMemo?: boolean;
}

export function TaskConflictPanel({
  latest,
  currentInput,
  disabled = false,
  onApplyLatestVersion,
}: TaskConflictPanelProps) {
  const rows: ComparisonRow[] = [
    {
      label: '업무명',
      latestValue: latest.title,
      inputValue: currentInput.title || '-',
    },
    {
      label: '담당자',
      latestValue: latest.assigneeName,
      inputValue: currentInput.assigneeName || '-',
    },
    {
      label: '마감일',
      latestValue: latest.dueDate,
      inputValue: currentInput.dueDate || '-',
    },
    {
      label: '메모',
      latestValue: latest.memo || '-',
      inputValue: currentInput.memo || '-',
      isMemo: true,
    },
  ];

  return (
    <div
      role="alert"
      className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">다른 사용자가 먼저 수정했습니다 (자동 덮어쓰기 중단).</p>
          <p className="text-xs text-amber-900">
            서버 최신 내용(버전 v{latest.version})과 내 입력을 비교한 뒤,
            계속 진행하려면 아래 버튼을 직접 눌러 주세요.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-md border border-amber-200 bg-white p-3">
          <p className="text-xs font-semibold text-slate-700">서버 최신 내용 (v{latest.version})</p>
          <dl className="space-y-2 text-xs">
            {rows.map((row) => {
              const differs = row.latestValue !== row.inputValue;
              return (
                <div key={`latest-${row.label}`} className={cn(differs && 'rounded bg-amber-50 p-1.5')}>
                  <dt className="font-medium text-slate-500">{row.label}</dt>
                  <dd className={cn('mt-0.5 break-words text-slate-900', row.isMemo && 'whitespace-pre-wrap')}>
                    {row.latestValue}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        <div className="space-y-2 rounded-md border border-blue-200 bg-white p-3">
          <p className="text-xs font-semibold text-blue-800">내 입력 내용</p>
          <dl className="space-y-2 text-xs">
            {rows.map((row) => {
              const differs = row.latestValue !== row.inputValue;
              return (
                <div key={`input-${row.label}`} className={cn(differs && 'rounded bg-blue-50 p-1.5')}>
                  <dt className="font-medium text-slate-500">{row.label}</dt>
                  <dd className={cn('mt-0.5 break-words text-slate-900', row.isMemo && 'whitespace-pre-wrap')}>
                    {row.inputValue}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onApplyLatestVersion(latest.version)}
        >
          최신 버전 기준으로 다시 제출 준비
        </Button>
      </div>
    </div>
  );
}
