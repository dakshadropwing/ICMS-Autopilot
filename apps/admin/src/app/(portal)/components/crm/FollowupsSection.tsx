'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { crmApi, CRMFollowUp, CRMLead } from '@/lib/api';
import {
  PhoneCall, Mail, MessageSquare, Clock, Calendar, CheckCircle2,
  Plus, AlertCircle, RefreshCw, X, ChevronRight, User, Pencil, Trash2
} from 'lucide-react';
import PageIntro from '../PageIntro';
import PortalModal from '../PortalModal';

export default function FollowupsSection() {
  const searchParams = useSearchParams();
  const [followups, setFollowups] = useState<CRMFollowUp[]>([]);
  const [leads, setLeads] = useState<CRMLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'all' | 'today' | 'overdue' | 'completed'>('all');
  
  // Schedule Modal
  const [showAddModal, setShowAddModal] = useState(false);

  useEffect(() => {
    if (searchParams?.get('action') === 'new') {
      setShowAddModal(true);
      const qLeadId = searchParams?.get('leadId');
      if (qLeadId && !isNaN(Number(qLeadId))) {
        setNewForm(prev => ({ ...prev, lead_id: Number(qLeadId) }));
      }
    }
  }, [searchParams]);
  const [newForm, setNewForm] = useState({
    lead_id: undefined as number | undefined,
    title: '',
    type: 'Call',
    due_date: new Date().toISOString().split('T')[0],
    due_time: '11:00',
    priority: 'medium',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Edit Follow-up state
  const [editingFollowup, setEditingFollowup] = useState<CRMFollowUp | null>(null);
  const [editForm, setEditForm] = useState({
    title: '',
    type: 'Call',
    due_date: new Date().toISOString().split('T')[0],
    due_time: '11:00',
    priority: 'medium',
    status: 'pending',
    notes: '',
  });
  const [submittingEdit, setSubmittingEdit] = useState(false);

  // Delete Follow-up state
  const [deletingFollowup, setDeletingFollowup] = useState<CRMFollowUp | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  const [actionError, setActionError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fData, lData] = await Promise.all([
        crmApi.listFollowups(),
        crmApi.listLeads(),
      ]);
      setFollowups(fData || []);
      setLeads(lData || []);
    } catch (e: any) {
      setFollowups([]);
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleMarkComplete = async (id: number) => {
    setActionError('');
    try {
      await crmApi.updateFollowup(id, {
        status: 'completed',
        outcome: 'Follow-up completed successfully.',
      });
      loadData();
    } catch (err: any) {
      setActionError(err.message || 'Failed to complete follow-up');
    }
  };

  const handleOpenEditFollowup = (item: CRMFollowUp) => {
    setEditingFollowup(item);
    setEditForm({
      title: item.title || '',
      type: item.type || 'Call',
      due_date: item.due_date ? item.due_date.split('T')[0] : new Date().toISOString().split('T')[0],
      due_time: item.due_time || '11:00',
      priority: item.priority || 'medium',
      status: item.status || 'pending',
      notes: item.notes || '',
    });
    setActionError('');
  };

  const handleUpdateFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFollowup || !editForm.title) return;
    setSubmittingEdit(true);
    try {
      await crmApi.updateFollowup(editingFollowup.id, {
        ...editForm,
        due_date: new Date(`${editForm.due_date}T${editForm.due_time || '10:00'}:00`).toISOString(),
      });
      setEditingFollowup(null);
      loadData();
    } catch (err: any) {
      setActionError(err.message || 'Failed to update follow-up');
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleDeleteFollowup = async () => {
    if (!deletingFollowup) return;
    setDeletingLoading(true);
    try {
      await crmApi.deleteFollowup(deletingFollowup.id);
      setDeletingFollowup(null);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to delete follow-up');
    } finally {
      setDeletingLoading(false);
    }
  };

  const handleCreateFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.title || !newForm.due_date) return;
    setSubmitting(true);
    try {
      await crmApi.createFollowup({
        ...newForm,
        due_date: new Date(`${newForm.due_date}T${newForm.due_time || '10:00'}:00`).toISOString(),
      });
      setShowAddModal(false);
      setNewForm({
        lead_id: undefined,
        title: '',
        type: 'Call',
        due_date: new Date().toISOString().split('T')[0],
        due_time: '11:00',
        priority: 'medium',
        notes: '',
      });
      loadData();
    } catch (err: any) {
      setActionError(err.message || 'Failed to schedule follow-up');
    } finally {
      setSubmitting(false);
    }
  };

  // Filter followups by tab
  const todayStr = new Date().toISOString().split('T')[0];
  const filtered = followups.filter((f) => {
    if (activeTab === 'completed') return f.status === 'completed';
    if (f.status === 'completed') return false;
    const fDate = f.due_date ? f.due_date.split('T')[0] : '';
    if (activeTab === 'today') return fDate === todayStr;
    if (activeTab === 'overdue') return fDate < todayStr;
    return true;
  });

  return (
    <div className="space-y-6">
      <PageIntro
        icon={Clock}
        title="Follow-ups"
        description="Schedule and track calls, emails, and WhatsApp follow-ups with leads so no customer engagement milestone is missed."
        stat={`${followups.length} follow-ups`}
        actions={
          <>
            <div className="seg-control">
              {(['all', 'today', 'overdue', 'completed'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`seg-control__item ${activeTab === tab ? 'seg-control__item--active' : ''}`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <button
              onClick={() => setShowAddModal(true)}
              className="btn-primary"
            >
              <Plus size={15} />
              <span>Schedule Follow-up</span>
            </button>
          </>
        }
      />

      {actionError && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700">
          <AlertCircle size={14} /> {actionError}
          <button onClick={() => setActionError('')} className="ml-auto text-red-400 hover:text-red-600"><X size={12} /></button>
        </div>
      )}

      {/* Follow-ups List */}
      <div className="premium-bezel overflow-hidden divide-y divide-gray-100">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw className="animate-spin mx-auto text-[var(--brand-hover)]" size={24} />
          </div>
        ) : filtered.length > 0 ? (
          filtered.map((item) => {
            const fDate = item.due_date ? item.due_date.split('T')[0] : '';
            const isOverdue = item.status !== 'completed' && fDate && fDate < todayStr;
            const isToday = fDate === todayStr;
            const cleanPhone = (item.lead_phone || '').replace(/\D/g, '');

            return (
              <div key={item.id} className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                isOverdue ? 'bg-red-50/20 hover:bg-red-50/40' : 'hover:bg-gray-50/60'
              }`}>
                <div className="flex items-start space-x-4">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-white flex-shrink-0 shadow-xs ${
                    item.type === 'WhatsApp' ? 'bg-emerald-600' :
                    item.type === 'Email' ? 'bg-[var(--brand-primary,var(--brand-primary))]' :
                    item.type === 'Meeting' ? 'bg-indigo-600' :
                    'bg-[var(--brand-hover)]'
                  }`}>
                    {item.type === 'WhatsApp' ? <MessageSquare size={18} /> :
                     item.type === 'Email' ? <Mail size={18} /> :
                     item.type === 'Meeting' ? <Calendar size={18} /> :
                     <PhoneCall size={18} />}
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-md text-[10px] font-extrabold uppercase tracking-wider">
                        Purpose:
                      </span>
                      <h4 className="font-bold text-sm text-[#171A17]">{item.title}</h4>
                      <span className="px-2 py-0.5 bg-gray-100 text-gray-700 rounded-md text-[10px] font-bold uppercase tracking-wider">
                        {item.type}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                        item.priority === 'urgent' ? 'bg-red-100 text-red-700 border border-red-200' :
                        item.priority === 'high' ? 'bg-amber-100 text-amber-700 border border-amber-200' :
                        item.priority === 'low' ? 'bg-slate-100 text-slate-700 border border-slate-200' :
                        'bg-[var(--brand-light,var(--brand-light))] text-[var(--brand-dark,var(--brand-hover))] border border-[var(--brand-tint-border,#d2ebd4)]'
                      }`}>
                        {item.priority}
                      </span>
                      {isOverdue && (
                        <span className="px-2 py-0.5 bg-red-600 text-white rounded-md text-[10px] font-extrabold tracking-wider flex items-center gap-1">
                          <AlertCircle size={10} /> Overdue
                        </span>
                      )}
                      {isToday && item.status !== 'completed' && (
                        <span className="px-2 py-0.5 bg-amber-500 text-white rounded-md text-[10px] font-bold">
                          Due Today
                        </span>
                      )}
                    </div>

                    {/* Lead info & quick communication actions */}
                    <div className="text-xs text-gray-600 flex flex-wrap items-center gap-2.5">
                      {item.lead_name && (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-gray-800 bg-gray-100/80 px-2 py-0.5 rounded">
                          <User size={12} className="text-gray-500" />
                          <span>{item.lead_name}</span>
                          {item.lead_phone && (
                            <span className="text-gray-500 font-normal">({item.lead_phone})</span>
                          )}
                        </span>
                      )}

                      {cleanPhone && (
                        <div className="inline-flex items-center gap-1">
                          <a
                            href={`tel:${item.lead_phone}`}
                            title="Call Lead"
                            className="p-1 text-emerald-700 hover:bg-emerald-100 rounded transition-colors"
                          >
                            <PhoneCall size={12} />
                          </a>
                          <a
                            href={`https://wa.me/${cleanPhone}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="WhatsApp Lead"
                            className="p-1 text-emerald-700 hover:bg-emerald-100 rounded transition-colors"
                          >
                            <MessageSquare size={12} />
                          </a>
                        </div>
                      )}

                      <span className="text-gray-400">·</span>
                      <span className="text-gray-500 flex items-center gap-1">
                        <Calendar size={12} />
                        Due: {new Date(item.due_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} {item.due_time}
                      </span>

                      {item.assigned_user_name && (
                        <>
                          <span className="text-gray-400">·</span>
                          <span className="text-gray-500 text-[11px]">
                            Assigned: <strong className="text-gray-700">{item.assigned_user_name}</strong>
                          </span>
                        </>
                      )}
                    </div>

                    {item.notes && (
                      <p className="text-xs text-gray-600 mt-1 italic bg-gray-50/90 p-2 rounded-lg border border-gray-100">
                        {item.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center space-x-1.5 self-end sm:self-center">
                  {item.status !== 'completed' ? (
                    <button
                      onClick={() => handleMarkComplete(item.id)}
                      className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 rounded-lg text-xs font-bold transition-colors flex items-center space-x-1 shadow-xs"
                      title="Mark follow-up completed"
                    >
                      <CheckCircle2 size={13} />
                      <span>Complete</span>
                    </button>
                  ) : (
                    <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg text-[11px] font-bold flex items-center gap-1">
                      <CheckCircle2 size={12} /> Completed
                    </span>
                  )}
                  <button
                    onClick={() => handleOpenEditFollowup(item)}
                    className="p-1.5 bg-gray-100 hover:bg-blue-600 hover:text-white rounded-lg text-gray-600 transition-colors"
                    title="Edit Follow-up"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={() => setDeletingFollowup(item)}
                    className="p-1.5 bg-gray-100 hover:bg-red-600 hover:text-white rounded-lg text-gray-600 transition-colors"
                    title="Delete Follow-up"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-12 text-center text-gray-400">
            <Clock size={32} className="mx-auto text-gray-300 mb-2" />
            <p className="font-semibold text-gray-600">No follow-ups found</p>
            <p className="text-xs text-gray-400 mt-1">You're all caught up for this view!</p>
          </div>
        )}
      </div>

      {/* Schedule Follow-up Modal */}
      {showAddModal && (
        <PortalModal onClose={() => setShowAddModal(false)}>
          <div className="bg-white rounded-xl max-w-md w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-bold text-[#171A17]">Schedule Follow-up</h3>
                <p className="text-xs text-gray-500 mt-0.5">Set reminders to engage leads and drive pipeline velocity</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateFollowup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Related Lead (Optional)</label>
                <select
                  value={newForm.lead_id || ''}
                  onChange={(e) => setNewForm({ ...newForm, lead_id: e.target.value ? Number(e.target.value) : undefined })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                >
                  <option value="">Select a lead (or leave unassigned)...</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.full_name} {l.company_name ? `(${l.company_name})` : ''} · {l.phone}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Purpose / Subject of Follow-up *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rate negotiation / KYC verification / Commercial customs enquiry"
                  value={newForm.title}
                  onChange={(e) => setNewForm({ ...newForm, title: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
                <p className="text-[11px] text-gray-500 mt-1">Clearly mention the objective and topic of discussion for this follow-up.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Follow-up Type</label>
                  <select
                    value={newForm.type}
                    onChange={(e) => setNewForm({ ...newForm, type: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="Call">Call</option>
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Email">Email</option>
                    <option value="Meeting">Meeting</option>
                    <option value="Quote Follow-up">Quote Follow-up</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Priority</label>
                  <select
                    value={newForm.priority}
                    onChange={(e) => setNewForm({ ...newForm, priority: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Due Date *</label>
                  <input
                    type="date"
                    required
                    value={newForm.due_date}
                    onChange={(e) => setNewForm({ ...newForm, due_date: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Time</label>
                  <input
                    type="time"
                    value={newForm.due_time}
                    onChange={(e) => setNewForm({ ...newForm, due_time: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Discussion Agenda / Notes</label>
                <textarea
                  rows={3}
                  placeholder="Key talking points, previous objections, agreed action items..."
                  value={newForm.notes}
                  onChange={(e) => setNewForm({ ...newForm, notes: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submitting ? 'Scheduling...' : 'Schedule Follow-up'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Edit Follow-up Modal */}
      {editingFollowup && (
        <PortalModal onClose={() => setEditingFollowup(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-black text-[#171A17]">Edit Follow-up</h3>
                <p className="text-xs text-gray-500 mt-0.5">Modify scheduled reminder</p>
              </div>
              <button onClick={() => setEditingFollowup(null)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUpdateFollowup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Purpose / Title *</label>
                <input
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Communication Channel</label>
                  <select
                    value={editForm.type}
                    onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="Call">Call</option>
                    <option value="Email">Email</option>
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Meeting">Meeting</option>
                    <option value="Quote Follow-up">Quote Follow-up</option>
                    <option value="General">General</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Priority</label>
                  <select
                    value={editForm.priority}
                    onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Due Date *</label>
                  <input
                    type="date"
                    required
                    value={editForm.due_date}
                    onChange={(e) => setEditForm({ ...editForm, due_date: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Time</label>
                  <input
                    type="time"
                    value={editForm.due_time}
                    onChange={(e) => setEditForm({ ...editForm, due_time: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                >
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                  <option value="rescheduled">Rescheduled</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Discussion Agenda / Notes</label>
                <textarea
                  rows={3}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingFollowup(null)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingEdit}
                  className="flex-1 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submittingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Delete Confirmation Modal */}
      {deletingFollowup && (
        <PortalModal onClose={() => setDeletingFollowup(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-red-600">
              <div className="p-3 bg-red-100 rounded-xl">
                <Trash2 size={24} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">Delete Follow-up</h3>
                <p className="text-xs text-gray-500">This reminder will be removed.</p>
              </div>
            </div>

            <p className="text-xs text-gray-600 leading-relaxed">
              Are you sure you want to delete follow-up <strong className="text-gray-900">{deletingFollowup.title}</strong>?
            </p>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingFollowup(null)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteFollowup}
                disabled={deletingLoading}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
              >
                {deletingLoading ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
