'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { API_ERROR_MESSAGES, READ_TIMEOUT_MS } from '@/lib/constants/ui.constants';
import { TASK_STATUS, type TaskStatus } from '@/shared/task/task-status';
import type { TaskSummary } from '@/shared/task/task.types';
import type { UserSummary } from '@/shared/user/user.types';

const TASKS_API_PATH = '/api/tasks';
const USERS_API_PATH = '/api/users';

const VALID_TASK_STATUSES: ReadonlySet<string> = new Set<string>([
  TASK_STATUS.PENDING,
  TASK_STATUS.IN_PROGRESS,
  TASK_STATUS.COMPLETED,
]);

export interface UseTaskListResult {
  tasks: TaskSummary[];
  users: UserSummary[];
  isLoading: boolean;
  error: string | null;
  isUsersLoading: boolean;
  usersError: string | null;
  refetchTasks: (options?: { silent?: boolean }) => Promise<boolean>;
  refetchUsers: () => Promise<void>;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && VALID_TASK_STATUSES.has(value);
}

function isTaskSummary(value: unknown): value is TaskSummary {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.assigneeId === 'string' &&
    typeof value.assigneeName === 'string' &&
    typeof value.dueDate === 'string' &&
    isTaskStatus(value.status) &&
    typeof value.version === 'number'
  );
}

function isUserSummary(value: unknown): value is UserSummary {
  if (!isRecord(value)) {
    return false;
  }

  return typeof value.id === 'string' && typeof value.displayName === 'string';
}

function extractTasks(data: unknown): TaskSummary[] | null {
  if (!isRecord(data) || !Array.isArray(data.tasks) || !data.tasks.every(isTaskSummary)) {
    return null;
  }

  return data.tasks;
}

function extractUsers(data: unknown): UserSummary[] | null {
  if (!isRecord(data) || !Array.isArray(data.users) || !data.users.every(isUserSummary)) {
    return null;
  }

  return data.users;
}

export function useTaskList(assigneeId: string): UseTaskListResult {
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUsersLoading, setIsUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);

  const taskRequestSeqRef = useRef(0);
  const taskAbortRef = useRef<AbortController | null>(null);
  const usersRequestSeqRef = useRef(0);
  const usersAbortRef = useRef<AbortController | null>(null);

  const refetchTasks = useCallback(
    async (options?: { silent?: boolean }): Promise<boolean> => {
      const silent = options?.silent === true;
      taskAbortRef.current?.abort();
      const controller = new AbortController();
      taskAbortRef.current = controller;

      const seq = taskRequestSeqRef.current + 1;
      taskRequestSeqRef.current = seq;

      if (!silent) {
        setIsLoading(true);
        setError(null);
      }

      try {
        const normalizedAssigneeId = assigneeId.trim();
        const response = await apiClient.get<unknown>(TASKS_API_PATH, {
          params: normalizedAssigneeId ? { assigneeId: normalizedAssigneeId } : undefined,
          timeout: READ_TIMEOUT_MS,
          signal: controller.signal,
        });

        if (seq !== taskRequestSeqRef.current) {
          return true;
        }

        const nextTasks = extractTasks(response.data);
        if (!nextTasks) {
          if (!silent) {
            setTasks([]);
            setError(API_ERROR_MESSAGES.INTERNAL);
          }
          return false;
        }

        setTasks(nextTasks);
        setError(null);
        return true;
      } catch (err: unknown) {
        if (isCanceledError(err) || seq !== taskRequestSeqRef.current) {
          return true;
        }

        const parsed = parseApiError(err);
        if (!silent) {
          setTasks([]);
          setError(parsed.message);
        }
        return false;
      } finally {
        if (seq === taskRequestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [assigneeId],
  );

  const refetchUsers = useCallback(async (): Promise<void> => {
    usersAbortRef.current?.abort();
    const controller = new AbortController();
    usersAbortRef.current = controller;

    const seq = usersRequestSeqRef.current + 1;
    usersRequestSeqRef.current = seq;

    setIsUsersLoading(true);
    setUsersError(null);

    try {
      const response = await apiClient.get<unknown>(USERS_API_PATH, {
        timeout: READ_TIMEOUT_MS,
        signal: controller.signal,
      });

      if (seq !== usersRequestSeqRef.current) {
        return;
      }

      const nextUsers = extractUsers(response.data);
      if (!nextUsers) {
        setUsersError(API_ERROR_MESSAGES.INTERNAL);
        return;
      }

      setUsers(nextUsers);
      setUsersError(null);
    } catch (err: unknown) {
      if (isCanceledError(err) || seq !== usersRequestSeqRef.current) {
        return;
      }

      const parsed = parseApiError(err);
      setUsersError(parsed.message);
    } finally {
      if (seq === usersRequestSeqRef.current) {
        setIsUsersLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refetchTasks();

    return () => {
      taskAbortRef.current?.abort();
    };
  }, [refetchTasks]);

  useEffect(() => {
    void refetchUsers();

    return () => {
      usersAbortRef.current?.abort();
    };
  }, [refetchUsers]);

  return {
    tasks,
    users,
    isLoading,
    error,
    isUsersLoading,
    usersError,
    refetchTasks,
    refetchUsers,
  };
}
