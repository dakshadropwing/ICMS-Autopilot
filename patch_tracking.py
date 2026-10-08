import re

with open('apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx', 'r') as f:
    content = f.read()

# 1. Add state variables
state_vars = """
  // -- Tracking Edit State --
  const [editingTrackingId, setEditingTrackingId] = useState<number | null>(null);
  const [editTrackForm, setEditTrackForm] = useState({ status: '', location: '', description: '', timestamp: '' });
  const [isDeletingTracking, setIsDeletingTracking] = useState<number | null>(null);

  const startEditTracking = (ev: any) => {
    setEditingTrackingId(ev.id);
    setEditTrackForm({
      status: ev.status || '',
      location: ev.location || '',
      description: ev.description || '',
      timestamp: ev.timestamp ? ev.timestamp.slice(0, 16) : '' // format to YYYY-MM-DDThh:mm
    });
  };

  const handleUpdateTracking = async (e: React.FormEvent, eventId: number) => {
    e.preventDefault();
    if (!token) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/shipments/${shipment.id}/tracking/${eventId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status: editTrackForm.status || undefined,
          location: editTrackForm.location || undefined,
          description: editTrackForm.description || undefined,
          timestamp: editTrackForm.timestamp ? new Date(editTrackForm.timestamp).toISOString() : undefined,
        })
      });
      if (!res.ok) throw new Error('Failed to update tracking event');
      setEditingTrackingId(null);
      fetchData(); // reload shipment
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleDeleteTracking = async (eventId: number) => {
    if (!token) return;
    if (!confirm('Are you sure you want to delete this milestone?')) return;
    setIsDeletingTracking(eventId);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/shipments/${shipment.id}/tracking/${eventId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to delete tracking event');
      fetchData();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsDeletingTracking(null);
    }
  };
"""

# Insert state after const [addingEvent, setAddingEvent] = useState(false);
content = content.replace("const [addingEvent, setAddingEvent] = useState(false);", "const [addingEvent, setAddingEvent] = useState(false);\n" + state_vars)

# 2. Replace tracking event map rendering
old_event_render = """<div className="premium-bezel p-4">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
                          <span className="font-extrabold text-xs text-gray-900 uppercase">
                            {ev.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] text-gray-400 font-medium">
                            {formatDateTime(ev.timestamp, 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                          </span>
                        </div>
                        {ev.location && (
                          <p className="text-xs font-bold text-[var(--brand-primary)] flex items-center gap-1">
                            <MapPin size={12} /> {ev.location}
                          </p>
                        )}
                        {ev.description && (
                          <p className="text-xs text-gray-600 mt-1 font-medium leading-relaxed">
                            {ev.description}
                          </p>
                        )}
                      </div>"""

new_event_render = """<div className="premium-bezel p-4 relative group transition-all">
                        {editingTrackingId === ev.id ? (
                          <form onSubmit={(e) => handleUpdateTracking(e, ev.id)} className="space-y-3">
                            <div className="grid grid-cols-2 gap-2">
                              <select 
                                value={editTrackForm.status} 
                                onChange={e => setEditTrackForm({...editTrackForm, status: e.target.value})}
                                className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                              >
                                {['booked', 'picked_up', 'received_hub', 'weight_verified', 'manifested', 'dispatched', 'in_transit', 'arrived_destination', 'customs_cleared', 'out_for_delivery', 'delivered', 'ndr', 'on_hold'].map(st => (
                                  <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
                                ))}
                              </select>
                              <input 
                                type="datetime-local" 
                                value={editTrackForm.timestamp} 
                                onChange={e => setEditTrackForm({...editTrackForm, timestamp: e.target.value})}
                                className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                              />
                            </div>
                            <input 
                              type="text" 
                              placeholder="Location" 
                              value={editTrackForm.location} 
                              onChange={e => setEditTrackForm({...editTrackForm, location: e.target.value})}
                              className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                            />
                            <textarea 
                              placeholder="Description" 
                              value={editTrackForm.description} 
                              onChange={e => setEditTrackForm({...editTrackForm, description: e.target.value})}
                              className="w-full border border-gray-200 rounded px-2 py-1 text-xs resize-none"
                              rows={2}
                            />
                            <div className="flex gap-2 justify-end">
                              <button type="button" onClick={() => setEditingTrackingId(null)} className="px-2 py-1 bg-gray-100 rounded text-xs">Cancel</button>
                              <button type="submit" className="px-2 py-1 bg-[var(--brand-primary)] text-white rounded text-xs font-bold">Save</button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                              <button onClick={() => startEditTracking(ev)} className="p-1.5 bg-gray-100 hover:bg-gray-200 rounded-md text-gray-600" title="Edit">
                                <Edit2 size={13} />
                              </button>
                              <button onClick={() => handleDeleteTracking(ev.id)} disabled={isDeletingTracking === ev.id} className="p-1.5 bg-red-50 hover:bg-red-100 rounded-md text-red-600 disabled:opacity-50" title="Delete">
                                <Trash2 size={13} />
                              </button>
                            </div>
                            <div className="flex items-center justify-between flex-wrap gap-2 mb-1 pr-16">
                              <span className="font-extrabold text-xs text-gray-900 uppercase">
                                {ev.status.replace(/_/g, ' ')}
                              </span>
                              <span className="text-[11px] text-gray-400 font-medium">
                                {formatDateTime(ev.timestamp, 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                              </span>
                            </div>
                            {ev.location && (
                              <p className="text-xs font-bold text-[var(--brand-primary)] flex items-center gap-1">
                                <MapPin size={12} /> {ev.location}
                              </p>
                            )}
                            {ev.description && (
                              <p className="text-xs text-gray-600 mt-1 font-medium leading-relaxed">
                                {ev.description}
                              </p>
                            )}
                          </>
                        )}
                      </div>"""

content = content.replace(old_event_render, new_event_render)

with open('apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx', 'w') as f:
    f.write(content)
print("Updated successfully")
