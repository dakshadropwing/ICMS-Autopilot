'use client';

import { useEffect, useState, useCallback } from 'react';
import { crmApi, CRMTask, CRMLead } from '@/lib/api';
import {
  CheckSquare, Plus, RefreshCw, CheckCircle2, Clock,
  Calendar, AlertCircle, X, User
} from 'lucide-react';
import PageIntro from '../PageIntro';

export default function TasksSection() {
  const [tasks, setTasks] = useState<CRMTask[]>([]);
  const [leads, setLeads] = useState<CRMLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newForm, setNewForm] = useState({
    lead_id: undefined as number | undefined,
    title: '',
    description: '',
    priority: 'medium',
    due_date: new Date().toISOString().split('T')[0],
  });
  const [submitting, setSubmitting] = useState(false);

  const [taskError, setTaskError] = useState('');

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const [tData, lData] = await Promise.all([
        crmApi.listTasks(),
        crmApi.listLeads(),
      ]);
      setTasks(tData || []);
      setLeads(lData || []);
    } catch (e: any) {
      setTasks([]);
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleToggleStatus = async (task: CRMTask) => {
    const newStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      await crmApi.updateTask(task.id, { status: newStatus });
      loadTasks();
    } catch (err: any) {
      setTaskError(err.message || 'Failed to update task');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.title) return;
    setSubmitting(true);
    setTaskError('');
    try {
      await crmApi.createTask({
        ...newForm,
        due_date: newForm.due_date ? new Date(newForm.due_date).toISOString() : undefined,
      });
      setShowAddModal(false);
      setNewForm({
        lead_id: undefined,
        title: '',
        description: '',
        priority: 'medium',
        due_date: new Date().toISOString().split('T')[0],
      });
      loadTasks();
    } catch (err: any) {
      setTaskError(err.message || 'Failed to create task');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageIntro
        icon={CheckSquare}
        title="Tasks"
        description="Assign, prioritize, and check off sales team to-dos linked to leads so nothing on the CRM deliverable list slips through."
        stat={`${tasks.length} tasks`}
      />
      {/* Header */}
      <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#171A17]">Sales Team Task List</h2>
          <p className="text-xs text-gray-500 mt-0.5">Assign, prioritize and track CRM deliverables.</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center space-x-2 px-4 py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-lg font-bold text-xs shadow-md transition-all"
        >
          <Plus size={16} />
          <span>Add Task</span>
        </button>
      </div>

      {taskError && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700">
          <AlertCircle size={14} /> {taskError}
          <button onClick={() => setTaskError('')} className="ml-auto text-red-400 hover:text-red-600"><X size={12} /></button>
        </div>
      )}

      {/* Task List */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw className="animate-spin mx-auto text-[#1d4ed8]" size={24} />
          </div>
        ) : tasks.length > 0 ? (
          tasks.map((task) => (
            <div key={task.id} className="p-5 flex items-center justify-between gap-4 hover:bg-gray-50/60 transition-colors">
              <div className="flex items-center space-x-4">
                <button
                  onClick={() => handleToggleStatus(task)}
                  className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-colors ${
                    task.status === 'completed'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-gray-300 hover:border-[#1d4ed8]'
                  }`}
                >
                  {task.status === 'completed' && <CheckCircle2 size={16} />}
                </button>
                <div>
                  <div className={`font-bold text-sm ${task.status === 'completed' ? 'line-through text-gray-400' : 'text-[#171A17]'}`}>
                    {task.title}
                  </div>
                  {task.description && <p className="text-xs text-gray-500 mt-0.5">{task.description}</p>}
                  <div className="text-[11px] text-gray-400 mt-1 flex items-center space-x-3">
                    {task.lead_name && <span>Lead: {task.lead_name}</span>}
                    {task.due_date && <span>Due: {new Date(task.due_date).toLocaleDateString()}</span>}
                  </div>
                </div>
              </div>

              <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                task.priority === 'urgent' ? 'bg-red-100 text-red-700' :
                task.priority === 'high' ? 'bg-amber-100 text-amber-700' :
                'bg-gray-100 text-gray-700'
              }`}>
                {task.priority}
              </span>
            </div>
          ))
        ) : (
          <div className="p-12 text-center text-gray-400">
            <CheckSquare size={32} className="mx-auto text-gray-300 mb-2" />
            <p className="font-semibold text-gray-600">No active tasks</p>
            <p className="text-xs text-gray-400 mt-1">All sales tasks completed!</p>
          </div>
        )}
      </div>

      {/* Add Task Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-white rounded-xl max-w-md w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-xl font-bold text-[#171A17]">Create Sales Task</h3>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Related Lead</label>
                <select
                  value={newForm.lead_id || ''}
                  onChange={(e) => setNewForm({ ...newForm, lead_id: e.target.value ? Number(e.target.value) : undefined })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                >
                  <option value="">None / General Task</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>{l.full_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Task Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Prepare customized rate card for client"
                  value={newForm.title}
                  onChange={(e) => setNewForm({ ...newForm, title: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={newForm.due_date}
                    onChange={(e) => setNewForm({ ...newForm, due_date: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Details..."
                  value={newForm.description}
                  onChange={(e) => setNewForm({ ...newForm, description: e.target.value })}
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
                  {submitting ? 'Saving...' : 'Add Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
