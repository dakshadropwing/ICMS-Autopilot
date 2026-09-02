'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { Globe, RefreshCw, AlertCircle, Plus, Edit2, Trash2, Eye, Image, FileText, ToggleLeft, ToggleRight } from 'lucide-react';

type Page = { id: string; title: string; slug: string; status: 'published' | 'draft'; updated_at: string };
type MediaItem = { id: string; name: string; url: string; type: string; size_kb: number; uploaded_at: string };

export default function CMSPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [tab, setTab] = useState<'pages'|'media'>('pages');
  const [pages, setPages] = useState<Page[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
    if (!tenant) return;
    loadContent();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadContent = async () => {
    setDataLoading(true);
    try {
      const { cmsApi } = await import('@uniex/api-client');
      const [pagesData, mediaData] = await Promise.all([
        cmsApi.listPages(),
        cmsApi.listMedia(),
      ]);
      setPages(pagesData || []);
      setMedia(mediaData || []);
    } catch (err) {
      console.error('Failed to load CMS content:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const toggleStatus = async (page: Page) => {
    setTogglingId(page.id);
    try {
      const { cmsApi } = await import('@uniex/api-client');
      const newStatus = page.status === 'published' ? 'draft' : 'published';
      await cmsApi.updatePage(page.id, { status: newStatus });
      setPages(prev => prev.map(p => p.id === page.id ? { ...p, status: newStatus } : p));
      setMessage(`"${page.title}" ${newStatus === 'published' ? 'published' : 'unpublished'}`);
    } catch (err) {
      setMessage(`Error: ${err instanceof Error ? err.message : 'Failed to update'}`);
    } finally {
      setTogglingId(null);
    }
  };

  const deletePage = async (id: string, title: string) => {
    if (!window.confirm(`Delete page "${title}"? This cannot be undone.`)) return;
    try {
      const { cmsApi } = await import('@uniex/api-client');
      await cmsApi.deletePage(id);
      setPages(prev => prev.filter(p => p.id !== id));
      setMessage(`Page "${title}" deleted`);
    } catch (err) {
      setMessage(`Error: ${err instanceof Error ? err.message : 'Failed to delete'}`);
    }
  };

  const deleteMedia = async (id: string, name: string) => {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return;
    try {
      const { cmsApi } = await import('@uniex/api-client');
      await cmsApi.deleteMedia(id);
      setMedia(prev => prev.filter(m => m.id !== id));
      setMessage(`"${name}" deleted`);
    } catch (err) {
      setMessage(`Error: ${err instanceof Error ? err.message : 'Failed to delete'}`);
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Globe className="w-7 h-7 text-accent" />
            Content Management
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage website pages and media library</p>
        </div>
        <div className="flex gap-2">
          <button onClick={loadContent} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
            <RefreshCw className="w-4 h-4 inline mr-2" />Refresh
          </button>
          {tab === 'pages' && (
            <button className="px-4 py-2 bg-gradient-to-r from-accent to-blue-600 text-white rounded-lg text-sm font-bold flex items-center gap-2">
              <Plus className="w-4 h-4" />New Page
            </button>
          )}
          {tab === 'media' && (
            <label className="px-4 py-2 bg-gradient-to-r from-accent to-blue-600 text-white rounded-lg text-sm font-bold flex items-center gap-2 cursor-pointer">
              <Plus className="w-4 h-4" />Upload
              <input type="file" className="hidden" accept="image/*,video/*,.pdf" />
            </label>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        {(['pages','media'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${tab === t ? 'bg-accent text-white' : 'bg-muted/30 text-muted-foreground border border-border hover:text-foreground'}`}>
            {t === 'pages' ? <FileText className="w-4 h-4" /> : <Image className="w-4 h-4" />}
            {t === 'pages' ? 'Pages' : 'Media Library'}
          </button>
        ))}
      </div>

      {message && (
        <div className={`p-3 rounded-lg border text-sm font-medium ${message.startsWith('Error') ? 'bg-rose-500/10 border-rose-500/30 text-rose-700' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'}`}>
          {message}
        </div>
      )}

      {tab === 'pages' && (
        <div className="space-y-3">
          {dataLoading ? (
            [...Array(4)].map((_, i) => <div key={i} className="h-16 bg-muted/20 rounded-lg animate-pulse" />)
          ) : pages.length === 0 ? (
            <div className="text-center py-12 rounded-lg border border-border bg-card">
              <FileText className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No pages yet. Create your first page.</p>
            </div>
          ) : (
            pages.map(page => (
              <div key={page.id} className="p-4 rounded-lg border border-border bg-card flex items-center justify-between hover:border-accent/30 transition-all">
                <div className="flex items-center gap-3">
                  <FileText className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                  <div>
                    <p className="font-bold text-foreground">{page.title}</p>
                    <p className="text-xs text-muted-foreground font-mono">/{page.slug}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${page.status === 'published' ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'}`}>
                    {page.status}
                  </span>
                  <p className="text-xs text-muted-foreground hidden md:block">{new Date(page.updated_at).toLocaleDateString()}</p>
                  <button onClick={() => toggleStatus(page)} disabled={togglingId === page.id} className="p-2 text-muted-foreground hover:text-accent hover:bg-accent/10 rounded-lg transition-all disabled:opacity-50">
                    {page.status === 'published' ? <ToggleRight className="w-5 h-5 text-emerald-500" /> : <ToggleLeft className="w-5 h-5" />}
                  </button>
                  <button className="p-2 text-muted-foreground hover:text-accent hover:bg-accent/10 rounded-lg"><Eye className="w-4 h-4" /></button>
                  <button className="p-2 text-muted-foreground hover:text-accent hover:bg-accent/10 rounded-lg"><Edit2 className="w-4 h-4" /></button>
                  <button onClick={() => deletePage(page.id, page.title)} className="p-2 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
            <div className="p-4 rounded-lg border border-border bg-card">
              <p className="text-xs text-muted-foreground font-bold">Total Pages</p>
              <p className="text-2xl font-black text-foreground mt-2">{pages.length}</p>
            </div>
            <div className="p-4 rounded-lg border border-border bg-card">
              <p className="text-xs text-muted-foreground font-bold">Published</p>
              <p className="text-2xl font-black text-emerald-500 mt-2">{pages.filter(p => p.status === 'published').length}</p>
            </div>
            <div className="p-4 rounded-lg border border-border bg-card">
              <p className="text-xs text-muted-foreground font-bold">Drafts</p>
              <p className="text-2xl font-black text-amber-500 mt-2">{pages.filter(p => p.status === 'draft').length}</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'media' && (
        <div className="space-y-4">
          {dataLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {[...Array(12)].map((_, i) => <div key={i} className="aspect-square bg-muted/20 rounded-lg animate-pulse" />)}
            </div>
          ) : media.length === 0 ? (
            <div className="text-center py-12 rounded-lg border border-dashed border-border bg-card/50">
              <Image className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground mb-2">No media files yet</p>
              <p className="text-xs text-muted-foreground">Upload images, videos, or PDFs</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {media.map(item => (
                  <div key={item.id} className="group relative aspect-square rounded-lg border border-border bg-card overflow-hidden hover:border-accent/50 transition-all">
                    {item.type.startsWith('image/') ? (
                      <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-2">
                        <FileText className="w-8 h-8 text-muted-foreground mb-1" />
                        <p className="text-xs text-muted-foreground text-center truncate w-full">{item.name}</p>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <button className="p-1.5 bg-white rounded-lg text-foreground hover:bg-accent hover:text-white"><Eye className="w-4 h-4" /></button>
                      <button onClick={() => deleteMedia(item.id, item.name)} className="p-1.5 bg-white rounded-lg text-foreground hover:bg-rose-500 hover:text-white"><Trash2 className="w-4 h-4" /></button>
                    </div>
                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-2 py-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <p className="text-xs text-white truncate">{item.name}</p>
                      <p className="text-xs text-gray-300">{item.size_kb}KB</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg border border-border bg-card">
                  <p className="text-xs text-muted-foreground font-bold">Total Files</p>
                  <p className="text-2xl font-black text-foreground mt-2">{media.length}</p>
                </div>
                <div className="p-4 rounded-lg border border-border bg-card">
                  <p className="text-xs text-muted-foreground font-bold">Images</p>
                  <p className="text-2xl font-black text-accent mt-2">{media.filter(m => m.type.startsWith('image/')).length}</p>
                </div>
                <div className="p-4 rounded-lg border border-border bg-card">
                  <p className="text-xs text-muted-foreground font-bold">Total Size</p>
                  <p className="text-2xl font-black text-foreground mt-2">{(media.reduce((s, m) => s + m.size_kb, 0) / 1024).toFixed(1)} MB</p>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Changes to published pages are live immediately. Unpublish first before making major edits.</p>
      </div>
    </div>
  );
}
