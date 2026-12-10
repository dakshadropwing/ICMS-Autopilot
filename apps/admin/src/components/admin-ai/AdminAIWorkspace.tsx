'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  adminAiApi,
  type AdminAIActionRecord,
  type AdminAIHistoryResponse,
  type AdminAIPriorityLevel,
  type AdminAIWorkSession,
} from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { landingPathFor } from '@/lib/navAccess';
import AISidebar from './AISidebar';
import AIConversation from './AIConversation';
import AIWorkSessionIndicator from './AIWorkSessionIndicator';
import AITaskQueueDrawer from './AITaskQueueDrawer';
import type { AdminConversationTurn } from './AIMessage';
import {
  Building2,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  PanelLeftOpen,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  User as UserIcon,
} from 'lucide-react';

export default function AdminAIWorkspace() {
  const { user } = useAuth();
  const { config } = useTenantConfig();
  const tenantDisplayName = config?.branding?.white_label_portal_name || config?.company_name || 'ICMS-AUTOPILOT';

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [fullscreenMode, setFullscreenMode] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem('icms_ai_fullscreen');
      if (saved === 'false') setFullscreenMode(false);
    } catch { /* ignore */ }
  }, []);

  const handleToggleFullscreen = () => {
    const next = !fullscreenMode;
    setFullscreenMode(next);
    try {
      window.sessionStorage.setItem('icms_ai_fullscreen', String(next));
    } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('icms:ai-fullscreen', { detail: { fullscreen: next } }));
    if (!next && window.innerWidth < 1024) {
      window.dispatchEvent(new CustomEvent('icms:open-portal-nav'));
    }
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const [renamingHeader, setRenamingHeader] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState('');

  const [history, setHistory] = useState<AdminAIHistoryResponse | null>(null);
  const [workSession, setWorkSession] = useState<AdminAIWorkSession | null>(null);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState('New Conversation');
  const [activePinned, setActivePinned] = useState(false);
  const [turns, setTurns] = useState<AdminConversationTurn[]>([]);
  const [composerValue, setComposerValue] = useState('');
  const [sending, setSending] = useState(false);
  const [busyTask, setBusyTask] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<AdminAIActionRecord | null>(null);
  const [secureHandoff, setSecureHandoff] = useState<{
    required: boolean;
    task_id: string;
    title: string;
    record_url: string;
    reason: string;
  } | null>(null);

  const cancelledSendRef = useRef(false);

  const persistActiveSessionId = useCallback((sid: string | null) => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (sid) {
        sessionStorage.setItem('uniex_admin_ai_active_session', sid);
        url.searchParams.set('session', sid);
      } else {
        sessionStorage.removeItem('uniex_admin_ai_active_session');
        url.searchParams.delete('session');
      }
      window.history.replaceState({}, '', url.pathname + url.search);
    } catch {
      /* ignore */
    }
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const hist = await adminAiApi.getHistory();
      setHistory(hist);
      // Restore previously open conversation after browser refresh if still present
      let savedSid: string | null = null;
      if (typeof window !== 'undefined') {
        try {
          savedSid =
            new URLSearchParams(window.location.search).get('session') ||
            sessionStorage.getItem('uniex_admin_ai_active_session');
        } catch {
          savedSid = null;
        }
      }
      if (savedSid && hist.conversations.some((c) => c.session_id === savedSid)) {
        try {
          const data = await adminAiApi.getConversationMessages(savedSid);
          setActiveSessionId(data.session_id);
          setActiveTitle(data.title || 'Conversation');
          setActivePinned(Boolean(data.pinned));
          setTurns(
            data.messages.map((m) => ({
              id: String(m.id),
              role: m.role,
              content: m.content,
              intent: m.intent,
            })),
          );
          if (data.work_session_id) {
            try {
              const ws = await adminAiApi.getWorkSession(data.work_session_id);
              setWorkSession(ws);
              return;
            } catch {
              /* fall through to open work session */
            }
          }
        } catch {
          persistActiveSessionId(null);
        }
      }
      // Restore active unfinished server work session automatically if one exists
      const openWs = hist.work_sessions.find((w) => w.status === 'active' || w.status === 'paused');
      if (openWs) {
        const resumed = await adminAiApi.getWorkSession(openWs.session_id);
        setWorkSession(resumed);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load Admin AI history.');
    }
  }, [user, persistActiveSessionId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const refreshHistoryOnly = useCallback(async () => {
    try {
      const hist = await adminAiApi.getHistory();
      setHistory(hist);
    } catch {
      /* silent */
    }
  }, []);

  const handleNewChat = () => {
    setActiveSessionId(null);
    persistActiveSessionId(null);
    setActiveTitle('New Conversation');
    setActivePinned(false);
    setTurns([]);
    setPendingAction(null);
    setSecureHandoff(null);
    setErrorMessage(null);
    setMenuOpen(false);
  };

  const handleSelectConversation = async (sessionId: string) => {
    setErrorMessage(null);
    setMenuOpen(false);
    try {
      const data = await adminAiApi.getConversationMessages(sessionId);
      setActiveSessionId(data.session_id);
      persistActiveSessionId(data.session_id);
      setActiveTitle(data.title || 'Conversation');
      setActivePinned(Boolean(data.pinned));
      setTurns(
        data.messages.map((m) => ({
          id: String(m.id),
          role: m.role,
          content: m.content,
          intent: m.intent,
        })),
      );
      if (data.work_session_id) {
        try {
          const ws = await adminAiApi.resumeWorkSession(data.work_session_id);
          setWorkSession(ws);
        } catch {
          /* work session may belong to older run */
        }
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load conversation.');
    }
  };

  const handleRenameConversation = async (sessionId: string, title: string) => {
    try {
      const res = await adminAiApi.updateConversation(sessionId, { title });
      if (sessionId === activeSessionId) {
        setActiveTitle(res.title || title);
      }
      await refreshHistoryOnly();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to rename conversation.');
    }
  };

  const handleTogglePin = async (sessionId: string, pinned: boolean) => {
    try {
      await adminAiApi.updateConversation(sessionId, { pinned });
      if (sessionId === activeSessionId) {
        setActivePinned(pinned);
      }
      await refreshHistoryOnly();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update pin status.');
    }
  };

  const handleDeleteConversation = async (sessionId: string) => {
    try {
      await adminAiApi.deleteConversation(sessionId);
      if (sessionId === activeSessionId) {
        handleNewChat();
      }
      await refreshHistoryOnly();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete conversation.');
    }
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? composerValue).trim();
    if (!text || sending) return;

    cancelledSendRef.current = false;
    setErrorMessage(null);
    if (!overrideText) setComposerValue('');

    const userTurnId = `u_${Date.now()}`;
    setTurns((prev) => [...prev, { id: userTurnId, role: 'user', content: text }]);
    if (!activeSessionId && activeTitle === 'New Conversation') {
      setActiveTitle(text.length > 52 ? `${text.slice(0, 52)}...` : text);
    }
    setSending(true);

    try {
      const res = await adminAiApi.chat({
        message: text,
        session_id: activeSessionId,
        work_session_id: workSession?.session_id,
      });
      if (cancelledSendRef.current) return;

      setActiveSessionId(res.session_id);
      persistActiveSessionId(res.session_id);
      if (res.work_session) setWorkSession(res.work_session);
      setPendingAction(res.pending_action ?? null);
      setSecureHandoff(res.secure_handoff ?? null);

      setTurns((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          intent: res.intent,
          status: res.status,
          response: res,
        },
      ]);
      void refreshHistoryOnly();
    } catch (err: unknown) {
      if (cancelledSendRef.current) return;
      const msg = err instanceof Error ? err.message : 'Unable to process request.';
      setErrorMessage(msg);
      setTurns((prev) => [
        ...prev,
        { id: `e_${Date.now()}`, role: 'assistant', content: msg, intent: 'error', status: 'error' },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleStop = () => {
    cancelledSendRef.current = true;
    setSending(false);
  };

  const handleResumeWorkSession = async (wsId: string) => {
    setBusyTask(true);
    setErrorMessage(null);
    try {
      const ws = await adminAiApi.resumeWorkSession(wsId);
      setWorkSession(ws);
      setDrawerOpen(true);
      if (ws.resumed_summary) {
        setTurns((prev) => [
          ...prev,
          {
            id: `res_${Date.now()}`,
            role: 'assistant',
            content: ws.resumed_summary!,
            intent: 'task_execution',
            status: 'ok',
          },
        ]);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to resume work session.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleNewWorkSession = async () => {
    setBusyTask(true);
    try {
      const ws = await adminAiApi.createWorkSession({
        conversation_session_id: activeSessionId ?? undefined,
      });
      setWorkSession(ws);
      setPendingAction(null);
      setSecureHandoff(null);
      await refreshHistoryOnly();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start work session.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleTogglePause = async () => {
    if (!workSession) return;
    setBusyTask(true);
    try {
      const updated =
        workSession.status === 'paused'
          ? await adminAiApi.resumeWorkSession(workSession.session_id)
          : await adminAiApi.pauseWorkSession(workSession.session_id);
      setWorkSession(updated);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update work session state.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleExecuteTask = async (taskId: string) => {
    setBusyTask(true);
    setErrorMessage(null);
    try {
      const res = await adminAiApi.executeTask(taskId, {
        work_session_id: workSession?.session_id,
      });
      setWorkSession(res.work_session);
      setPendingAction(res.pending_action ?? null);
      setSecureHandoff(res.secure_handoff ?? null);
      setTurns((prev) => [
        ...prev,
        {
          id: `exec_${Date.now()}`,
          role: 'assistant',
          content: res.message,
          intent: 'task_execution',
          status: res.pending_action ? 'needs_confirmation' : 'ok',
          response: {
            reply: res.message,
            session_id: activeSessionId || 'pending',
            intent: 'task_execution',
            status: res.pending_action ? 'needs_confirmation' : 'ok',
            work_session: res.work_session,
            current_task: res.task,
            pending_action: res.pending_action,
            secure_handoff: res.secure_handoff,
            knowledge_sources: [],
            tool_results: [],
            options: [],
            staff_breakdown: [],
            requires_ceo_approval: false,
          },
        },
      ]);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Task execution request failed.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleConfirmAction = async (actionId: string) => {
    setBusyTask(true);
    setErrorMessage(null);
    try {
      const res = await adminAiApi.confirmAction(actionId, {});
      setWorkSession(res.work_session);
      setPendingAction(res.pending_action ?? null);
      setSecureHandoff(null);
      setTurns((prev) => [
        ...prev,
        {
          id: `conf_${Date.now()}`,
          role: 'assistant',
          content: res.message,
          intent: 'task_execution',
          status: res.verified ? 'action_taken' : 'error',
          response: res.work_session.current_task
            ? {
                reply: res.message,
                session_id: activeSessionId || 'pending',
                intent: 'task_execution',
                status: 'action_taken',
                work_session: res.work_session,
                current_task: res.work_session.current_task,
                pending_action: res.pending_action,
                knowledge_sources: [],
                tool_results: [],
                options: [],
                staff_breakdown: [],
                requires_ceo_approval: false,
              }
            : undefined,
        },
      ]);
      void refreshHistoryOnly();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to execute confirmed action.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleCancelAction = async (actionId: string) => {
    setBusyTask(true);
    try {
      const cancelled = await adminAiApi.cancelAction(actionId);
      setPendingAction(cancelled);
      setTurns((prev) => [
        ...prev,
        {
          id: `can_${Date.now()}`,
          role: 'assistant',
          content: `Cancelled pending action: ${cancelled.summary}`,
          intent: 'task_execution',
          status: 'cancelled',
        },
      ]);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to cancel action.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleVerifyTask = async (taskId: string) => {
    setBusyTask(true);
    try {
      const res = await adminAiApi.verifyTask(taskId, workSession?.session_id);
      setWorkSession(res.work_session);
      if (res.verified) {
        setSecureHandoff(null);
      }
      setTurns((prev) => [
        ...prev,
        {
          id: `ver_${Date.now()}`,
          role: 'assistant',
          content: res.message,
          intent: 'task_verification',
          status: res.verified ? 'ok' : 'pending',
        },
      ]);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleSkipTask = async (taskId: string) => {
    setBusyTask(true);
    try {
      const res = await adminAiApi.skipTask(taskId, { work_session_id: workSession?.session_id });
      setWorkSession(res.work_session);
      setPendingAction(null);
      setSecureHandoff(null);
      setTurns((prev) => [
        ...prev,
        { id: `skp_${Date.now()}`, role: 'assistant', content: res.message, intent: 'task_execution', status: 'ok' },
      ]);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to skip task.');
    } finally {
      setBusyTask(false);
    }
  };

  const handleDeferTask = async (taskId: string, reason: string) => {
    setBusyTask(true);
    try {
      const res = await adminAiApi.deferTask(taskId, {
        reason,
        defer_hours: 24,
        work_session_id: workSession?.session_id,
      });
      setWorkSession(res.work_session);
      setPendingAction(null);
      setSecureHandoff(null);
      setTurns((prev) => [
        ...prev,
        { id: `def_${Date.now()}`, role: 'assistant', content: res.message, intent: 'task_execution', status: 'ok' },
      ]);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to defer task.');
    } finally {
      setBusyTask(false);
    }
  };

  const handlePrioritizeTask = async (taskId: string, priority: AdminAIPriorityLevel) => {
    setBusyTask(true);
    try {
      const res = await adminAiApi.prioritizeTask(taskId, {
        priority,
        work_session_id: workSession?.session_id,
      });
      setWorkSession(res.work_session);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update priority.');
    } finally {
      setBusyTask(false);
    }
  };

  const portalHomeHref = landingPathFor(user?.role);

  return (
    <div className="flex h-full min-h-0 flex-1 w-full overflow-hidden bg-[#0B0F17] text-slate-100">
      <AISidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        portalHomeHref={portalHomeHref}
        userName={user?.full_name || user?.email}
        userRole={user?.role}
        history={history}
        activeSessionId={activeSessionId}
        activeWorkSessionId={workSession?.session_id ?? null}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={(sid) => void handleSelectConversation(sid)}
        onRenameConversation={(sid, title) => void handleRenameConversation(sid, title)}
        onTogglePinConversation={(sid, pinned) => void handleTogglePin(sid, pinned)}
        onDeleteConversation={(sid) => void handleDeleteConversation(sid)}
        onResumeWorkSession={(wsId) => void handleResumeWorkSession(wsId)}
        onTriggerQuickReport={(prompt) => void handleSend(prompt)}
      />

      {/* Main Conversational Column */}
      <div className="flex min-w-0 min-h-0 flex-1 flex-col">
        {/* Streamlined Single Top Header Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0B0F17]/95 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open conversation rail"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand chat sidebar"
                title="Expand chat sidebar"
                className="hidden lg:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 shrink-0">
              <Building2 className="h-3 w-3" />
              <span className="max-w-28 truncate">{tenantDisplayName}</span>
            </span>

            {renamingHeader && activeSessionId ? (
              <input
                type="text"
                value={headerTitleDraft}
                onChange={(e) => setHeaderTitleDraft(e.target.value)}
                onBlur={() => {
                  if (headerTitleDraft.trim()) void handleRenameConversation(activeSessionId, headerTitleDraft.trim());
                  setRenamingHeader(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && headerTitleDraft.trim()) {
                    void handleRenameConversation(activeSessionId, headerTitleDraft.trim());
                    setRenamingHeader(false);
                  }
                  if (e.key === 'Escape') setRenamingHeader(false);
                }}
                autoFocus
                className="rounded-lg border border-white/20 bg-[#151C2B] px-2.5 py-1 text-sm font-medium text-white focus:outline-none"
              />
            ) : (
              <h2 className="truncate text-sm font-medium text-slate-200">{activeTitle}</h2>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/ai-assistant-console"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
              <span>Queue Console</span>
            </Link>
            <AIWorkSessionIndicator
              workSession={workSession}
              drawerOpen={drawerOpen}
              onClick={() => setDrawerOpen((v) => !v)}
            />

            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={fullscreenMode ? 'Show Portal Navigation' : 'Enter Fullscreen Mode'}
              title={fullscreenMode ? 'Show Portal Sidebar (Exit Fullscreen)' : 'Fullscreen Focus Mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              {fullscreenMode ? <Minimize2 className="h-3.5 w-3.5 text-emerald-400" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">{fullscreenMode ? 'Portal Menu' : 'Fullscreen'}</span>
            </button>

            {activeSessionId && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="Conversation options"
                  className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/[0.08] hover:text-white"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 top-full z-30 mt-1.5 w-44 rounded-xl border border-white/10 bg-[#121824] p-1 text-xs shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderTitleDraft(activeTitle);
                        setRenamingHeader(true);
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-200 hover:bg-white/[0.06]"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleTogglePin(activeSessionId, !activePinned);
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-200 hover:bg-white/[0.06]"
                    >
                      {activePinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                      {activePinned ? 'Unpin chat' : 'Pin chat'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation(activeSessionId)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-rose-300 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete chat
                    </button>
                  </div>
                )}
              </div>
            )}

            <Link
              href="/settings"
              title={`${user?.email || 'Admin'} (${user?.role || 'staff'})`}
              className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 hover:bg-white/[0.08] hover:text-white sm:inline-flex"
            >
              <UserIcon className="h-3.5 w-3.5 text-emerald-400" />
              <span className="max-w-28 truncate">{user?.role || 'admin'}</span>
            </Link>
          </div>
        </header>

        <AIConversation
          displayName={user?.full_name || user?.email}
          turns={turns}
          composerValue={composerValue}
          sending={sending}
          busyTask={busyTask}
          errorMessage={errorMessage}
          onDismissError={() => setErrorMessage(null)}
          onComposerChange={setComposerValue}
          onSend={(override) => void handleSend(override)}
          onStop={handleStop}
          onConfirmAction={(aid) => void handleConfirmAction(aid)}
          onCancelAction={(aid) => void handleCancelAction(aid)}
          onExecuteTask={(tid) => void handleExecuteTask(tid)}
          onVerifyTask={(tid) => void handleVerifyTask(tid)}
          onSkipTask={(tid) => void handleSkipTask(tid)}
          onDeferTask={(tid, r) => void handleDeferTask(tid, r)}
          onPrioritizeTask={(tid, p) => void handlePrioritizeTask(tid, p)}
          onOpenQueueDrawer={() => setDrawerOpen(true)}
        />
      </div>

      <AITaskQueueDrawer
        open={drawerOpen}
        workSession={workSession}
        pendingAction={pendingAction}
        secureHandoff={secureHandoff}
        busy={busyTask}
        onClose={() => setDrawerOpen(false)}
        onRefreshSession={() =>
          workSession && void handleResumeWorkSession(workSession.session_id)
        }
        onNewSession={() => void handleNewWorkSession()}
        onTogglePause={() => void handleTogglePause()}
        onExecuteTask={(tid) => void handleExecuteTask(tid)}
        onVerifyTask={(tid) => void handleVerifyTask(tid)}
        onSkipTask={(tid) => void handleSkipTask(tid)}
        onDeferTask={(tid, r) => void handleDeferTask(tid, r)}
        onPrioritizeTask={(tid, p) => void handlePrioritizeTask(tid, p)}
        onConfirmAction={(aid) => void handleConfirmAction(aid)}
        onCancelAction={(aid) => void handleCancelAction(aid)}
      />
    </div>
  );
}
