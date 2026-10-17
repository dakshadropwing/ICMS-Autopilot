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
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            {title}
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            {description}
          </p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>

      {children}
    </div>
  );
}
