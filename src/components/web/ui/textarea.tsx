import * as React from 'react';

import { cn } from '@/lib/utils';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const TEXTAREA_BASE_CLASS =
  'flex min-h-24 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm leading-relaxed ' +
  'text-slate-900 placeholder:text-slate-400 shadow-xs transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ' +
  'disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => {
  return <textarea ref={ref} className={cn(TEXTAREA_BASE_CLASS, className)} {...props} />;
});

Textarea.displayName = 'Textarea';
