'use client';

import { AlertTriangle, Clock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { StatusBadge } from '@/components/web/status-badge';
import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/web/ui/dialog';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import {
  AUTH_ERROR_MESSAGES, READ_TIMEOUT_MS, STATUS_ACTION_LABEL, TASK_MESSAGES,
  WRITE_TIMEOUT_MS, type UiTaskActionStatus, type UiUserRole,
} from '@/lib/constants/ui.constants';
import { getNextStatus } from '@/shared/task/task-status';
import type { NotificationResult, TaskDetail } from '@/shared/task/task.types';
import { formatElapsed, formatKstDateTime } from '@/shared/time/format';

export interface TaskDetailDialogProps {
  taskId: string | null;
  currentUser: { id: string; role: UiUserRole };
  onClose: () => void;
  onTaskChanged: () => Promise<void> | void;
  onTaskMissing: () => Promise<void> | void;
}

interface ViewState {
  detail: TaskDetail | null; isLoading: boolean; loadError: string | null;
  isUpdating: boolean; actionError: string | null; needsRefresh: boolean;
}

const INITIAL_VIEW_STATE: ViewState = {
  detail: null, isLoading: false, loadError: null, isUpdating: false, actionError: null, needsRefresh: false,
};

function toActionStatus(status: TaskDetail['status']): UiTaskActionStatus | null {
  const next = getNextStatus(status);
  return next === 'IN_PROGRESS' || next === 'COMPLETED' ? next : null;
}

