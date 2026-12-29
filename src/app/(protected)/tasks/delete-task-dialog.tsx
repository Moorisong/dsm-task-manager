'use client';

import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/web/ui/dialog';
import { parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { AUTH_ERROR_MESSAGES, TASK_MESSAGES, WRITE_TIMEOUT_MS } from '@/lib/constants/ui.constants';

export interface DeleteTaskTarget {
  id: string;
  title: string;
  version: number;
}

export interface DeleteTaskDialogProps {
  target: DeleteTaskTarget | null;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}

const DELETE_RELOAD_FAILED_MESSAGE = '삭제는 완료되었으나 최신 목록을 불러오지 못했습니다. 새로고침해 주세요.';
const REFRESH_BEFORE_RETRY_MESSAGE = '최신 목록을 확인한 뒤 다시 시도해 주세요.';

export function DeleteTaskDialog({ target, onClose, onDeleted }: DeleteTaskDialogProps) {
  const toast = useToast();
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsRefreshClose, setNeedsRefreshClose] = useState(false);
  const deletingRef = useRef(false);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setErrorMessage(null);
    setNeedsRefreshClose(false);
  }, [target]);

  const notifyDeleted = async () => {
    try {
      await onDeleted();
    } catch {
      toast.error(DELETE_RELOAD_FAILED_MESSAGE);
    }
  };

  const handleConfirm = async () => {
    if (!target || deletingRef.current || isDeleting || needsRefreshClose) {
      return;
    }

    deletingRef.current = true;
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      await apiClient.delete(`/api/tasks/${target.id}`, {
        data: { version: target.version },
        timeout: WRITE_TIMEOUT_MS,
      });

      toast.success(TASK_MESSAGES.DELETE_SUCCESS);
      await notifyDeleted();
      onClose();
    } catch (err: unknown) {
      const parsed = parseApiError(err);

      if (parsed.status === 404) {
        toast.error(TASK_MESSAGES.DELETE_NOT_FOUND);
        await notifyDeleted();
        onClose();
        return;
      }

      if (parsed.status === 409) {
        setErrorMessage(TASK_MESSAGES.DELETE_CONFLICT);
        setNeedsRefreshClose(true);
        await notifyDeleted();
        return;
      }

      if (parsed.status === 401) {
        setErrorMessage(AUTH_ERROR_MESSAGES.SESSION_EXPIRED);
        return;
      }

      if (parsed.status === 403) {
        setErrorMessage(parsed.message || AUTH_ERROR_MESSAGES.FORBIDDEN);
        return;
      }

      setErrorMessage(parsed.message);
      const isUncertain = parsed.isNetworkError || parsed.isTimeout || parsed.status === null || parsed.status >= 500;
      if (isUncertain) {
        setNeedsRefreshClose(true);
        await notifyDeleted();
      }
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (!open && !deletingRef.current && !isDeleting) {
      onClose();
    }
  };

  const blockWhileDeleting = (event: Event) => {
    if (deletingRef.current || isDeleting) {
      event.preventDefault();
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={handleOpenChange}>
      <DialogContent
        role="alertdialog"
        className="max-w-md"
        hideCloseButton={isDeleting}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancelButtonRef.current?.focus();
        }}
        onEscapeKeyDown={blockWhileDeleting}
        onInteractOutside={blockWhileDeleting}
      >
        <DialogHeader>
          <DialogTitle>업무 삭제</DialogTitle>
          <DialogDescription>선택한 업무를 삭제합니다. 삭제된 업무는 목록에서 제거됩니다.</DialogDescription>
        </DialogHeader>

        {target && (
          <p className="break-words rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900">
            <span className="font-semibold">{target.title}</span> 업무를 삭제하시겠습니까?
          </p>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex-1 space-y-1">
              <p>{errorMessage}</p>
              {needsRefreshClose && <p className="text-xs font-medium text-red-700">{REFRESH_BEFORE_RETRY_MESSAGE}</p>}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button ref={cancelButtonRef} type="button" variant="outline" disabled={isDeleting} onClick={onClose}>
            취소
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={isDeleting || target === null || needsRefreshClose}
            onClick={() => void handleConfirm()}
          >
            {isDeleting ? '삭제 중...' : '삭제'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
