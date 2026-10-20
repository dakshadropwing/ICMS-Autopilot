import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

interface Breadcrumb {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  breadcrumb?: Breadcrumb[];
}

export function PageHeader({ title, subtitle, actions, breadcrumb }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 mb-6">
      <div className="min-w-0">
        {breadcrumb && breadcrumb.length > 0 && (
          <nav className="flex items-center gap-1 text-xs font-medium text-[var(--text-3)] mb-1.5 flex-wrap">
            {breadcrumb.map((crumb, i) => (
              <React.Fragment key={i}>
                {i > 0 && <ChevronRight size={12} className="text-[var(--text-4)] shrink-0" />}
                {crumb.href ? (
                  <Link href={crumb.href} className="hover:text-[var(--text-1)] transition-colors">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={i === breadcrumb.length - 1 ? 'text-[var(--text-1)] font-semibold' : ''}>
                    {crumb.label}
                  </span>
                )}
              </React.Fragment>
            ))}
          </nav>
        )}
        <h1 className="text-xl md:text-2xl font-bold text-[var(--text-1)] tracking-tight leading-tight truncate">{title}</h1>
        {subtitle && (
          <p className="text-sm text-[var(--text-3)] mt-1 leading-normal">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-wrap sm:shrink-0 pt-0.5">
          {actions}
        </div>
      )}
    </div>
  );
}

