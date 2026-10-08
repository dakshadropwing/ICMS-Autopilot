'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiFetch';
import { LayoutTemplate } from 'lucide-react';
import PageIntro from '../components/PageIntro';

type CMSSection = {
  id: number;
  section_type: string;
  sort_order: number;
  is_visible: boolean;
  content_json: Record<string, unknown>;
};

type CMSPage = {
  id: number;
  slug: string;
  title: string;
  is_published: boolean;
  sections: CMSSection[];
};

const SECTION_TYPES = [
  { key: 'hero',         label: 'Hero Banner' },
  { key: 'services',     label: 'Services List' },
  { key: 'countries',    label: 'Countries / Hubs' },
  { key: 'faq',          label: 'FAQ List' },
  { key: 'testimonials', label: 'Testimonials' },
];

export default function CmsAdminPage() {
  const [page, setPage]       = useState<CMSPage | null>(null);
  const [sections, setSections] = useState<CMSSection[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [activeSection, setActiveSection] = useState<CMSSection | null>(null);
  const [saving, setSaving]     = useState(false);
  const [saveMsg, setSaveMsg]   = useState('');
  const [addOpen, setAddOpen]   = useState(false);
  const [toggling, setToggling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const pages = await apiFetch<CMSPage[]>('/api/cms/pages');
      let home = pages.find(p => p.slug === 'home');
      if (!home) {
        home = await apiFetch<CMSPage>('/api/cms/pages', {
          method: 'POST',
          body: JSON.stringify({ slug: 'home', title: 'Homepage', is_published: false }),
        });
      }
      setPage(home);
      setSections((home.sections || []).sort((a, b) => a.sort_order - b.sort_order));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load CMS data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleTogglePublish = async () => {
    if (!page || toggling) return;
    setToggling(true);
    try {
      const updated = await apiFetch<CMSPage>(`/api/cms/pages/${page.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_published: !page.is_published }),
      });
      setPage(updated);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to toggle publish state');
    } finally {
      setToggling(false);
    }
  };

  const handleCreateSection = async (type: string) => {
    if (!page) return;
    setAddOpen(false);
    try {
      const newSec = await apiFetch<CMSSection>(`/api/cms/pages/${page.id}/sections`, {
        method: 'POST',
        body: JSON.stringify({ section_type: type, content_json: {}, sort_order: sections.length }),
      });
      setSections(prev => [...prev, newSec]);
      setActiveSection(newSec);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create section');
    }
  };

  const handleSaveSection = async (sectionId: number, content_json: Record<string, unknown>) => {
    setSaving(true); setSaveMsg('');
    try {
      const updated = await apiFetch<CMSSection>(`/api/cms/sections/${sectionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content_json }),
      });
      setSections(prev => prev.map(s => s.id === sectionId ? updated : s));
      setActiveSection(updated);
      setSaveMsg('Saved');
      setTimeout(() => setSaveMsg(''), 2000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save section');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async (sectionId: number) => {
    if (!confirm('Delete this section?')) return;
    try {
      await apiFetch(`/api/cms/sections/${sectionId}`, { method: 'DELETE' });
      setSections(prev => prev.filter(s => s.id !== sectionId));
      if (activeSection?.id === sectionId) setActiveSection(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete section');
    }
  };

  const handleMoveSection = async (sectionId: number, direction: 'up' | 'down') => {
    const idx = sections.findIndex(s => s.id === sectionId);
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sections.length) return;
    const reordered = [...sections];
    [reordered[idx], reordered[targetIdx]] = [reordered[targetIdx], reordered[idx]];
    reordered.forEach((s, i) => { s.sort_order = i; });
    setSections(reordered);
    // Persist new sort_order for both swapped sections
    await Promise.all([
      apiFetch(`/api/cms/sections/${reordered[idx].id}`, { method: 'PATCH', body: JSON.stringify({ sort_order: idx }) }),
      apiFetch(`/api/cms/sections/${reordered[targetIdx].id}`, { method: 'PATCH', body: JSON.stringify({ sort_order: targetIdx }) }),
    ]).catch(() => {});
  };

  if (loading) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          style={{ animation: 'spin 0.7s linear infinite', display: 'block', margin: '0 auto 0.5rem' }}>
          <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
        </svg>
        Loading CMS editor...
      </div>
    );
  }

  return (
    <div className="cms-page" style={{ padding: '1.5rem', maxWidth: 1100 }}>
      <PageIntro
        icon={LayoutTemplate}
        title="Homepage Editor"
        description="Edit sections of the white-label portal homepage — hero, services, countries, FAQ, and testimonials — and publish changes live."
        stat={`${sections.length} sections`}
      />

      {/* Page actions — status toggle + add section */}
      <div className="page-header" style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
          {page && (
            <button
              onClick={handleTogglePublish}
              disabled={toggling}
              className={`cms-publish-badge ${page.is_published ? 'cms-publish-badge--live' : 'cms-publish-badge--draft'}`}
              style={{
                padding: '0.375rem 0.875rem',
                fontSize: '0.8125rem',
                fontWeight: 600,
                border: '1px solid',
                borderRadius: '2px',
                cursor: toggling ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.375rem',
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
              {page.is_published ? 'Live' : 'Draft'}
            </button>
          )}

          {/* Add section dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setAddOpen(v => !v)}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              Add Section
            </button>
            {addOpen && (
              <div style={{
                position: 'absolute', right: 0, top: 'calc(100% + 4px)',
                background: 'var(--bg-card)', border: '1px solid var(--border-default)',
                borderRadius: '3px', boxShadow: '0 4px 16px rgba(0,0,0,0.1)',
                zIndex: 50, minWidth: 170,
              }}>
                {SECTION_TYPES.map(t => (
                  <button key={t.key} onClick={() => handleCreateSection(t.key)}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5625rem 0.875rem', fontSize: '0.8125rem', background: 'none', border: 'none', cursor: 'pointer', borderBottom: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
                    onMouseEnter={e => ((e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)')}
                    onMouseLeave={e => ((e.currentTarget as HTMLElement).style.background = 'transparent')}
                  >{t.label}</button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '1rem', alignItems: 'start' }}>
        {/* Section list */}
        <div>
          <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.625rem' }}>
            Page sections ({sections.length})
          </div>
          {sections.length === 0 ? (
            <div className="card" style={{ padding: '1.25rem', textAlign: 'center', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
              No sections yet.<br/>Click Add Section.
            </div>
          ) : (
            sections.map((sec, idx) => (
              <div key={sec.id} className={activeSection?.id === sec.id ? 'cms-section-item cms-section-item--active' : 'cms-section-item'} style={{
                border: `1px solid ${activeSection?.id === sec.id ? 'var(--brand-hover)' : 'var(--border-default)'}`,
                borderLeft: activeSection?.id === sec.id ? '3px solid var(--brand-hover)' : '1px solid var(--border-default)',
                borderRadius: '2px',
                padding: '0.625rem 0.75rem',
                marginBottom: '0.375rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.375rem',
              }} onClick={() => setActiveSection(sec)}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: activeSection?.id === sec.id ? 'var(--brand-hover)' : 'var(--text-primary)', textTransform: 'capitalize' }}>
                    {sec.section_type.replace(/_/g, ' ')}
                  </div>
                  <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>Section {idx + 1}</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flexShrink: 0 }}>
                  <button onClick={e => { e.stopPropagation(); handleMoveSection(sec.id, 'up'); }}
                    disabled={idx === 0}
                    style={{ background: 'none', border: 'none', cursor: idx === 0 ? 'not-allowed' : 'pointer', color: idx === 0 ? 'var(--border-strong)' : 'var(--text-muted)', padding: '1px' }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg>
                  </button>
                  <button onClick={e => { e.stopPropagation(); handleMoveSection(sec.id, 'down'); }}
                    disabled={idx === sections.length - 1}
                    style={{ background: 'none', border: 'none', cursor: idx === sections.length - 1 ? 'not-allowed' : 'pointer', color: idx === sections.length - 1 ? 'var(--border-strong)' : 'var(--text-muted)', padding: '1px' }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <button onClick={e => { e.stopPropagation(); handleDeleteSection(sec.id); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '1px' }}
                    onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#dc2626')}
                    onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text-muted)')}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Section editor */}
        <div className="card" style={{ padding: '1.25rem', minHeight: 480 }}>
          {!activeSection ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', gap: '0.5rem', minHeight: 400 }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
              <p style={{ fontSize: '0.875rem' }}>Select a section to edit</p>
            </div>
          ) : (
            <SectionEditor
              key={activeSection.id}
              section={activeSection}
              saving={saving}
              saveMsg={saveMsg}
              onSave={data => handleSaveSection(activeSection.id, data)}
            />
          )}
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        .cms-section-item { background: var(--bg-card); }
        .cms-section-item--active { background: var(--brand-light); }
        [data-app-theme="dark"] .cms-section-item--active { background: color-mix(in srgb, var(--brand-primary) 18%, transparent); }
        .cms-publish-badge--live { background: #dcfce7; color: #15803d; border-color: #bbf7d0; }
        .cms-publish-badge--draft { background: #fef3c7; color: #92400e; border-color: #fde68a; }
        [data-app-theme="dark"] .cms-publish-badge--live { background: rgba(16, 185, 129, 0.12); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.3); }
        [data-app-theme="dark"] .cms-publish-badge--draft { background: rgba(245, 158, 11, 0.12); color: #fcd34d; border-color: rgba(245, 158, 11, 0.3); }
      `}</style>
    </div>
  );
}

function SectionEditor({
  section, saving, saveMsg, onSave,
}: {
  section: CMSSection;
  saving: boolean;
  saveMsg: string;
  onSave: (data: Record<string, unknown>) => void;
}) {
  const [data, setData] = useState<Record<string, unknown>>(section.content_json || {});

  const set = (k: string, v: unknown) => setData(d => ({ ...d, [k]: v }));

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); onSave(data); };

  const inputStyle: React.CSSProperties = {
    width: '100%', border: '1px solid var(--border-default)', borderRadius: '3px',
    padding: '0.5rem 0.75rem', fontSize: '0.875rem', color: 'var(--text-primary)',
    outline: 'none', boxSizing: 'border-box', background: 'var(--bg-card)',
  };
  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)',
    letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '0.375rem',
  };

  return (
    <form onSubmit={handleSubmit}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-default)', paddingBottom: '0.875rem', marginBottom: '1.25rem' }}>
        <div>
          <div style={{ fontSize: '0.9375rem', fontWeight: 700, color: 'var(--text-primary)', textTransform: 'capitalize' }}>
            {section.section_type.replace(/_/g, ' ')} Settings
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Edit the content for this section</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {saveMsg && <span style={{ fontSize: '0.8125rem', color: 'var(--brand-hover)', fontWeight: 500 }}>{saveMsg}</span>}
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {/* ── HERO ─────────────────────────────────────────────────────── */}
      {section.section_type === 'hero' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={labelStyle}>Headline</label>
            <input style={inputStyle} type="text" value={(data.title as string) || ''} onChange={e => set('title', e.target.value)} placeholder="Fast & Reliable International Shipping" />
          </div>
          <div>
            <label style={labelStyle}>Subtitle</label>
            <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={3} value={(data.subtitle as string) || ''} onChange={e => set('subtitle', e.target.value)} placeholder="Powering seamless deliveries to 150+ countries..." />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Primary CTA Text</label>
              <input style={inputStyle} type="text" value={(data.cta_text as string) || ''} onChange={e => set('cta_text', e.target.value)} placeholder="Ship Now" />
            </div>
            <div>
              <label style={labelStyle}>Primary CTA Link</label>
              <input style={inputStyle} type="text" value={(data.cta_link as string) || ''} onChange={e => set('cta_link', e.target.value)} placeholder="/book" />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Secondary CTA Text</label>
              <input style={inputStyle} type="text" value={(data.secondary_cta_text as string) || ''} onChange={e => set('secondary_cta_text', e.target.value)} placeholder="Track Shipment" />
            </div>
            <div>
              <label style={labelStyle}>Secondary CTA Link</label>
              <input style={inputStyle} type="text" value={(data.secondary_cta_link as string) || ''} onChange={e => set('secondary_cta_link', e.target.value)} placeholder="/track" />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Background Image URL</label>
            <input style={inputStyle} type="text" value={(data.image_url as string) || ''} onChange={e => set('image_url', e.target.value)} placeholder="/images/hero-bg.jpg or a CDN URL" />
          </div>
        </div>
      )}

      {/* ── GENERIC LIST (services, countries, faq, testimonials) ────── */}
      {['services', 'countries', 'faq', 'testimonials'].includes(section.section_type) && (
        <GenericListEditor data={data} set={set} type={section.section_type} inputStyle={inputStyle} labelStyle={labelStyle} />
      )}
    </form>
  );
}

function GenericListEditor({
  data, set, type, inputStyle, labelStyle,
}: {
  data: Record<string, unknown>;
  set: (k: string, v: unknown) => void;
  type: string;
  inputStyle: React.CSSProperties;
  labelStyle: React.CSSProperties;
}) {
  const items = (data.items as Record<string, unknown>[]) || [];

  const addItem = () => set('items', [...items, {}]);
  const removeItem = (idx: number) => set('items', items.filter((_, i) => i !== idx));
  const updateItem = (idx: number, field: string, value: unknown) => {
    const next = items.map((item, i) => i === idx ? { ...item, [field]: value } : item);
    set('items', next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div>
        <label style={labelStyle}>Section Title</label>
        <input style={inputStyle} type="text" value={(data.title as string) || ''} onChange={e => set('title', e.target.value)} placeholder={`e.g. Our ${type.charAt(0).toUpperCase() + type.slice(1)}`} />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.25rem' }}>
        <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>Items ({items.length})</span>
        <button type="button" onClick={addItem} className="btn-outline" style={{ fontSize: '0.75rem', padding: '0.25rem 0.625rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add item
        </button>
      </div>

      {items.length === 0 && (
        <div style={{ padding: '1rem', background: 'var(--bg-hover)', border: '1px dashed var(--border-default)', borderRadius: '3px', textAlign: 'center', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
          No items yet — click Add item to get started.
        </div>
      )}

      {items.map((item, idx) => (
        <div key={idx} style={{ border: '1px solid var(--border-default)', borderRadius: '3px', padding: '0.875rem', background: 'var(--bg-hover)', position: 'relative' }}>
          <div style={{ position: 'absolute', top: '0.5rem', right: '0.5rem' }}>
            <button type="button" onClick={() => removeItem(idx)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2 }}
              onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#dc2626')}
              onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text-muted)')}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.625rem' }}>
            Item {idx + 1}
          </div>

          {type === 'faq' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <input style={inputStyle} type="text" value={(item.question as string) || ''} onChange={e => updateItem(idx, 'question', e.target.value)} placeholder="Question" />
              <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={2} value={(item.answer as string) || ''} onChange={e => updateItem(idx, 'answer', e.target.value)} placeholder="Answer" />
            </div>
          )}

          {type === 'countries' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <input style={inputStyle} type="text" value={(item.name as string) || ''} onChange={e => updateItem(idx, 'name', e.target.value)} placeholder="Country (e.g. USA)" />
              <input style={inputStyle} type="text" value={(item.flag_url as string) || ''} onChange={e => updateItem(idx, 'flag_url', e.target.value)} placeholder="Flag icon URL" />
            </div>
          )}

          {type === 'testimonials' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <input style={inputStyle} type="text" value={(item.author as string) || ''} onChange={e => updateItem(idx, 'author', e.target.value)} placeholder="Author name" />
                <input style={inputStyle} type="text" value={(item.role as string) || ''} onChange={e => updateItem(idx, 'role', e.target.value)} placeholder="Role / Company" />
              </div>
              <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={3} value={(item.text as string) || ''} onChange={e => updateItem(idx, 'text', e.target.value)} placeholder="Testimonial quote..." />
            </div>
          )}

          {type === 'services' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <input style={inputStyle} type="text" value={(item.title as string) || ''} onChange={e => updateItem(idx, 'title', e.target.value)} placeholder="Service title" />
              <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={2} value={(item.description as string) || ''} onChange={e => updateItem(idx, 'description', e.target.value)} placeholder="Short description" />
              <input style={inputStyle} type="text" value={(item.icon as string) || ''} onChange={e => updateItem(idx, 'icon', e.target.value)} placeholder="Icon name or URL" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
