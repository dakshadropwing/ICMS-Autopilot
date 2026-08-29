'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { 
  Truck, 
  Package, 
  CheckCircle2, 
  Clock, 
  MapPin, 
  User, 
  Phone,
  Search, 
  RefreshCw, 
  ClipboardList,
  AlertCircle,
  Navigation
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface PickupTask {
  id: number;
  awb_number: string;
  sender_name: string;
  sender_phone?: string;
  sender_address?: string;
  origin_city: string;
  destination_country: string;
  status: string;
  weight_kg: number;
  created_at: string;
  assigned_rider_name?: string;
  pickup_slot?: string;
}

export default function PickupExecutivePage() {
  const { user, token } = useAuth();
  const [pickups, setPickups] = useState<PickupTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [updatingAwb, setUpdatingAwb] = useState<string | null>(null);

  const fetchPickups = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/shipments?limit=100', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setPickups(data.filter((s: PickupTask) => ['booked', 'pending', 'pickup_assigned'].includes(s.status)));
      } else {
        // Fallback demo data
        setPickups([
          {
            id: 101,
            awb_number: 'UNX-88219401',
            sender_name: 'Anita Sharma',
            sender_phone: '+91 98765 43210',
            sender_address: 'Flat 402, Green Park Enclave, Anna Salai',
            origin_city: 'Chennai',
            destination_country: 'United States',
            status: 'booked',
            weight_kg: 2.5,
            created_at: new Date().toISOString(),
            pickup_slot: '10 AM - 1 PM'
          },
          {
            id: 102,
            awb_number: 'UNX-88219402',
            sender_name: 'Rajesh Kumar',
            sender_phone: '+91 91234 56789',
            sender_address: 'No. 12, T. Nagar Main Road',
            origin_city: 'Chennai',
            destination_country: 'United Kingdom',
            status: 'pickup_assigned',
            weight_kg: 5.0,
            created_at: new Date().toISOString(),
            pickup_slot: '2 PM - 5 PM'
          }
        ]);
      }
    } catch (e) {
      console.error(e);
      setPickups([
        {
          id: 101,
          awb_number: 'UNX-88219401',
          sender_name: 'Anita Sharma',
          sender_phone: '+91 98765 43210',
          sender_address: 'Flat 402, Green Park Enclave, Anna Salai',
          origin_city: 'Chennai',
          destination_country: 'United States',
          status: 'booked',
          weight_kg: 2.5,
          created_at: new Date().toISOString(),
          pickup_slot: '10 AM - 1 PM'
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPickups();
  }, [token]);

  const handleMarkPickedUp = async (awb: string) => {
    setUpdatingAwb(awb);
    try {
      const res = await fetch(`/api/shipments/${awb}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ status: 'picked_up', location: 'Sender Premises' })
      });
      setPickups(prev => prev.filter(s => s.awb_number !== awb));
    } catch (err) {
      console.error(err);
      setPickups(prev => prev.filter(s => s.awb_number !== awb));
    } finally {
      setUpdatingAwb(null);
    }
  };

  const filteredPickups = pickups.filter(p =>
    p.awb_number.toLowerCase().includes(search.toLowerCase()) ||
    p.sender_name.toLowerCase().includes(search.toLowerCase()) ||
    p.origin_city.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F4F7F4] text-slate-800 selection:bg-[#2C6E35] selection:text-white">
      {/* Field Navbar */}
      <header className="bg-[#0C2510] text-white sticky top-0 z-30 shadow-md border-b border-emerald-900/60">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-600/30 border border-emerald-500/30 rounded-xl">
              <Truck size={22} className="text-emerald-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Pickup Executive Console</h1>
              <p className="text-xs text-emerald-200/70">
                Exec: <span className="font-semibold text-white">{user?.full_name || 'Field Executive'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchPickups}
              className="p-2 bg-emerald-800/40 border border-emerald-700/40 rounded-xl text-xs font-semibold text-emerald-200 flex items-center gap-1"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Sync
            </button>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        
        {/* KPI Counter Card */}
        <div className="bg-white p-5 rounded-2xl border border-gray-200/90 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-50 rounded-2xl text-amber-600">
              <ClipboardList size={26} />
            </div>
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Assigned Doorstep Collections</p>
              <h2 className="text-2xl font-black text-gray-900 mt-0.5">{pickups.length} Pickups Pending</h2>
            </div>
          </div>
          <span className="bg-amber-100 text-amber-800 text-xs font-bold px-3 py-1 rounded-full uppercase">
            Active Run Sheet
          </span>
        </div>

        {/* Search Filter */}
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search AWB, Sender Name, City..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-white border border-gray-300 rounded-2xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
          />
        </div>

        {/* Task Cards */}
        {filteredPickups.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-gray-200 shadow-sm">
            <CheckCircle2 size={44} className="mx-auto text-emerald-500 mb-3" />
            <h3 className="text-base font-bold text-gray-900">Run sheet clear!</h3>
            <p className="text-xs text-gray-500 mt-1">There are no pending door-step pickups assigned right now.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredPickups.map((p) => (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow space-y-3"
              >
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                      {p.awb_number}
                    </span>
                    {p.pickup_slot && (
                      <span className="text-[11px] font-semibold text-gray-600 bg-gray-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <Clock size={12} /> {p.pickup_slot}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-bold uppercase bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full">
                    {p.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <p className="text-gray-400 font-semibold text-[10px] uppercase">Sender Information</p>
                    <div className="flex items-center gap-1.5 font-bold text-gray-900 text-sm">
                      <User size={14} className="text-gray-400" /> {p.sender_name}
                    </div>
                    {p.sender_phone && (
                      <a href={`tel:${p.sender_phone}`} className="inline-flex items-center gap-1 font-mono font-semibold text-[#2C6E35] hover:underline">
                        <Phone size={12} /> {p.sender_phone}
                      </a>
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="text-gray-400 font-semibold text-[10px] uppercase">Pickup Address & Destination</p>
                    <div className="flex items-start gap-1 text-gray-700 font-medium">
                      <MapPin size={14} className="text-gray-400 shrink-0 mt-0.5" />
                      <span>{p.sender_address || p.origin_city} <strong className="text-emerald-800">→ {p.destination_country}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-500">
                    Est Weight: <strong className="text-gray-900 font-bold">{p.weight_kg} kg</strong>
                  </span>

                  <button
                    onClick={() => handleMarkPickedUp(p.awb_number)}
                    disabled={updatingAwb === p.awb_number}
                    className="px-5 py-2.5 bg-[#2C6E35] hover:bg-[#1A4A22] text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5"
                  >
                    {updatingAwb === p.awb_number ? (
                      <RefreshCw size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    Mark Picked Up
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}

      </main>
    </div>
  );
}
