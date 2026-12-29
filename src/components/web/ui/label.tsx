import * as React from 'react';

import { cn } from '@/lib/utils';

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

const LABEL_BASE_CLASS = 'block text-sm font-medium leading-none text-slate-800 peer-disabled:opacity-60';

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(({ className, ...props }, ref) => {
  return <label ref={ref} className={cn(LABEL_BASE_CLASS, className)} {...props} />;
});

Label.displayName = 'Label';
