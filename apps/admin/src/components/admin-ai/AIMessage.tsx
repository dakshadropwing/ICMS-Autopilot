'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import type { AdminAIChatResponse, AdminAIPriorityLevel } from '@uniex/api-client';
import AIDailyReportCard from './AIDailyReportCard';
import AITaskCard from './AITaskCard';
import AIActionConfirmation from './AIActionConfirmation';
import AISecureHandoffCard from './AISecureHandoffCard';
import { Bot, BookOpen, ExternalLink, ListTodo, AlertTriangle } from 'lucide-react';

export interface AdminConversationTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  intent?: string | null;
  status?: string | null;
  response?: AdminAIChatResponse;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRegex = /(\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const tok = match[0];
    if (tok.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)$/.exec(tok);
      if (m) {
        const label = m[1] ?? '';
        const href = m[2] ?? '#';
        parts.push(
          href.startsWith('/') ? (
            <Link key={k++} href={href} className="text-emerald-300 underline hover:text-emerald-200">
              {label}
            </Link>
          ) : (
            <a key={k++} href={href} target="_blank" rel="noopener noreferrer" className="text-emerald-300 underline hover:text-emerald-200">
              {label}
            </a>
          ),
        );
      } else {
        parts.push(tok);
      }
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      parts.push(
        <code key={k++} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-emerald-300">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      parts.push(
        <strong key={k++} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>,
      );
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      parts.push(
        <em key={k++} className="italic text-slate-300">
          {tok.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function renderMarkdownBlocks(markdown: string): ReactNode {
  const lines = (markdown || '').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let keyIdx = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';

    // Fenced code blocks
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre key={keyIdx++} className="my-2 overflow-x-auto rounded-xl border border-white/10 bg-[#070A10] p-3 font-mono text-xs text-slate-200">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Markdown pipe tables
    if (line.trim().startsWith('|') && i + 1 < lines.length && (lines[i + 1] ?? '').includes('---')) {
      const headerCells = line.split('|').map((c) => c.trim()).filter(Boolean);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        bodyRows.push((lines[i] ?? '').split('|').map((c) => c.trim()).filter(Boolean));
        i += 1;
      }
      blocks.push(
        <div key={keyIdx++} className="my-2.5 overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/[0.04] text-slate-300">
              <tr>
                {headerCells.map((h, ci) => (
                  <th key={ci} className="px-3 py-2 font-semibold">{renderInlineMarkdown(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-slate-300">{renderInlineMarkdown(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Horizontal rule
    if (line.trim() === '---') {
      blocks.push(<hr key={keyIdx++} className="my-3 border-white/10" />);
      i += 1;
      continue;
    }

    // Headings
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (hMatch) {
      const title = hMatch[2] ?? '';
      blocks.push(
        <h4 key={keyIdx++} className="mt-2.5 mb-1 text-sm font-semibold text-white">
          {renderInlineMarkdown(title)}
        </h4>,
      );
      i += 1;
      continue;
    }

    // Unordered list block
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={keyIdx++} className="my-1.5 list-disc space-y-1 pl-5 text-slate-200">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    blocks.push(
      <p key={keyIdx++} className="my-1 leading-relaxed text-slate-200">
        {renderInlineMarkdown(line)}
      </p>,
    );
    i += 1;
  }

  return blocks;
}

export default function AIMessage({
  turn,
  busy = false,
  onConfirmAction,
  onCancelAction,
  onExecuteTask,
  onVerifyTask,
  onSkipTask,
  onDeferTask,
  onPrioritizeTask,
  onOpenQueueDrawer,
  onQuickPrompt,
}: {
  turn: AdminConversationTurn;
  busy?: boolean;
  onConfirmAction: (actionId: string) => void;
  onCancelAction: (actionId: string) => void;
  onExecuteTask: (taskId: string) => void;
  onVerifyTask: (taskId: string) => void;
  onSkipTask: (taskId: string) => void;
  onDeferTask: (taskId: string, reason: string) => void;
  onPrioritizeTask: (taskId: string, priority: AdminAIPriorityLevel) => void;
  onOpenQueueDrawer: () => void;
  onQuickPrompt: (prompt: string) => void;
}) {
  if (turn.role === 'user') {
    return (
      <div className="flex justify-end py-2">
        <div className="max-w-[82%] rounded-2xl border border-white/[0.06] bg-[#1A2233] px-4 py-2.5 text-sm leading-relaxed text-white">
          <p className="whitespace-pre-wrap">{turn.content}</p>
        </div>
      </div>
    );
  }

  const res = turn.response;
  const routeSuggestions: Array<{ label: string; url: string }> = [];
  if (res?.tool_results) {
    for (const tr of res.tool_results) {
      if (Array.isArray(tr['routes'])) {
        for (const r of tr['routes'] as Array<{ label?: string; url?: string }>) {
          if (r.label && r.url) routeSuggestions.push({ label: r.label, url: r.url });
        }
      }
    }
  }

  return (
    <div className="flex items-start gap-3 py-3">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-500/30 bg-[#1F7A3D]/20 text-emerald-400">
        <Bot className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1 space-y-2 text-sm break-words">
        {(turn.status === 'forbidden' || turn.status === 'unavailable' || turn.status === 'error') && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
            <AlertTriangle className="h-3 w-3" />
            {turn.status}
          </div>
        )}

        <div className="prose-invert max-w-full min-w-0 break-words">{renderMarkdownBlocks(turn.content)}</div>

        {res?.report && (
          <AIDailyReportCard
            report={res.report}
            onAskCompareYesterday={() => onQuickPrompt('Compare today with yesterday across all departments.')}
          />
        )}

        {res?.pending_work && res.pending_work.total > 0 && (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#121824] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-white">
                  {res.pending_work.total} Actionable Task(s)
                </span>
                <span className="text-slate-400">
                  P0: {res.pending_work.priority_distribution['P0'] ?? 0} • P1: {res.pending_work.priority_distribution['P1'] ?? 0} • P2: {res.pending_work.priority_distribution['P2'] ?? 0} • P3: {res.pending_work.priority_distribution['P3'] ?? 0}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenQueueDrawer}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10"
              >
                <ListTodo className="h-3 w-3 text-emerald-400" />
                Open Task Drawer
              </button>
            </div>
          </div>
        )}

        {res?.insights && res.insights.items.length > 0 && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {res.insights.items.slice(0, 4).map((ins) => (
              <div key={ins.insight_id} className="rounded-xl border border-white/10 bg-[#121824] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                    {ins.severity}
                  </span>
                  <span className="text-[11px] text-slate-400">{ins.department}</span>
                </div>
                <p className="mt-1.5 font-semibold text-white">{ins.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{ins.recommended_action}</p>
              </div>
            ))}
          </div>
        )}

        {res?.current_task && (
          <AITaskCard
            task={res.current_task}
            busy={busy}
            onExecute={onExecuteTask}
            onVerify={onVerifyTask}
            onSkip={onSkipTask}
            onDefer={onDeferTask}
            onPrioritize={onPrioritizeTask}
          />
        )}

        {res?.pending_action && res.pending_action.status === 'pending' && (
          <AIActionConfirmation
            action={res.pending_action}
            busy={busy}
            onConfirm={onConfirmAction}
            onCancel={onCancelAction}
          />
        )}

        {res?.secure_handoff && (
          <AISecureHandoffCard
            title={res.secure_handoff.title}
            recordUrl={res.secure_handoff.record_url}
            reason={res.secure_handoff.reason}
            verifying={busy}
            onVerify={() => onVerifyTask(res.secure_handoff!.task_id)}
          />
        )}

        {res?.options && res.options.length > 0 && (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#121824] p-3 text-xs">
            <p className="mb-1.5 font-semibold text-slate-200">Carrier Options</p>
            <div className="space-y-1">
              {res.options.slice(0, 5).map((opt, idx) => (
                <div key={idx} className="flex justify-between text-slate-300">
                  <span>
                    {String(opt['carrier_name'] ?? opt['courier'] ?? 'Carrier')}{' '}
                    {String(opt['service_name'] ?? opt['service'] ?? '')}
                  </span>
                  <span className="font-semibold text-white">
                    ₹{Number(opt['total_price'] ?? opt['customer_total'] ?? 0).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {res?.knowledge_sources && res.knowledge_sources.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-400">
            <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
            {res.knowledge_sources.map((src) => (
              <span key={src.id} className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5">
                {src.title}
              </span>
            ))}
          </div>
        )}

        {routeSuggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {routeSuggestions.map((r) => (
              <Link
                key={r.url}
                href={r.url}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-blue-300 hover:bg-white/[0.08]"
              >
                {r.label} <ExternalLink className="h-3 w-3" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
