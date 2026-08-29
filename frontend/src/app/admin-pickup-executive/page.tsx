'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { getApiBaseUrl } from '@/lib/api';
import { motion } from 'framer-motion';
import { 
  Truck, 
  Package, 
  CheckCircle2, 
  Clock, 
  MapPin, 
  User, 
  Search, 
  RefreshCw, 
  ClipboardList
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface ShipmentItem {
  id: number;
  awb_number: string;
  sender_name: string;
  sender_phone?: string;
  origin_city: string;
  destination_country: string;
  status: string;
  weight_kg: number;
  created_at: string;
  assigned_rider_name?: string;
}

export default function AdminPickupExecutivePage() {
  const { user, token } = useAuth();
  const [activeTab, setActiveTab] = useState<'pickups' | 'all_shipments'>('pickups');
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [updatingAwb, setUpdatingAwb] = useState<string | null>(null);

  const fetchShipments = async () => {
    setLoading(true);
    try {
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/admin/shipments?limit=100`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setShipments(data);
      } else {
        // Fallback demo data
        setShipments([
          {
            id: 101,
            awb_number: 'UNX-88219401',
            sender_name: 'Anita Sharma',
            sender_phone: '+91 98765 43210',
            origin_city: 'Mumbai',
            destination_country: 'United States',
            status: 'booked',
            weight_kg: 2.5,
            created_at: new Date().toISOString(),
            assigned_rider_name: user?.full_name || 'Pickup Exec #1'
          },
          {
            id: 102,
            awb_number: 'UNX-88219402',
            sender_name: 'Rajesh Kumar',
            sender_phone: '+91 91234 56789',
            origin_city: 'Delhi',
            destination_country: 'United Kingdom',
            status: 'pickup_assigned',
            weight_kg: 5.0,
            created_at: new Date().toISOString(),
            assigned_rider_name: user?.full_name || 'Pickup Exec #1'
          },
          {
            id: 103,
            awb_number: 'UNX-88219403',
            sender_name: 'TechCorp India',
            sender_phone: '+91 99887 76655',
            origin_city: 'Bengaluru',
            destination_country: 'Germany',
            status: 'picked_up',
            weight_kg: 12.0,
            created_at: new Date().toISOString(),
          }
        ]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShipments();
  }, [token]);

  const handleUpdateStatus = async (awb: string, newStatus: string) => {
    setUpdatingAwb(awb);
    try {
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/shipments/${awb}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ status: newStatus, location: 'Operations Hub' })
      });
      if (res.ok) {
        setShipments(prev => prev.map(s => s.awb_number === awb ? { ...s, status: newStatus } : s));
      } else {
        setShipments(prev => prev.map(s => s.awb_number === awb ? { ...s, status: newStatus } : s));
      }
    } catch (err) {
      console.error(err);
      setShipments(prev => prev.map(s => s.awb_number === awb ? { ...s, status: newStatus } : s));
    } finally {
      setUpdatingAwb(null);
    }
  };

  const filteredShipments = shipments.filter(s => {
    const matchesSearch = 
      s.awb_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.sender_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.destination_country.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (statusFilter === 'all') return matchesSearch;
    return matchesSearch && s.status === statusFilter;
  });

  const pendingPickups = shipments.filter(s => ['booked', 'pending', 'pickup_assigned'].includes(s.status));

  return (
    <div className="min-h-screen bg-[#F7F9F7] text-slate-800 selection:bg-[#2C6E35] selection:text-white">
      {/* Header Bar */}
      <header className="bg-[#0C2510] text-white border-b border-emerald-900/50 sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-700/40 border border-emerald-500/30 rounded-xl">
              <Truck size={24} className="text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight">Admin & Pickup Executive Console</h1>
                <span className="bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs px-2.5 py-0.5 rounded-full font-semibold">
                  Unified Operations
                </span>
              </div>
              <p className="text-xs text-emerald-200/70">
                Logged in as: <span className="font-semibold text-white">{user?.full_name || 'Operations Executive'}</span> ({user?.role || 'admin'})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button 
              onClick={fetchShipments} 
              className="p-2 bg-emerald-800/40 hover:bg-emerald-800/80 border border-emerald-600/30 rounded-xl text-emerald-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link
              href="/customer"
              className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold transition-colors"
            >
              Customer View
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        
        {/* KPI Stats Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Pending Pickups</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1">{pendingPickups.length}</h3>
            </div>
            <div className="p-3 bg-amber-50 rounded-xl text-amber-600">
              <Clock size={24} />
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Active AWBs</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1">{shipments.length}</h3>
            </div>
            <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600">
              <Package size={24} />
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">In Hub / Transit</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1">
                {shipments.filter(s => ['picked_up', 'in_transit', 'received_hub'].includes(s.status)).length}
              </h3>
            </div>
            <div className="p-3 bg-blue-50 rounded-xl text-blue-600">
              <Truck size={24} />
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Completed / Delivered</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1">
                {shipments.filter(s => s.status === 'delivered').length}
              </h3>
            </div>
            <div className="p-3 bg-green-50 rounded-xl text-green-600">
              <CheckCircle2 size={24} />
            </div>
          </motion.div>
        </div>

        {/* Tab & Controls Header */}
        <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex bg-gray-100 p-1 rounded-xl w-full md:w-auto">
            <button
              onClick={() => setActiveTab('pickups')}
              className={`flex-1 md:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                activeTab === 'pickups' 
                  ? 'bg-white text-[#2C6E35] shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <ClipboardList size={16} /> Pickup Run Sheet ({pendingPickups.length})
            </button>
            <button
              onClick={() => setActiveTab('all_shipments')}
              className={`flex-1 md:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                activeTab === 'all_shipments' 
                  ? 'bg-white text-[#2C6E35] shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Package size={16} /> All Admin Shipments
            </button>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search AWB, Sender, Country..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50 focus:bg-white"
              />
            </div>
            
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-xl text-xs font-semibold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="all">All Statuses</option>
              <option value="booked">Booked</option>
              <option value="pickup_assigned">Pickup Assigned</option>
              <option value="picked_up">Picked Up</option>
              <option value="in_transit">In Transit</option>
              <option value="delivered">Delivered</option>
            </select>
          </div>
        </div>

        {/* Tab 1: Pickup Run Sheet */}
        {activeTab === 'pickups' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Truck size={18} className="text-[#2C6E35]" /> Pickup Executive Run Sheet
              </h2>
              <span className="text-xs text-gray-500 font-medium">Orders requiring door-step collection</span>
            </div>

            {pendingPickups.length === 0 ? (
              <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
                <CheckCircle2 size={40} className="mx-auto text-emerald-500 mb-3" />
                <h3 className="text-base font-bold text-gray-900">All pickups completed!</h3>
                <p className="text-xs text-gray-500 mt-1">There are no pending pickup requests assigned currently.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pendingPickups.map((s) => (
                  <motion.div 
                    key={s.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-3">
                        <div>
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                            {s.awb_number}
                          </span>
                        </div>
                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          s.status === 'booked' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {s.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="space-y-2 text-xs">
                        <div className="flex items-start gap-2">
                          <User size={14} className="text-gray-400 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-bold text-gray-900">{s.sender_name}</span>
                            {s.sender_phone && (
                              <p className="text-gray-500 font-mono text-[11px]">{s.sender_phone}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <MapPin size={14} className="text-gray-400 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-semibold text-gray-700">{s.origin_city}</span>
                            <span className="text-gray-400 mx-1">→</span>
                            <span className="font-semibold text-emerald-800">{s.destination_country}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-gray-500 pt-2 border-t border-dashed border-gray-200 text-[11px]">
                          <span>Est Weight: <strong className="text-gray-800">{s.weight_kg} kg</strong></span>
                          <span>Assigned: <strong className="text-gray-800">{s.assigned_rider_name || 'Self'}</strong></span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center gap-2">
                      {s.status !== 'picked_up' && (
                        <button
                          onClick={() => handleUpdateStatus(s.awb_number, 'picked_up')}
                          disabled={updatingAwb === s.awb_number}
                          className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                        >
                          {updatingAwb === s.awb_number ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <CheckCircle2 size={14} />
                          )}
                          Mark Picked Up
                        </button>
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: All Admin Shipments */}
        {activeTab === 'all_shipments' && (
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Package size={16} className="text-[#2C6E35]" /> Full Master Shipment Table
              </h2>
              <span className="text-xs text-gray-500">Showing {filteredShipments.length} shipments</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-600">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700 font-bold uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">AWB Number</th>
                    <th className="px-4 py-3">Sender Details</th>
                    <th className="px-4 py-3">Route</th>
                    <th className="px-4 py-3">Weight</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredShipments.map((s) => (
                    <tr key={s.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-emerald-800">{s.awb_number}</td>
                      <td className="px-4 py-3 font-semibold text-gray-900">{s.sender_name}</td>
                      <td className="px-4 py-3">{s.origin_city} → {s.destination_country}</td>
                      <td className="px-4 py-3 font-medium">{s.weight_kg} kg</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                          s.status === 'delivered' ? 'bg-green-100 text-green-800' :
                          s.status === 'picked_up' ? 'bg-emerald-100 text-emerald-800' :
                          s.status === 'in_transit' ? 'bg-blue-100 text-blue-800' :
                          'bg-amber-100 text-amber-800'
                        }`}>
                          {s.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <select
                          value={s.status}
                          onChange={e => handleUpdateStatus(s.awb_number, e.target.value)}
                          className="px-2 py-1 border border-gray-300 rounded-lg text-[11px] font-medium bg-white focus:ring-1 focus:ring-emerald-500"
                        >
                          <option value="booked">Booked</option>
                          <option value="pickup_assigned">Pickup Assigned</option>
                          <option value="picked_up">Picked Up</option>
                          <option value="received_hub">Received Hub</option>
                          <option value="in_transit">In Transit</option>
                          <option value="delivered">Delivered</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
