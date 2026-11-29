import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';
import '../../styles/page-feedback.css';

/** Application-owned messages and recovery actions in a shared accessible surface. */
export function PageFeedback({ className, ...props }: ComponentProps<'main'>) {
  return <main className={cn('ui-page-feedback', className)} {...props} />;
}
