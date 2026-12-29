import * as React from 'react';

import { cn } from '@/lib/utils';

export type ButtonVariant = 'default' | 'secondary' | 'outline' | 'destructive' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BUTTON_BASE_CLASS =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ' +
  'disabled:pointer-events-none disabled:opacity-50';

const BUTTON_VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: 'bg-blue-600 text-white shadow-xs hover:bg-blue-700',
  secondary: 'bg-slate-100 text-slate-900 hover:bg-slate-200',
  outline: 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50',
  destructive: 'bg-red-600 text-white shadow-xs hover:bg-red-700',
  ghost: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
};

const BUTTON_SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs leading-4',
  md: 'h-10 px-4 text-sm leading-5',
  lg: 'h-11 px-6 text-sm leading-5',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(BUTTON_BASE_CLASS, BUTTON_VARIANT_CLASS[variant], BUTTON_SIZE_CLASS[size], className)}
        {...props}
      />
    );
  },
);

Button.displayName = 'Button';
