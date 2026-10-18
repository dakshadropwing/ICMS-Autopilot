'use client';

import { useState, useEffect } from 'react';
import { UploadCloud, Image as ImageIcon, Trash2, Copy, FileText, Search, ExternalLink } from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import PageIntro from '../components/PageIntro';

export default function MediaLibraryPage() {
  const [assets, setAssets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  
  useEffect(() => {
    loadMedia();
  }, []);

  const loadMedia = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<any[]>('/api/media');
      setAssets(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setAssets([]);
      setError(e?.message || 'Unable to connect to media storage. Please check your storage configuration or try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('category', 'cms');

      const newAsset = await apiFetch<any>('/api/media', {
        method: 'POST',
        body: formData,
        headers: {
          // Prevent default Content-Type so browser sets boundary for multipart
        }
      });
      
      setAssets([newAsset, ...assets]);
    } catch (e: any) {
      setError(e?.message || 'Failed to upload file.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDelete = async (id: number) => {
    if (deletingId !== id) { setDeletingId(id); return; }
    setDeletingId(null);
    try {
      await apiFetch(`/api/media/${id}`, { method: 'DELETE' });
      setAssets(assets.filter(a => a.id !== id));
    } catch (e: any) {
      setError(e?.message || 'Failed to delete file.');
    }
  };

  const copyToClipboard = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopied(url);
    setTimeout(() => setCopied(''), 2000);
  };

  const filteredAssets = assets.filter(a => a.original_name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={ImageIcon}
        title="Media Library"
        description="Upload, search, and manage public assets, images, and documents."
        stat={`${assets.length} files`}
        actions={
          <>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="text"
                placeholder="Search assets..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-48 pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 placeholder:text-[var(--text-muted)]"
              />
            </div>
            <div>
              <input 
                type="file" 
                id="fileUpload" 
                className="hidden" 
                onChange={handleFileUpload} 
                disabled={uploading}
                accept="image/*,application/pdf"
              />
              <label 
                htmlFor="fileUpload"
                className={`btn-primary cursor-pointer ${uploading ? 'opacity-50 pointer-events-none' : ''}`}
              >
                <UploadCloud size={15} /> {uploading ? 'Uploading...' : 'Upload Asset'}
              </label>
            </div>
          </>
        }
      />

      {error && (
        <div className="flex items-center justify-between p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-lg text-xs font-semibold text-red-700 dark:text-red-400">
          <span>{error}</span>
          <button onClick={() => setError('')} className="text-red-400 hover:text-red-600 dark:hover:text-red-300 ml-2">✕</button>
        </div>
      )}

      <div className="premium-bezel p-6 min-h-[500px]">
        <div className="flex items-center gap-4 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" size={16} />
            <input
              type="text"
              placeholder="Search files..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-[var(--bg-hover)] border-none rounded-xl text-sm text-[var(--text-primary)] focus:ring-2 focus:ring-[var(--brand-hover)]/20 focus:bg-[var(--bg-card)] transition-all"
            />
          </div>
          <div className="text-xs text-[var(--text-muted)] font-medium">
            {filteredAssets.length} item{filteredAssets.length !== 1 && 's'}
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-muted)] gap-3">
            <div className="animate-spin rounded-full h-8 w-8 border-2 border-[var(--border-default)] border-t-[var(--brand-hover)]"></div>
            <p className="text-sm">Loading media...</p>
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-muted)] gap-3">
            <ImageIcon size={48} className="text-[var(--border-default)]" />
            <p className="text-sm font-medium">No media files found</p>
            <p className="text-xs">Upload images to use them in your CMS pages.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {filteredAssets.map(asset => (
              <div key={asset.id} className="group border border-[var(--border-soft)] rounded-lg overflow-hidden bg-[var(--bg-hover)] hover:shadow-md transition-all relative">

                <div className="aspect-square bg-[var(--bg-card)] flex items-center justify-center relative overflow-hidden">
                  {asset.content_type.startsWith('image/') ? (
                    <img src={asset.url} alt={asset.original_name} className="object-cover w-full h-full" />
                  ) : (
                    <FileText size={32} className="text-[var(--border-default)]" />
                  )}

                  {/* Hover Overlay */}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                    <button onClick={() => copyToClipboard(asset.url)} className="bg-white/90 text-gray-900 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-white transform translate-y-2 group-hover:translate-y-0 transition-all">
                      <Copy size={12} /> {copied === asset.url ? 'Copied!' : 'Copy URL'}
                    </button>
                    <a href={asset.url} target="_blank" rel="noreferrer" className="bg-white/90 text-gray-900 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-white transform translate-y-2 group-hover:translate-y-0 transition-all delay-75">
                      <ExternalLink size={12} /> Open
                    </a>
                  </div>
                </div>

                <div className="p-3">
                  <p className="text-xs font-bold text-[var(--text-primary)] truncate" title={asset.original_name}>{asset.original_name}</p>
                  <div className="flex items-center justify-between mt-1">
                    <p className="text-[10px] text-[var(--text-muted)] uppercase">{(asset.size_bytes / 1024).toFixed(1)} KB</p>
                    {deletingId === asset.id ? (
                      <span className="flex items-center gap-1">
                        <button onClick={() => handleDelete(asset.id)} className="text-[10px] font-bold text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300">Delete</button>
                        <button onClick={() => setDeletingId(null)} className="text-[10px] text-[var(--text-muted)] hover:text-[var(--text-secondary)]">Cancel</button>
                      </span>
                    ) : (
                      <button onClick={() => handleDelete(asset.id)} className="text-[var(--text-muted)] hover:text-red-500 transition-colors" title="Delete">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>

              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