export function TaskDetailDialog(props: TaskDetailDialogProps) {
  const { taskId, currentUser, onClose, onTaskChanged, onTaskMissing } = props;
  const toast = useToast();
  const [state, setState] = useState<ViewState>(INITIAL_VIEW_STATE);
  const { detail, isLoading, loadError, isUpdating, actionError, needsRefresh } = state;

  const abortRef = useRef<AbortController | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);
  const updatingRef = useRef(false);
  const callbacksRef = useRef({ onClose, onTaskChanged, onTaskMissing });
  callbacksRef.current = { onClose, onTaskChanged, onTaskMissing };

  const notifyTaskMissing = useCallback(async () => {
    try {
      await callbacksRef.current.onTaskMissing();
    } catch {
      toast.error(TASK_MESSAGES.RELOAD_FAILED);
    }
  }, [toast]);

  const loadDetail = useCallback(
    async (targetId: string, clearActionState = true) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setState((prev) => ({
        ...prev,
        isLoading: true,
        loadError: null,
        ...(clearActionState ? { actionError: null, needsRefresh: false } : {}),
      }));

      try {
        const res = await apiClient.get<{ task: TaskDetail }>(`/api/tasks/${targetId}`, {
          timeout: READ_TIMEOUT_MS,
          signal: controller.signal,
        });
        if (!controller.signal.aborted && activeTaskIdRef.current === targetId) {
          setState((prev) => ({ ...prev, detail: res.data.task }));
        }
      } catch (err: unknown) {
        if (controller.signal.aborted || isCanceledError(err) || activeTaskIdRef.current !== targetId) return;
        const parsed = parseApiError(err);
        if (parsed.status === 404) {
          toast.error(TASK_MESSAGES.NOT_FOUND);
          await notifyTaskMissing();
          callbacksRef.current.onClose();
        } else {
          const msg = parsed.status === 401 ? AUTH_ERROR_MESSAGES.SESSION_EXPIRED : parsed.message;
          setState((prev) => ({ ...prev, loadError: msg }));
        }
      } finally {
        if (!controller.signal.aborted && activeTaskIdRef.current === targetId) {
          setState((prev) => ({ ...prev, isLoading: false }));
        }
      }
    }, [notifyTaskMissing, toast],
  );

  useEffect(() => {
    activeTaskIdRef.current = taskId;
    if (taskId === null) {
      abortRef.current?.abort();
      abortRef.current = null;
      updatingRef.current = false;
      setState(INITIAL_VIEW_STATE);
      return;
    }

    setState({ ...INITIAL_VIEW_STATE, isLoading: true });
    void loadDetail(taskId, true);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [taskId, loadDetail]);

  const handleStatusChange = async () => {
    if (!detail || updatingRef.current || isUpdating) return;
    const nextStatus = toActionStatus(detail.status);
    if (!nextStatus) return;

    const targetId = detail.id;
    updatingRef.current = true;
    setState((prev) => ({ ...prev, isUpdating: true, actionError: null, needsRefresh: false }));

    try {
      const res = await apiClient.patch<{ task: TaskDetail; notification: NotificationResult }>(
        `/api/tasks/${targetId}/status`,
        { status: nextStatus, version: detail.version },
        { timeout: WRITE_TIMEOUT_MS },
      );
      if (activeTaskIdRef.current !== targetId) return;
      setState((prev) => ({ ...prev, detail: res.data.task }));
      if (res.data.notification === 'failed') {
        toast.warning(TASK_MESSAGES.NOTIFICATION_FAILED);
      } else {
        const msg = nextStatus === 'COMPLETED' ? '업무가 완료되었습니다.' : '업무 상태가 진행중으로 변경되었습니다.';
        toast.success(msg);
      }
      try {
        await callbacksRef.current.onTaskChanged();
      } catch {
        toast.error(TASK_MESSAGES.RELOAD_FAILED);
      }
    } catch (err: unknown) {
      if (activeTaskIdRef.current !== targetId) return;
      const parsed = parseApiError(err);
      if (parsed.status === 404) {
        toast.error(TASK_MESSAGES.NOT_FOUND);
        await notifyTaskMissing();
        callbacksRef.current.onClose();
      } else if (parsed.status === 409) {
        setState((prev) => ({ ...prev, actionError: TASK_MESSAGES.STATUS_CONFLICT }));
        void loadDetail(targetId, false);
      } else if (parsed.status === 403) {
        setState((prev) => ({ ...prev, actionError: TASK_MESSAGES.STATUS_FORBIDDEN }));
        void loadDetail(targetId, false);
      } else if (parsed.status === 401) {
        setState((prev) => ({ ...prev, actionError: AUTH_ERROR_MESSAGES.SESSION_EXPIRED }));
      } else {
        setState((prev) => ({ ...prev, actionError: TASK_MESSAGES.STATUS_UNCONFIRMED, needsRefresh: true }));
      }
    } finally {
      updatingRef.current = false;
      if (activeTaskIdRef.current === targetId) {
        setState((prev) => ({ ...prev, isUpdating: false }));
      }
    }
  };

  const blockWhileUpdating = (event: Event) => {
    if (updatingRef.current || isUpdating) event.preventDefault();
  };

  const nextStatus = detail ? toActionStatus(detail.status) : null;
  const canChange = detail !== null && (currentUser.role === 'ADMIN' || detail.assigneeId === currentUser.id);
  const actionLabel = nextStatus ? STATUS_ACTION_LABEL.get(nextStatus) : undefined;
  const showActionButton = canChange && nextStatus !== null && actionLabel !== undefined;

  return (
    <Dialog open={taskId !== null} onOpenChange={(open) => !open && !updatingRef.current && !isUpdating && onClose()}>
      <DialogContent className="max-w-xl" onEscapeKeyDown={blockWhileUpdating} onInteractOutside={blockWhileUpdating}>
        <DialogHeader>
          <DialogTitle>업무 상세</DialogTitle>
          <DialogDescription>업무 정보와 진행 이력을 확인할 수 있습니다.</DialogDescription>
        </DialogHeader>

        {isLoading && !detail && (
          <p className="py-4 text-sm text-slate-600" role="status" aria-live="polite">업무 정보를 불러오는 중입니다...</p>
        )}

        {!isLoading && loadError && !detail && (
          <div className="space-y-3 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="flex-1">{loadError}</p>
            </div>
            {taskId && (
              <Button type="button" variant="outline" size="sm" onClick={() => void loadDetail(taskId, true)}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                다시 시도
              </Button>
            )}
          </div>
        )}

        {detail && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <h3 className="break-words text-base font-semibold text-slate-900">{detail.title}</h3>
              <StatusBadge status={detail.status} />
            </div>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">담당자</dt>
                <dd className="mt-0.5 text-slate-900">{detail.assigneeName}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">마감일</dt>
                <dd className="mt-0.5 text-slate-900">{detail.dueDate}</dd>
              </div>
            </dl>
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">메모</p>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{detail.memo || '-'}</p>
              </div>
            </div>
            {(detail.status === 'IN_PROGRESS' || detail.status === 'COMPLETED') && (
              <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>시간 기록 (KST)</span>
                </div>
                <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">시작 시각</dt>
                    <dd className="mt-0.5 text-slate-900">
                      {detail.startedAt ? formatKstDateTime(detail.startedAt) : '-'}
                    </dd>
                  </div>
                  {detail.status === 'COMPLETED' && (
                    <>
                      <div>
                        <dt className="text-xs text-slate-500">완료 시각</dt>
                        <dd className="mt-0.5 text-slate-900">
                          {detail.completedAt ? formatKstDateTime(detail.completedAt) : '-'}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-slate-500">소요 시간</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {detail.elapsedSeconds !== null ? formatElapsed(detail.elapsedSeconds) : '-'}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>
              </div>
            )}
            {actionError && (
              <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                role="alert">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p className="flex-1">{actionError}</p>
                </div>
                {needsRefresh && (
                  <Button type="button" variant="outline" size="sm" disabled={isLoading || isUpdating}
                    onClick={() => void loadDetail(detail.id, true)}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    최신 내용 다시 조회
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={isUpdating} onClick={onClose}>닫기</Button>
          {showActionButton && (
            <Button type="button" disabled={isUpdating || isLoading} onClick={() => void handleStatusChange()}>
              {isUpdating ? '처리 중...' : actionLabel}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
