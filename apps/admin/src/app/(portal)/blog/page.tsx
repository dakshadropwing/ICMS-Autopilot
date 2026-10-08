'use client';

import { useCallback, useEffect, useState } from 'react';
import { blogApi } from '@uniex/api-client';
import type { BlogPost } from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';
import { Newspaper, Plus, X, Search, Pencil, Eye, EyeOff, Trash2 } from 'lucide-react';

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
  is_published: false,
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
      <div className="flex items-center justify-center h-64 text-sm text-gray-500 dark:text-slate-400 font-semibold">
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
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or slug…"
            className="premium-bezel w-full pl-9 pr-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50 dark:bg-white/5 focus:"
          />
        </div>
      </PageIntro>

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-gray-500 dark:text-slate-400">Loading posts...</div>
      ) : posts.length === 0 ? (
        <div className="premium-bezel p-10 text-center">
          <Newspaper size={32} className="mx-auto text-gray-300 mb-3" />
          <h3 className="font-bold text-gray-900 dark:text-white text-base">No blog posts yet</h3>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">Write your first article for the public blog.</p>
          <button onClick={openCreate} className="mt-4 px-4 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded-xl">
            Create first post
          </button>
        </div>
      ) : (
        <div className="premium-bezel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600 dark:text-slate-400">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Author</th>
                  <th className="px-4 py-3">Views</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/10">
                {posts.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-white/5/80 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-gray-900 dark:text-white">{p.title}</div>
                      <div className="text-[11px] text-gray-400 dark:text-slate-500 font-mono">/{p.slug}</div>
                    </td>
                    <td className="px-4 py-3">{p.category || '—'}</td>
                    <td className="px-4 py-3">{p.author_name || '—'}</td>
                    <td className="px-4 py-3">{p.view_count}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => handleTogglePublish(p)}
                        className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${p.is_published ? 'bg-green-100 text-green-700' : 'bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-slate-400'}`}
                        title={p.is_published ? 'Click to unpublish' : 'Click to publish'}
                      >
                        {p.is_published ? <Eye size={11} /> : <EyeOff size={11} />}
                        {p.is_published ? 'Published' : 'Draft'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openEdit(p)} className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-[var(--brand-primary)] rounded-lg hover:bg-gray-100 dark:hover:bg-white/5" title="Edit">
                          <Pencil size={14} />
                        </button>
                        {deletingId === p.id ? (
                          <>
                            <button onClick={() => setDeletingId(null)} className="text-[11px] text-gray-500 dark:text-slate-400 font-semibold hover:underline">Cancel</button>
                            <button onClick={() => handleDelete(p.id)} className="text-[11px] bg-red-600 text-white font-bold px-2.5 py-1 rounded-lg hover:bg-red-700">Confirm</button>
                          </>
                        ) : (
                          <button onClick={() => setDeletingId(p.id)} className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-red-600 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5" title="Delete">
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
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-3xl p-6 w-full max-w-2xl shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 text-gray-400 dark:text-slate-500 hover:text-gray-600">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">{form.id ? 'Edit Post' : 'New Post'}</h3>
            <p className="text-xs text-gray-500 dark:text-slate-400 mb-5">
              {form.id ? 'Update the article content and metadata.' : 'Slug is auto-generated from the title if left blank.'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Title *</label>
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Slug</label>
                  <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="auto-generated"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Category</label>
                  <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Excerpt</label>
                <input value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                  placeholder="Short summary shown on the blog listing"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Content *</label>
                <textarea value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })}
                  rows={8}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Cover Image URL</label>
                  <input value={form.cover_image_url} onChange={(e) => setForm({ ...form, cover_image_url: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Author</label>
                  <input value={form.author_name} onChange={(e) => setForm({ ...form, author_name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Tags (comma-separated)</label>
                <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  placeholder="shipping, customs, guide"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-slate-300">
                <input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} />
                Publish immediately
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-bold text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white">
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
