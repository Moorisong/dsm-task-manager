'use client';

import { AlertCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { type FormEvent, useRef, useState } from 'react';

import { Button } from '@/components/web/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/web/ui/card';
import { Input } from '@/components/web/ui/input';
import { Label } from '@/components/web/ui/label';
import { API_ERROR_MESSAGES, APP_NAME, AUTH_ERROR_MESSAGES, ROUTE_PATHS } from '@/lib/constants/ui.constants';
import { loginSchema } from '@/shared/auth/login.schema';

const RATE_LIMITED_ERROR_CODE = 'rate_limited';
const HTTP_TOO_MANY_REQUESTS = 429;
const USERNAME_INPUT_ID = 'login-username';
const PASSWORD_INPUT_ID = 'login-password';
const USERNAME_ERROR_ID = 'login-username-error';
const PASSWORD_ERROR_ID = 'login-password-error';

interface LoginFieldErrors {
  username?: string;
  password?: string;
}

export interface LoginFormProps {
  initialSessionExpired?: boolean;
}

export function LoginForm({ initialSessionExpired = false }: LoginFormProps) {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmitting || submittingRef.current) {
      return;
    }

    setErrorMessage(null);
    setFieldErrors({});

    // password는 공백 보존을 위해 trim하지 않는다.
    const parsed = loginSchema.safeParse({ username, password });
    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const nextFieldErrors: LoginFieldErrors = {
        username: flattened.username?.[0],
        password: flattened.password?.[0],
      };
      setFieldErrors(nextFieldErrors);

      if (nextFieldErrors.username) {
        usernameInputRef.current?.focus();
      } else if (nextFieldErrors.password) {
        passwordInputRef.current?.focus();
      }
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await signIn('credentials', {
        username: parsed.data.username,
        password: parsed.data.password,
        redirect: false,
      });

      if (result?.status === HTTP_TOO_MANY_REQUESTS || result?.code === RATE_LIMITED_ERROR_CODE) {
        setErrorMessage(AUTH_ERROR_MESSAGES.RATE_LIMITED);
        submittingRef.current = false;
        setIsSubmitting(false);
        return;
      }

      if (!result?.error && result?.ok) {
        router.replace(ROUTE_PATHS.TASKS);
        router.refresh();
        return;
      }

      setErrorMessage(AUTH_ERROR_MESSAGES.INVALID_CREDENTIALS);
      submittingRef.current = false;
      setIsSubmitting(false);
    } catch {
      setErrorMessage(API_ERROR_MESSAGES.INTERNAL);
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-slate-50 px-4 py-12">
      <Card className="w-full max-w-sm border-slate-200 bg-white shadow-sm">
        <CardHeader className="items-center pb-4 text-center">
          <p className="text-xs font-semibold tracking-wider text-blue-600 uppercase">DSM</p>
          <CardTitle className="text-xl font-bold text-slate-900">{APP_NAME}</CardTitle>
          <p className="text-sm text-slate-500">계정으로 로그인하여 업무를 관리하세요.</p>
        </CardHeader>

        <CardContent className="space-y-4">
          {initialSessionExpired && !errorMessage && (
            <div
              role="alert"
              className={
                'flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 ' +
                'px-3 py-2.5 text-sm text-amber-900'
              }
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p className="leading-snug">{AUTH_ERROR_MESSAGES.SESSION_EXPIRED}</p>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className={
                'flex items-start gap-2 rounded-md border border-red-200 bg-red-50 ' +
                'px-3 py-2.5 text-sm text-red-900'
              }
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <p className="leading-snug">{errorMessage}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor={USERNAME_INPUT_ID}>아이디</Label>
              <Input
                ref={usernameInputRef}
                id={USERNAME_INPUT_ID}
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  if (fieldErrors.username) {
                    setFieldErrors((prev) => ({ ...prev, username: undefined }));
                  }
                }}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.username)}
                aria-describedby={fieldErrors.username ? USERNAME_ERROR_ID : undefined}
                placeholder="아이디를 입력하세요"
              />
              {fieldErrors.username && (
                <p id={USERNAME_ERROR_ID} role="alert" className="text-xs text-red-600">
                  {fieldErrors.username}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={PASSWORD_INPUT_ID}>비밀번호</Label>
              <Input
                ref={passwordInputRef}
                id={PASSWORD_INPUT_ID}
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? PASSWORD_ERROR_ID : undefined}
                placeholder="비밀번호를 입력하세요"
              />
              {fieldErrors.password && (
                <p id={PASSWORD_ERROR_ID} role="alert" className="text-xs text-red-600">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? '로그인 중...' : '로그인'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
