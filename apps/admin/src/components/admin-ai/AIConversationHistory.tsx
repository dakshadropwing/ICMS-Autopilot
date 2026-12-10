'use client';

import { useState } from 'react';
import type { AdminAIHistoryResponse } from '@uniex/api-client';
import { MessageSquare, Pin, PinOff, Pencil, Trash2, Check, X } from 'lucide-react';

type ConvItem = AdminAIHistoryResponse['conversations'][number];

export default function AIConversationHistory({
  conversations,
  activeSessionId,
  searchQuery,
  onSelect,
  onRename,
  onTogglePin,
  onDelete,
}: {
  conversations: ConvItem[];
  activeSessionId: string | null;
  searchQuery: string;
  onSelect: (sessionId: string) => void;
  onRename: (sessionId: string, title: string) => void;
  onTogglePin: (sessionId: string, pinned: boolean) => void;
  onDelete: (sessionId: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const normQuery = searchQuery.trim().toLowerCase();
  const filtered = normQuery
    ? conversations.filter(
        (c) =>
          c.title.toLowerCase().includes(normQuery) ||
          (c.last_preview || '').toLowerCase().includes(normQuery),
      )
    : conversations;

  const pinnedItems = filtered.filter((c) => c.pinned);
  const regularItems = filtered.filter((c) => !c.pinned);

  const renderGroup = (title: string, items: ConvItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-2.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </p>
        {items.map((c) => {
          const isActive = c.session_id === activeSessionId;
          const isEditing = editingId === c.session_id;

          return (
            <div
              key={c.session_id}
              className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                isActive
                  ? 'bg-white/10 text-white'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
              }`}
            >
              {isEditing ? (
                <div className="flex flex-1 items-center gap-1">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && editTitle.trim()) {
                        onRename(c.session_id, editTitle.trim());
                        setEditingId(null);
                      }
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    className="min-w-0 flex-1 rounded border border-white/20 bg-[#0B0F17] px-2 py-0.5 text-xs text-white focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    aria-label="Save conversation name"
                    onClick={() => {
                      if (editTitle.trim()) onRename(c.session_id, editTitle.trim());
                      setEditingId(null);
                    }}
                    className="p-0.5 text-emerald-400 hover:text-emerald-300"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Cancel rename"
                    onClick={() => setEditingId(null)}
                    className="p-0.5 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onSelect(c.session_id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{c.title}</span>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      title={c.pinned ? 'Unpin' : 'Pin'}
                      onClick={() => onTogglePin(c.session_id, !c.pinned)}
                      className="rounded p-1 hover:bg-white/10"
                    >
                      {c.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      title="Rename"
                      onClick={() => {
                        setEditingId(c.session_id);
                        setEditTitle(c.title);
                      }}
                      className="rounded p-1 hover:bg-white/10"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Delete conversation"
                      onClick={() => onDelete(c.session_id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  if (filtered.length === 0) {
    return (
      <p className="px-3 py-4 text-xs text-slate-500">
        {normQuery ? 'No matching chats.' : 'No saved chats yet.'}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {renderGroup('Pinned', pinnedItems)}
      {renderGroup('Recent', regularItems)}
    </div>
  );
}
