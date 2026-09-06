'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { crmApi, CRMFollowUp, CRMLead } from '@/lib/api';
import {
  PhoneCall, Mail, MessageSquare, Clock, Calendar, CheckCircle2,
  Plus, AlertCircle, RefreshCw, X, ChevronRight, User
} from 'lucide-react';
import PageIntro from '../PageIntro';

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
      />
      {/* Header & Tabs */}
      <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#171A17]">Follow-up Reminders</h2>
          <p className="text-xs text-gray-500 mt-0.5">Stay on top of every customer engagement milestone.</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex bg-gray-100 p-1 rounded-lg">
            {(['all', 'today', 'overdue', 'completed'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 rounded-xl text-xs font-bold capitalize transition-all ${
                  activeTab === tab ? 'bg-white text-[#171A17] shadow-xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center space-x-2 px-4 py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-lg font-bold text-xs shadow-md transition-all"
          >
            <Plus size={16} />
            <span>Schedule</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700">
          <AlertCircle size={14} /> {actionError}
          <button onClick={() => setActionError('')} className="ml-auto text-red-400 hover:text-red-600"><X size={12} /></button>
        </div>
      )}

      {/* Follow-ups List */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw className="animate-spin mx-auto text-[#1d4ed8]" size={24} />
          </div>
        ) : filtered.length > 0 ? (
          filtered.map((item) => (
            <div key={item.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gray-50/60 transition-colors">
              <div className="flex items-start space-x-4">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-white flex-shrink-0 ${
                  item.type === 'WhatsApp' ? 'bg-emerald-600' :
                  item.type === 'Email' ? 'bg-blue-600' :
                  'bg-[#1d4ed8]'
                }`}>
                  {item.type === 'WhatsApp' ? <MessageSquare size={18} /> :
                   item.type === 'Email' ? <Mail size={18} /> :
                   <PhoneCall size={18} />}
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h4 className="font-bold text-sm text-[#171A17]">{item.title}</h4>
                    <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md text-[10px] font-bold">
                      {item.type}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      item.priority === 'urgent' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                    }`}>
                      {item.priority}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1 flex items-center space-x-3">
                    {item.lead_name && <span className="font-semibold text-gray-700">{item.lead_name} ({item.lead_phone})</span>}
                    <span>Due: {new Date(item.due_date).toLocaleDateString()} {item.due_time}</span>
                  </div>
                  {item.notes && <p className="text-xs text-gray-600 mt-1.5 italic bg-gray-50 p-2 rounded-lg">{item.notes}</p>}
                </div>
              </div>

              <div className="flex items-center space-x-2 self-end sm:self-center">
                {item.status !== 'completed' ? (
                  <button
                    onClick={() => handleMarkComplete(item.id)}
                    className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 rounded-xl text-xs font-bold transition-colors flex items-center space-x-1.5"
                  >
                    <CheckCircle2 size={14} />
                    <span>Complete</span>
                  </button>
                ) : (
                  <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold">
                    Completed
                  </span>
                )}
              </div>
            </div>
          ))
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-white rounded-xl max-w-md w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-xl font-bold text-[#171A17]">Schedule Follow-up</h3>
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
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                >
                  <option value="">Select a lead...</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>{l.full_name} ({l.phone})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Call for rate card discount review"
                  value={newForm.title}
                  onChange={(e) => setNewForm({ ...newForm, title: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Type</label>
                  <select
                    value={newForm.type}
                    onChange={(e) => setNewForm({ ...newForm, type: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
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
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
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
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Time</label>
                  <input
                    type="time"
                    value={newForm.due_time}
                    onChange={(e) => setNewForm({ ...newForm, due_time: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  placeholder="Key discussion points..."
                  value={newForm.notes}
                  onChange={(e) => setNewForm({ ...newForm, notes: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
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
                  className="flex-1 py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submitting ? 'Scheduling...' : 'Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
