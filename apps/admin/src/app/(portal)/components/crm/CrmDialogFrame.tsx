"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@uniex/shared-ui";
import PortalModal from "../PortalModal";
import { TONES, type Tone } from "./CrmDashboardPanels";

export const crmFormControlClass =
  "min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-60";

export default function CrmDialogFrame({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  busy = false,
  tone = "sky",
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  busy?: boolean;
  tone?: Tone;
}) {
  return (
    <PortalModal
      variant="compact"
      ariaLabel={title}
      onClose={busy ? undefined : onClose}
    >
      <section
        className={cn(
          "@container flex max-h-[90dvh] w-full min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm",
          wide ? "max-w-3xl" : "max-w-xl",
        )}
      >
        <header
          className={cn(
            "flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-default)] px-4 py-3",
            TONES[tone].tint,
          )}
        >
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-subtle)]">{subtitle}</p>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={busy}
            className="shrink-0 rounded-md p-1.5 text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto p-4">{children}</div>
      </section>
    </PortalModal>
  );
}
