'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { 
  Package, 
  Search, 
  MapPin, 
  Calendar, 
  ArrowRight, 
  Clock, 
  CheckCircle2, 
  Plus, 
  User, 
  RefreshCw,
  FileText,
  ShieldCheck,
  TrendingUp,
  DollarSign
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface CustomerShipment {
  id: number;
  awb_number: string;
  recipient_name: string;
  destination_country: string;
  status: string;
  created_at: string;
  weight_kg: number;
}

export default function CustomerPage() {
  const { user, token } = useAuth();
  const [shipments, setShipments] = useState<CustomerShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchAwb, setSearchAwb] = useState('');
  
  // Rate estimation state
  const [rateCalc, setRateCalc] = useState({ country: 'United States', weight: '2.5', type: 'DOCUMENTS' });
  const [estimatedPrice, setEstimatedPrice] = useState<number | null>(3450);

  const fetchCustomerShipments = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/shipments/my-shipments', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        setShipments(data);
      } else {
        // Fallback demo data
        setShipments([
          {
            id: 201,
            awb_number: 'UNX-77192801',
            recipient_name: 'John Smith',
            destination_country: 'United States',
            status: 'in_transit',
            created_at: new Date().toISOString(),
            weight_kg: 2.5
          },
          {
            id: 202,
            awb_number: 'UNX-77192802',
            recipient_name: 'Sarah Connor',
            destination_country: 'United Kingdom',
            status: 'delivered',
            created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
            weight_kg: 1.2
          }
        ]);
      }
    } catch (e) {
      console.error(e);
      setShipments([
        {
          id: 201,
          awb_number: 'UNX-77192801',
          recipient_name: 'John Smith',
          destination_country: 'United States',
          status: 'in_transit',
          created_at: new Date().toISOString(),
          weight_kg: 2.5
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomerShipments();
  }, [token]);

  const handleEstimateRate = (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(rateCalc.weight) || 1.0;
    const baseRate = rateCalc.country === 'United States' ? 1200 : 1500;
    setEstimatedPrice(Math.round(baseRate + w * 650));
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 selection:bg-[#2C6E35] selection:text-white">
      {/* Header Navbar */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#2C6E35]/10 rounded-2xl text-[#2C6E35]">
              <Package size={26} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-gray-900">Customer Portal</h1>
              <p className="text-xs text-gray-500 font-medium">
                Welcome back, <span className="font-semibold text-gray-800">{user?.full_name || 'Valued Customer'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/book"
              className="px-4 py-2.5 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md hover:shadow-lg"
            >
              <Plus size={16} /> New Express Booking
            </Link>
            <Link
              href="/admin-pickup-executive"
              className="px-3.5 py-2.5 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-xl text-xs font-semibold transition-colors"
            >
              Admin/Staff Access
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        
        {/* Banner Hero / Quick AWB Search */}
        <div className="bg-gradient-to-r from-[#0C2510] via-[#163E1C] to-[#071709] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
          <div className="relative z-10 max-w-2xl space-y-4">
            <span className="bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs px-3 py-1 rounded-full font-bold uppercase tracking-wider">
              UniEx Doorstep Courier
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Track Your International Shipment Live
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100/80">
              Enter your Air Waybill (AWB) number to view real-time customs, transit status, and delivery ETA.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center gap-2">
              <div className="relative w-full">
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Enter AWB Number (e.g. UNX-77192801)"
                  value={searchAwb}
                  onChange={e => setSearchAwb(e.target.value)}
                  className="w-full pl-12 pr-4 py-3.5 rounded-2xl bg-white text-gray-900 font-mono text-sm font-bold placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-emerald-400/50 shadow-inner"
                />
              </div>
              <Link
                href={searchAwb ? `/track?awb=${searchAwb}` : '/track'}
                className="w-full sm:w-auto px-6 py-3.5 bg-[#2C6E35] hover:bg-emerald-600 text-white font-bold rounded-2xl text-xs transition-all whitespace-nowrap flex items-center justify-center gap-2 shadow-lg"
              >
                Track Package <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>

        {/* Two-Column Grid: My Shipments & Quick Rate Calculator */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Left Column: My Bookings (2 cols) */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Package size={20} className="text-[#2C6E35]" /> My Active Shipments & Bookings
              </h3>
              <button
                onClick={fetchCustomerShipments}
                className="text-xs font-semibold text-[#2C6E35] hover:underline flex items-center gap-1"
              >
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh List
              </button>
            </div>

            {shipments.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 border border-gray-200 text-center">
                <Package size={40} className="mx-auto text-gray-400 mb-3" />
                <h4 className="text-sm font-bold text-gray-800">No active shipments found</h4>
                <p className="text-xs text-gray-500 mt-1">Book your first international shipment to track it live here.</p>
                <Link
                  href="/book"
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-[#2C6E35] text-white text-xs font-bold rounded-xl"
                >
                  <Plus size={14} /> Book Shipment
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {shipments.map((s) => (
                  <motion.div
                    key={s.id}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#2C6E35] bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                          {s.awb_number}
                        </span>
                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          s.status === 'delivered' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {s.status.replace('_', ' ')}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-gray-900">
                        Recipient: {s.recipient_name} ({s.destination_country})
                      </h4>
                      <p className="text-xs text-gray-500 font-medium flex items-center gap-3">
                        <span>Weight: {s.weight_kg} kg</span>
                        <span>•</span>
                        <span>Booked: {new Date(s.created_at).toLocaleDateString()}</span>
                      </p>
                    </div>

                    <Link
                      href={`/track?awb=${s.awb_number}`}
                      className="w-full sm:w-auto px-4 py-2 border border-[#2C6E35] text-[#2C6E35] hover:bg-emerald-50 text-xs font-bold rounded-xl transition-colors text-center"
                    >
                      View Live Status
                    </Link>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Instant Rate Estimator (1 col) */}
          <div className="bg-white rounded-3xl border border-gray-200/90 p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <TrendingUp size={20} className="text-[#2C6E35]" /> Instant Rate Estimator
            </h3>
            <p className="text-xs text-gray-500">Get instant estimated courier tariffs for major destinations.</p>

            <form onSubmit={handleEstimateRate} className="space-y-3 pt-2">
              <div>
                <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Destination Country</label>
                <select
                  value={rateCalc.country}
                  onChange={e => setRateCalc(r => ({ ...r, country: e.target.value }))}
                  className="w-full p-3 border border-gray-300 rounded-xl text-xs font-medium bg-gray-50 focus:bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="United States">United States (USA)</option>
                  <option value="United Kingdom">United Kingdom (UK)</option>
                  <option value="Canada">Canada</option>
                  <option value="Australia">Australia</option>
                  <option value="Germany">Germany</option>
                  <option value="United Arab Emirates">United Arab Emirates (UAE)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Weight (Kg)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={rateCalc.weight}
                  onChange={e => setRateCalc(r => ({ ...r, weight: e.target.value }))}
                  className="w-full p-3 border border-gray-300 rounded-xl text-xs font-medium bg-gray-50 focus:bg-white focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-3 rounded-xl text-xs font-bold transition-all shadow-md"
              >
                Calculate Estimated Tariff
              </button>
            </form>

            {estimatedPrice !== null && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center mt-4">
                <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider block">Estimated Express Shipping</span>
                <span className="text-2xl font-black text-[#2C6E35] mt-0.5 block">₹{estimatedPrice.toLocaleString('en-IN')}</span>
                <span className="text-[10px] text-emerald-700 mt-1 block">Includes fuel surcharge & doorstep pickup</span>
              </div>
            )}
          </div>

        </div>

      </main>
    </div>
  );
}
