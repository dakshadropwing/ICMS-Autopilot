'use client';

import { useCallback, useEffect, useState } from 'react';
import { blogApi } from '@uniex/api-client';
import type { BlogPost } from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';
import { Newspaper, Plus, X, Search, Pencil, Eye, EyeOff, Trash2, BarChart3 } from 'lucide-react';
import { IconChip } from '../components/crm/CrmDashboardPanels';

// Roles that may view this page (enforced by AdminLayout — this is defence in depth)
const ALLOWED_ROLES = ['admin', 'superadmin', 'crm', 'marketing'];

interface PostForm {
  id: number | null;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  cover_image_url: string;
  author_name: string;
  category: string;
  tags: string;
  is_published: boolean;
}

const EMPTY_FORM: PostForm = {
  id: null,
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  cover_image_url: '',
  author_name: '',
  category: '',
  tags: '',
  is_published: true,
};

export default function BlogAdminPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<PostForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    blogApi.adminList(search ? { search } : undefined)
      .then(setPosts)
      .catch((e: Error) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, [search]);

  useEffect(() => { load(); }, [load]);

  if (user && !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div className="crm-smooth flex items-center justify-center h-64 text-sm text-[var(--text-muted)] font-semibold">
        Access restricted to admin, superadmin, and CRM roles.
      </div>
    );
  }

  const openCreate = () => { setForm(EMPTY_FORM); setShowModal(true); };
  const openEdit = (p: BlogPost) => {
    setForm({
      id: p.id,
      title: p.title,
      slug: p.slug,
      excerpt: p.excerpt || '',
      content: p.content,
      cover_image_url: p.cover_image_url || '',
      author_name: p.author_name || '',
      category: p.category || '',
      tags: p.tags || '',
      is_published: p.is_published,
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { setMsg({ type: 'error', text: 'Title is required.' }); return; }
    if (!form.content.trim()) { setMsg({ type: 'error', text: 'Content is required.' }); return; }

    setSaving(true);
    setMsg(null);
    try {
      const payload = {
        title: form.title.trim(),
        slug: form.slug.trim() || undefined,
        excerpt: form.excerpt.trim() || undefined,
        content: form.content,
        cover_image_url: form.cover_image_url.trim() || undefined,
        author_name: form.author_name.trim() || undefined,
        category: form.category.trim() || undefined,
        tags: form.tags.trim() || undefined,
        is_published: form.is_published,
      };
      if (form.id) {
        await blogApi.adminUpdate(form.id, payload);
        setMsg({ type: 'success', text: 'Post updated.' });
      } else {
        await blogApi.adminCreate(payload);
        setMsg({ type: 'success', text: 'Post created.' });
      }
      setShowModal(false);
      load();
    } catch (err: unknown) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save post.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (p: BlogPost) => {
    try {
      await blogApi.adminUpdate(p.id, { is_published: !p.is_published });
      load();
    } catch (err: unknown) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update post.' });
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await blogApi.adminDelete(id);
      setDeletingId(null);
      load();
    } catch (err: unknown) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to delete post.' });
      setDeletingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        icon={Newspaper}
        title="Blog"
        description="Create and manage articles shown on the public blog."
        stat={`${posts.length} posts`}
        actions={
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all"
          >
            <Plus size={16} /> New Post
          </button>
        }
      >
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or slug…"
            className="premium-bezel w-full pl-9 pr-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-[var(--bg-hover)]"
          />
        </div>
      </PageIntro>

      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-fuchsia-800 to-fuchsia-700">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Posts</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <Newspaper size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : posts.length}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">All articles</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Published</span>
                <IconChip icon={Eye} tone="brand" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : posts.filter((p) => p.is_published).length}
              </span>
              <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Live on public site</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-amber-50 dark:bg-amber-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Draft</span>
                <IconChip icon={EyeOff} tone="amber" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : posts.filter((p) => !p.is_published).length}
              </span>
              <span className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">Not yet visible</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Views</span>
                <IconChip icon={BarChart3} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : posts.reduce((acc, p) => acc + (p.view_count || 0), 0).toLocaleString('en-IN')}
              </span>
              <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">Across all articles</span>
            </div>
          </li>
        </ul>
      </div>

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 dark:bg-red-500/15 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-[var(--text-muted)]">Loading posts...</div>
      ) : posts.length === 0 ? (
        <div className="premium-bezel p-10 text-center">
          <Newspaper size={32} className="mx-auto text-[var(--border-default)] mb-3" />
          <h3 className="font-bold text-[var(--text-primary)] text-base">No blog posts yet</h3>
          <p className="text-xs text-[var(--text-muted)] mt-1">Write your first article for the public blog.</p>
          <button onClick={openCreate} className="mt-4 px-4 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded-xl">
            Create first post
          </button>
        </div>
      ) : (
        <div className="premium-bezel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-[var(--text-secondary)]">
              <thead className="bg-[var(--bg-surface)] border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                <tr>
                  <th className="px-4 py-3.5">Title</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Author</th>
                  <th className="px-4 py-3.5">Views</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {posts.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50 dark:bg-gray-500/15 dark:hover:bg-white/5 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[var(--text-primary)]">{p.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono">/{p.slug}</div>
                    </td>
                    <td className="px-4 py-3">{p.category || '—'}</td>
                    <td className="px-4 py-3">{p.author_name || '—'}</td>
                    <td className="px-4 py-3">{p.view_count}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => handleTogglePublish(p)}
                        className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${p.is_published ? 'bg-green-100 dark:bg-green-500/15 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-500 dark:text-[var(--text-muted)]'}`}
                        title={p.is_published ? 'Click to unpublish' : 'Click to publish'}
                      >
                        {p.is_published ? <Eye size={11} /> : <EyeOff size={11} />}
                        {p.is_published ? 'Published' : 'Draft'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openEdit(p)} className="p-1.5 text-[var(--text-muted)] hover:text-[var(--brand-primary)] rounded-lg hover:bg-gray-100 dark:bg-gray-500/15 dark:hover:bg-white/10" title="Edit">
                          <Pencil size={14} />
                        </button>
                        {deletingId === p.id ? (
                          <>
                            <button onClick={() => setDeletingId(null)} className="text-[11px] text-[var(--text-muted)] font-semibold hover:underline">Cancel</button>
                            <button onClick={() => handleDelete(p.id)} className="text-[11px] bg-red-600 text-white font-bold px-2.5 py-1 rounded-lg hover:bg-red-700">Confirm</button>
                          </>
                        ) : (
                          <button onClick={() => setDeletingId(p.id)} className="p-1.5 text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-gray-100 dark:bg-gray-500/15 dark:hover:bg-white/10" title="Delete">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showModal && (
        <PortalModal onClose={() => setShowModal(false)}>
          <div className="bg-[var(--bg-card)] rounded-3xl p-4 sm:p-6 w-full max-w-2xl shadow-2xl relative max-h-[90dvh] overflow-y-auto">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-1">{form.id ? 'Edit Post' : 'New Post'}</h3>
            <p className="text-xs text-[var(--text-muted)] mb-5">
              {form.id ? 'Update the article content and metadata.' : 'Slug is auto-generated from the title if left blank.'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Title *</label>
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Slug</label>
                  <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="auto-generated"
                    className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Category</label>
                  <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Excerpt</label>
                <input value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                  placeholder="Short summary shown on the blog listing"
                  className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Content *</label>
                <textarea value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })}
                  rows={8}
                  className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Cover Image URL</label>
                  <input value={form.cover_image_url} onChange={(e) => setForm({ ...form, cover_image_url: e.target.value })}
                    className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Author</label>
                  <input value={form.author_name} onChange={(e) => setForm({ ...form, author_name: e.target.value })}
                    className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Tags (comma-separated)</label>
                <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  placeholder="shipping, customs, guide"
                  className="w-full px-3 py-2 border border-[var(--border-default)] bg-[var(--bg-hover)] text-[var(--text-primary)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                <input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} />
                Publish immediately
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-xs font-bold rounded-xl disabled:opacity-60">
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Create Post'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
