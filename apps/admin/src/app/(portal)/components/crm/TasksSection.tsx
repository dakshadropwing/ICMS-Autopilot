'use client';

import { useEffect, useState, useCallback } from 'react';
import { crmApi, CRMTask, CRMLead } from '@/lib/api';
import {
  CheckSquare, Plus, RefreshCw, CheckCircle2, Clock,
  Calendar, AlertCircle, X, User, Pencil, Trash2
} from 'lucide-react';
import PageIntro from '../PageIntro';
import PortalModal from '../PortalModal';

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

  // Edit and Delete state
  const [editingTask, setEditingTask] = useState<CRMTask | null>(null);
  const [editForm, setEditForm] = useState({
    lead_id: undefined as number | undefined,
    title: '',
    description: '',
    priority: 'medium',
    status: 'pending',
    due_date: new Date().toISOString().split('T')[0],
  });
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [deletingTask, setDeletingTask] = useState<CRMTask | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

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

  const handleOpenEdit = (task: CRMTask) => {
    setEditingTask(task);
    setEditForm({
      lead_id: task.lead_id || undefined,
      title: task.title || '',
      description: task.description || '',
      priority: task.priority || 'medium',
      status: task.status || 'pending',
      due_date: task.due_date ? new Date(task.due_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
    });
  };

  const handleUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !editForm.title) return;
    setEditSubmitting(true);
    setTaskError('');
    try {
      await crmApi.updateTask(editingTask.id, {
        lead_id: editForm.lead_id,
        title: editForm.title,
        description: editForm.description,
        priority: editForm.priority,
        status: editForm.status,
        due_date: editForm.due_date ? new Date(editForm.due_date).toISOString() : undefined,
      });
      setEditingTask(null);
      loadTasks();
    } catch (err: any) {
      setTaskError(err.message || 'Failed to update task');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!deletingTask) return;
    setDeletingLoading(true);
    setTaskError('');
    try {
      await crmApi.deleteTask(deletingTask.id);
      setDeletingTask(null);
      loadTasks();
    } catch (err: any) {
      setTaskError(err.message || 'Failed to delete task');
    } finally {
      setDeletingLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageIntro
        icon={CheckSquare}
        title="Tasks"
        description="Assign, prioritize, and check off sales team to-dos linked to leads so nothing on the CRM deliverable list slips through."
        stat={`${tasks.length} tasks`}
        actions={
          <button
            onClick={() => setShowAddModal(true)}
            className="btn-primary"
          >
            <Plus size={15} />
            <span>Add Task</span>
          </button>
        }
      />

      {taskError && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700">
          <AlertCircle size={14} /> {taskError}
          <button onClick={() => setTaskError('')} className="ml-auto text-red-400 hover:text-red-600"><X size={12} /></button>
        </div>
      )}

      {/* Task List */}
      <div className="premium-bezel overflow-hidden divide-y divide-gray-100">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw className="animate-spin mx-auto text-[var(--brand-hover)]" size={24} />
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
                      : 'border-gray-300 hover:border-[var(--brand-hover)]'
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

              <div className="flex items-center space-x-3">
                <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  task.priority === 'urgent' ? 'bg-red-100 text-red-700' :
                  task.priority === 'high' ? 'bg-[var(--brand-light,var(--brand-light))] text-[var(--brand-dark,var(--brand-hover))]' :
                  'bg-gray-100 text-gray-700'
                }`}>
                  {task.priority}
                </span>

                <button
                  onClick={() => handleOpenEdit(task)}
                  className="p-1.5 text-gray-400 hover:text-[var(--brand-hover)] hover:bg-gray-100 rounded-lg transition-colors"
                  title="Edit Task"
                >
                  <Pencil size={15} />
                </button>
                <button
                  onClick={() => setDeletingTask(task)}
                  className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  title="Delete Task"
                >
                  <Trash2 size={15} />
                </button>
              </div>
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
        <PortalModal onClose={() => setShowAddModal(false)}>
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
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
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
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={newForm.due_date}
                    onChange={(e) => setNewForm({ ...newForm, due_date: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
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
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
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
                  {submitting ? 'Saving...' : 'Add Task'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <PortalModal onClose={() => setEditingTask(null)}>
          <div className="bg-white rounded-xl max-w-md w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-xl font-bold text-[#171A17]">Edit Sales Task</h3>
              <button onClick={() => setEditingTask(null)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUpdateTask} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Related Lead</label>
                <select
                  value={editForm.lead_id || ''}
                  onChange={(e) => setEditForm({ ...editForm, lead_id: e.target.value ? Number(e.target.value) : undefined })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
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
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Priority</label>
                  <select
                    value={editForm.priority}
                    onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="pending">Pending</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={editForm.due_date}
                    onChange={(e) => setEditForm({ ...editForm, due_date: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="flex-1 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {editSubmitting ? 'Saving...' : 'Update Task'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTask && (
        <PortalModal onClose={() => setDeletingTask(null)}>
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 size={24} />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-bold text-gray-900">Delete Task</h3>
              <p className="text-xs text-gray-500 mt-1">
                Are you sure you want to delete task <span className="font-semibold text-gray-800">"{deletingTask.title}"</span>? This action cannot be undone.
              </p>
            </div>
            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingTask(null)}
                className="flex-1 py-2 border border-gray-200 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteTask}
                disabled={deletingLoading}
                className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
              >
                {deletingLoading ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

