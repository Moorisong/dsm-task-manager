import axios from 'axios';

import { AUTH_ERROR_MESSAGES, READ_TIMEOUT_MS } from '@/lib/constants/ui.constants';

export const SESSION_EXPIRED_EVENT = 'dsm:session-expired';

export interface SessionExpiredEventDetail {
  message: string;
}

export const apiClient = axios.create({
  baseURL: '',
  timeout: READ_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
  },
});

function notifySessionExpired(): void {
  if (typeof window === 'undefined') {
    return;
  }

  const event = new CustomEvent<SessionExpiredEventDetail>(SESSION_EXPIRED_EVENT, {
    detail: { message: AUTH_ERROR_MESSAGES.SESSION_EXPIRED },
  });
  window.dispatchEvent(event);
}

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      notifySessionExpired();
    }

    return Promise.reject(error);
  },
);
