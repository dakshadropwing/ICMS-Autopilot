'use client';

import { useState, useEffect } from 'react';
import { Save, Plus, Trash2, Edit, ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';

export default function CmsAdminPage() {
  const [page, setPage] = useState<any>(null);
  const [sections, setSections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeSection, setActiveSection] = useState<any>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      // Fetch all pages
      const pages = await apiFetch<any[]>('/api/cms/pages');
      let homePage = pages.find((p: any) => p.slug === 'home');
      
      // Auto-create home page if it doesn't exist
      if (!homePage) {
        homePage = await apiFetch<any>('/api/cms/pages', {
          method: 'POST',
          body: JSON.stringify({ slug: 'home', title: 'Homepage', is_published: true })
        });
      }
      setPage(homePage);
      
      // Assume backend returns sections in homePage
      setSections(homePage.sections || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };
  
  const handleTogglePublish = async () => {
    if (!page) return;
    try {
      const updated = await apiFetch<any>(`/api/cms/pages/${page.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_published: !page.is_published })
      });
      setPage(updated);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCreateSection = async (type: string) => {
    if (!page) return;
    try {
      const newSection = await apiFetch<any>(`/api/cms/pages/${page.id}/sections`, {
        method: 'POST',
        body: JSON.stringify({ section_type: type, content_json: {}, sort_order: sections.length })
      });
      setSections([...sections, newSection]);
      setActiveSection(newSection);
    } catch (e) {
      console.error(e);
    }
  };

  const handleUpdateSection = async (sectionId: number, content_json: any) => {
    setSaving(true);
    try {
      const updated = await apiFetch<any>(`/api/cms/sections/${sectionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content_json })
      });
      setSections(sections.map(s => s.id === sectionId ? updated : s));
      setActiveSection(updated);
      alert('Saved successfully!');
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async (sectionId: number) => {
    if (!confirm('Are you sure?')) return;
    try {
      await apiFetch(`/api/cms/sections/${sectionId}`, { method: 'DELETE' });
      setSections(sections.filter(s => s.id !== sectionId));
      if (activeSection?.id === sectionId) setActiveSection(null);
    } catch (e) {
      console.error(e);
    }
  };

  if (loading) return <div className="p-8 text-center text-gray-500">Loading CMS...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Homepage Editor</h2>
          <p className="text-xs text-gray-500 mt-1">Manage the content of your public homepage. Changes here will appear on your white-label portal.</p>
        </div>
        
        <div className="flex items-center gap-3">
          {page && (
            <button
              onClick={handleTogglePublish}
              className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 ${page.is_published ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}
            >
              {page.is_published ? <Eye size={16} /> : <EyeOff size={16} />}
              {page.is_published ? 'Published (Live)' : 'Draft (Hidden)'}
            </button>
          )}
          <div className="relative group">
            <button className="bg-[#2C6E35] text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-[#1A4A22]">
              <Plus size={16} /> Add Section
            </button>
            <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-100 rounded-xl shadow-xl hidden group-hover:block z-10 overflow-hidden">
              <button onClick={() => handleCreateSection('hero')} className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 border-b border-gray-50">Hero Banner</button>
              <button onClick={() => handleCreateSection('services')} className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 border-b border-gray-50">Services List</button>
              <button onClick={() => handleCreateSection('countries')} className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 border-b border-gray-50">Countries/Hubs</button>
              <button onClick={() => handleCreateSection('faq')} className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 border-b border-gray-50">FAQ List</button>
              <button onClick={() => handleCreateSection('testimonials')} className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50">Testimonials</button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500 mb-4">Page Sections</h3>
          {sections.length === 0 ? (
            <div className="p-6 bg-white rounded-2xl border border-gray-100 text-center text-sm text-gray-500">
              No sections added yet. Click Add Section to build your homepage.
            </div>
          ) : (
            sections.sort((a,b)=> a.sort_order - b.sort_order).map((section, idx) => (
              <div 
                key={section.id} 
                onClick={() => setActiveSection(section)}
                className={`p-4 rounded-xl border cursor-pointer transition-all ${activeSection?.id === section.id ? 'bg-blue-50 border-blue-200 shadow-sm' : 'bg-white border-gray-100 hover:border-gray-300'} flex items-center justify-between`}
              >
                <div>
                  <div className={`font-bold text-sm ${activeSection?.id === section.id ? 'text-blue-700' : 'text-gray-900'}`}>
                    {section.section_type.charAt(0).toUpperCase() + section.section_type.slice(1)}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">Section {idx + 1}</div>
                </div>
                <button onClick={(e) => { e.stopPropagation(); handleDeleteSection(section.id); }} className="text-gray-400 hover:text-red-500 p-2"><Trash2 size={16} /></button>
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-2 bg-white rounded-3xl shadow-sm border border-gray-100 p-6 min-h-[500px]">
          {!activeSection ? (
            <div className="h-full flex items-center justify-center text-gray-400 flex-col gap-3">
              <Edit size={32} />
              <p className="text-sm">Select a section to edit its content</p>
            </div>
          ) : (
            <SectionEditor 
              key={activeSection.id} 
              section={activeSection} 
              onSave={(content) => handleUpdateSection(activeSection.id, content)} 
              saving={saving}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function SectionEditor({ section, onSave, saving }: { section: any, onSave: (data: any) => void, saving: boolean }) {
  const [data, setData] = useState<any>(section.content_json || {});

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(data);
  };

  const updateField = (field: string, value: any) => {
    setData({ ...data, [field]: value });
  };

  return (
    <form onSubmit={handleSave} className="flex flex-col h-full">
      <div className="flex items-center justify-between border-b border-gray-100 pb-4 mb-6">
        <h3 className="font-bold text-lg text-gray-900 capitalize">{section.section_type} Settings</h3>
        <button type="submit" disabled={saving} className="bg-blue-600 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-blue-700 disabled:opacity-50">
          <Save size={16} /> {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
      
      <div className="flex-1 overflow-y-auto pr-2 space-y-6">
        {section.section_type === 'hero' && (
          <>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-2">Headline</label>
              <input type="text" value={data.title || ''} onChange={e => updateField('title', e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold" placeholder="e.g. Fast & Reliable" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-2">Subtitle</label>
              <textarea value={data.subtitle || ''} onChange={e => updateField('subtitle', e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-sm" rows={3} placeholder="e.g. Powering seamless deliveries..." />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-2">Primary CTA Text</label>
                <input type="text" value={data.cta_text || ''} onChange={e => updateField('cta_text', e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold" placeholder="e.g. Ship Now" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-2">Primary CTA Link</label>
                <input type="text" value={data.cta_link || ''} onChange={e => updateField('cta_link', e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-sm" placeholder="e.g. /booking" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-2">Hero Background Image URL (Media Library)</label>
              <div className="flex gap-2">
                <input type="text" value={data.image_url || ''} onChange={e => updateField('image_url', e.target.value)} className="flex-1 border-2 border-gray-200 rounded-xl px-4 py-3 text-sm" placeholder="/images/hero.jpg" />
                <button type="button" className="px-4 py-3 bg-gray-100 text-gray-600 text-sm font-bold rounded-xl whitespace-nowrap">Browse Media</button>
              </div>
            </div>
          </>
        )}
        
        {(section.section_type === 'services' || section.section_type === 'countries' || section.section_type === 'faq' || section.section_type === 'testimonials') && (
          <GenericListEditor data={data} updateField={updateField} type={section.section_type} />
        )}
      </div>
    </form>
  );
}

function GenericListEditor({ data, updateField, type }: { data: any, updateField: any, type: string }) {
  const items = data.items || [];
  
  const addItem = () => {
    updateField('items', [...items, {}]);
  };
  
  const removeItem = (idx: number) => {
    const newItems = [...items];
    newItems.splice(idx, 1);
    updateField('items', newItems);
  };
  
  const updateItem = (idx: number, field: string, value: any) => {
    const newItems = [...items];
    newItems[idx] = { ...newItems[idx], [field]: value };
    updateField('items', newItems);
  };
  
  return (
    <div>
      <div className="mb-4">
        <label className="block text-xs font-bold text-gray-600 uppercase mb-2">Section Title (Optional)</label>
        <input type="text" value={data.title || ''} onChange={e => updateField('title', e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold" placeholder={`e.g. Our ${type}`} />
      </div>
      
      <div className="flex items-center justify-between mb-4 mt-8">
        <h4 className="font-bold text-gray-900">{type.charAt(0).toUpperCase() + type.slice(1)} Items ({items.length})</h4>
        <button type="button" onClick={addItem} className="text-xs font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-blue-100">
          <Plus size={14} /> Add Item
        </button>
      </div>
      
      <div className="space-y-4">
        {items.map((item: any, idx: number) => (
          <div key={idx} className="p-4 border border-gray-200 rounded-2xl bg-gray-50 relative group">
            <button type="button" onClick={() => removeItem(idx)} className="absolute -right-2 -top-2 bg-red-100 text-red-600 p-1.5 rounded-full shadow-sm hidden group-hover:block hover:bg-red-200">
              <Trash2 size={14} />
            </button>
            
            {type === 'faq' ? (
              <div className="space-y-3">
                <input type="text" value={item.question || ''} onChange={e => updateItem(idx, 'question', e.target.value)} placeholder="Question" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold" />
                <textarea value={item.answer || ''} onChange={e => updateItem(idx, 'answer', e.target.value)} placeholder="Answer" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" rows={2} />
              </div>
            ) : type === 'countries' ? (
              <div className="grid grid-cols-2 gap-3">
                <input type="text" value={item.name || ''} onChange={e => updateItem(idx, 'name', e.target.value)} placeholder="Country Name (e.g. USA)" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold" />
                <input type="text" value={item.flag_url || ''} onChange={e => updateItem(idx, 'flag_url', e.target.value)} placeholder="Flag Icon URL" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              </div>
            ) : type === 'testimonials' ? (
              <div className="space-y-3">
                 <input type="text" value={item.author || ''} onChange={e => updateItem(idx, 'author', e.target.value)} placeholder="Author Name" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold" />
                 <input type="text" value={item.role || ''} onChange={e => updateItem(idx, 'role', e.target.value)} placeholder="Author Role / Company" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                 <textarea value={item.text || ''} onChange={e => updateItem(idx, 'text', e.target.value)} placeholder="Testimonial Quote" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" rows={3} />
               </div>
            ) : (
               <div className="space-y-3">
                 <input type="text" value={item.title || ''} onChange={e => updateItem(idx, 'title', e.target.value)} placeholder="Service Title" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold" />
                 <textarea value={item.description || ''} onChange={e => updateItem(idx, 'description', e.target.value)} placeholder="Description" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" rows={2} />
                 <input type="text" value={item.icon || ''} onChange={e => updateItem(idx, 'icon', e.target.value)} placeholder="Icon Name or URL" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
               </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
