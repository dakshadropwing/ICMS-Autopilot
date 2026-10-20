import { ReactNode } from 'react';
import { Button } from '@uniex/shared-ui';

interface OperationsPageHeaderProps {
  title: string;
  description: string;
  actions?: ReactNode;
  children?: ReactNode;
}

export default function OperationsPageHeader({
  title,
  description,
  actions,
  children,
}: OperationsPageHeaderProps) {
  return (
    <div className="crm-smooth flex flex-col gap-4 mb-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>


      {children}
    </div>
  );
}
