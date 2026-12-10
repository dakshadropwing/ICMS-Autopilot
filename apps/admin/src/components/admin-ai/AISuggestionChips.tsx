'use client';

const SUGGESTION_CHIPS = [
  {
    label: "Give me today's business report",
    prompt: "Give me today's business report.",
  },
  {
    label: 'Show all pending work',
    prompt: "Show me today's pending work across every department, assign priorities, and guide me one by one.",
  },
  {
    label: 'What needs immediate attention?',
    prompt: 'What needs immediate attention right now?',
  },
  {
    label: 'KYC applications pending > 48h',
    prompt: 'Find KYC applications pending for more than 48 hours.',
  },
  {
    label: 'Show overdue CRM leads',
    prompt: 'Show overdue CRM leads and follow-ups.',
  },
  {
    label: 'Explain the pricing engine',
    prompt: 'Explain how the pricing engine works and the difference between gross profit and net profit.',
  },
];

export default function AISuggestionChips({
  onSelect,
  disabled,
}: {
  onSelect: (prompt: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
      {SUGGESTION_CHIPS.map((chip) => (
        <button
          key={chip.label}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(chip.prompt)}
          className="rounded-full border border-white/10 bg-[#121824] px-3.5 py-1.5 text-xs font-medium text-slate-300 transition-all hover:border-emerald-500/40 hover:bg-[#172033] hover:text-white disabled:opacity-50"
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
