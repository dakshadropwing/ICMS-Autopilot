'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { AdminAIHistoryResponse, AdminAIWorkSessionSummary } from '@uniex/api-client';
import AIConversationHistory from './AIConversationHistory';
import FullScreenPortal from '../FullScreenPortal';
import {
  Sparkles,
  SquarePen,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  BarChart3,
  ListTodo,
  ArrowLeft,
  Settings,
  X,
} from 'lucide-react';

export default function AISidebar({
  collapsed,
  mobileOpen,
  portalHomeHref,
  userName,
  userRole,
  history,
  activeSessionId,
  activeWorkSessionId,
  onToggleCollapse,
  onCloseMobile,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onTogglePinConversation,
  onDeleteConversation,
  onResumeWorkSession,
  onTriggerQuickReport,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  portalHomeHref: string;
  userName?: string;
  userRole?: string;
  history: AdminAIHistoryResponse | null;
  activeSessionId: string | null;
  activeWorkSessionId: string | null;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectConversation: (sessionId: string) => void;
  onRenameConversation: (sessionId: string, title: string) => void;
  onTogglePinConversation: (sessionId: string, pinned: boolean) => void;
  onDeleteConversation: (sessionId: string) => void;
  onResumeWorkSession: (workSessionId: string) => void;
  onTriggerQuickReport: (prompt: string) => void;
}) {
  const [search, setSearch] = useState('');

  const workSessions: AdminAIWorkSessionSummary[] = history?.work_sessions ?? [];

  const innerContent = (isCompactRail: boolean) => (
    <div className="flex h-full flex-col bg-[#070A10] text-slate-200">
      {/* Top Brand & Collapse */}
      <div className="flex h-14 items-center justify-between border-b border-white/[0.06] px-3.5">
        {!isCompactRail && (
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1F7A3D] text-white shadow-sm">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-white">ICMS-AUTOPILOT</span>
          </div>
        )}

        <button
          type="button"
          onClick={mobileOpen ? onCloseMobile : onToggleCollapse}
          aria-label={isCompactRail ? 'Expand sidebar' : 'Collapse sidebar'}
          className="mx-auto rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white lg:mx-0"
        >
          {mobileOpen ? (
            <X className="h-4 w-4" />
          ) : isCompactRail ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Primary Action: New Chat */}
      <div className="p-2.5">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (mobileOpen) onCloseMobile();
          }}
          title="New Chat"
          className={`flex w-full items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-[#1F7A3D]/15 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1F7A3D]/25 ${
            isCompactRail ? 'justify-center px-0' : ''
          }`}
        >
          <SquarePen className="h-4 w-4 shrink-0 text-emerald-400" />
          {!isCompactRail && <span>New Chat</span>}
        </button>
      </div>

      {isCompactRail ? (
        <div className="flex flex-1 flex-col items-center gap-2 pt-2">
          <button
            type="button"
            title="Daily Report"
            onClick={() => onTriggerQuickReport("Give me today's business report.")}
            className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] hover:text-white"
          >
            <BarChart3 className="h-4 w-4" />
          </button>
          {workSessions[0] && (
            <button
              type="button"
              title="Resume Latest Work Session"
              onClick={() => onResumeWorkSession(workSessions[0]!.session_id)}
              className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] hover:text-white"
            >
              <ListTodo className="h-4 w-4" />
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto px-2.5 pb-4">
          {/* Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations"
              className="w-full rounded-lg border border-white/[0.07] bg-[#0D121D] py-1.5 pl-8 pr-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500/40 focus:outline-none"
            />
          </div>

          {/* Reports shortcuts */}
          <div className="space-y-1">
            <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Reports
            </p>
            <button
              type="button"
              onClick={() => {
                onTriggerQuickReport("Give me today's business report.");
                if (mobileOpen) onCloseMobile();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-300 hover:bg-white/[0.05] hover:text-white"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Today&apos;s Report</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onTriggerQuickReport('Compare today with yesterday across every department.');
                if (mobileOpen) onCloseMobile();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-300 hover:bg-white/[0.05] hover:text-white"
            >
              <BarChart3 className="h-3.5 w-3.5 text-blue-400" />
              <span>Compare vs Yesterday</span>
            </button>
          </div>

          {/* Work Sessions */}
          {workSessions.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Work Sessions
              </p>
              {workSessions.slice(0, 4).map((ws) => (
                <button
                  key={ws.session_id}
                  type="button"
                  onClick={() => {
                    onResumeWorkSession(ws.session_id);
                    if (mobileOpen) onCloseMobile();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    ws.session_id === activeWorkSessionId
                      ? 'bg-emerald-500/15 text-emerald-200'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ListTodo className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{ws.title || 'Operations Queue'}</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold">
                    {ws.progress.completed_tasks}/{ws.progress.total_tasks}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Conversation History (Pinned + Recent) */}
          <AIConversationHistory
            conversations={history?.conversations ?? []}
            activeSessionId={activeSessionId}
            searchQuery={search}
            onSelect={(sid) => {
              onSelectConversation(sid);
              if (mobileOpen) onCloseMobile();
            }}
            onRename={onRenameConversation}
            onTogglePin={onTogglePinConversation}
            onDelete={onDeleteConversation}
          />
        </div>
      )}

      {/* Bottom: Back to Portal & Profile */}
      <div className="space-y-1 border-t border-white/[0.06] p-2.5">
        <Link
          href={portalHomeHref}
          title="Back to Admin Portal"
          className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white ${
            isCompactRail ? 'justify-center px-0' : ''
          }`}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          {!isCompactRail && <span>Back to Admin Portal</span>}
        </Link>

        {!isCompactRail && (
          <div className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-400">
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-200">{userName || 'Admin'}</p>
              <p className="text-[10px] uppercase tracking-wide text-slate-500">{userRole || 'staff'}</p>
            </div>
            <Link href="/settings" title="Settings" className="rounded p-1 hover:bg-white/[0.06] hover:text-white">
              <Settings className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent collapsible rail */}
      <aside
        className={`hidden shrink-0 border-r border-white/[0.07] transition-all duration-200 lg:block ${
          collapsed ? 'w-14' : 'w-[272px]'
        }`}
      >
        {innerContent(collapsed)}
      </aside>

      {/* Mobile slide-out drawer */}
      {mobileOpen && (
        <FullScreenPortal>
          <div className="fixed inset-0 z-[60] flex lg:hidden">
            <div className="fixed inset-0 bg-black/60" onClick={onCloseMobile} />
            <aside className="relative z-10 h-full w-72 border-r border-white/10">
              {innerContent(false)}
            </aside>
          </div>
        </FullScreenPortal>
      )}
    </>
  );
}
