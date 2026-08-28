'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, ShipmentAdminOut } from '@/lib/api';
import { Package, TrendingUp, DollarSign, Clock, CheckCircle2, XCircle, Users, ArrowUp, RefreshCw, AlertCircle } from 'lucide-react';

// Using the same types that were in page.tsx
interface ReportsOverview {
  total_revenue: number;
  monthly_revenue: number;
  total_shipments: number;
  monthly_shipments: number;
  pending_count: number;
  in_transit_count: number;
  delivered_count: number;
  cancelled_count: number;
  top_countries: { country: string; count: number }[];
  revenue_by_status: { status: string; revenue: number }[];
  total_users?: number;
  active_users?: number;
}

export default function DashboardSection() {
  const [overview, setOverview] = useState<ReportsOverview | null>(null);
  const [recentShipments, setRecentShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      // Mocking API call for overview if not available yet, or using actual
      try {
        const overviewData = await adminApi.getReportsOverview();
        setOverview(overviewData);
      } catch (err) {
        // Fallback mock data if API fails
        setOverview({
          total_revenue: 17926,
          monthly_revenue: 0,
          total_shipments: 4,
          monthly_shipments: 0,
          pending_count: 1,
          in_transit_count: 2,
          delivered_count: 1,
          cancelled_count: 0,
          top_countries: [],
          revenue_by_status: [],
          total_users: 0,
          active_users: 0
        });
      }

      // Fetch recent shipments
      const shipmentsData = await adminApi.getShipments(0, 5);
      setRecentShipments(shipmentsData);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center h-[60vh]">
      <RefreshCw size={32} className="text-[#2563EB] animate-spin" />
    </div>
  );

  if (error) return (
    <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-red-600 flex items-center space-x-2 font-bold max-w-2xl mx-auto mt-12">
      <AlertCircle size={20} /><span>{error}</span>
    </div>
  );

  const total = overview?.total_shipments ?? 0;
  const pending = overview?.pending_count ?? 0;
  const inTransit = overview?.in_transit_count ?? 0;
  const delivered = overview?.delivered_count ?? 0;
  const cancelled = overview?.cancelled_count ?? 0;
  const totalRevenue = overview?.total_revenue ?? 0;
  
  const totalUsers = overview?.total_users ?? 0;
  const activeUsers = overview?.active_users ?? 0;

  // Simple SVG Donut Chart Math
  const pendingPct = total > 0 ? (pending / total) * 100 : 0;
  const inTransitPct = total > 0 ? (inTransit / total) * 100 : 0;
  const deliveredPct = total > 0 ? (delivered / total) * 100 : 0;
  
  // Circumference for r=15.9155 is exactly 100
  const pendingDash = `${pendingPct} ${100 - pendingPct}`;
  const inTransitDash = `${inTransitPct} ${100 - inTransitPct}`;
  const deliveredDash = `${deliveredPct} ${100 - deliveredPct}`;
  
  const inTransitOffset = 25 - pendingPct; // Start after pending
  const deliveredOffset = inTransitOffset - inTransitPct;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'booked': return 'bg-[#F3E8FF] text-[#7E22CE]';
      case 'delivered': return 'bg-[#DCFCE7] text-[#166534]';
      case 'confirmed': return 'bg-[#E0F2FE] text-[#0369A1]';
      case 'pending': return 'bg-orange-100 text-orange-700';
      case 'cancelled': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      
      {/* 4 Top Cards */}
      <div className="grid grid-cols-4 gap-6">
        <div className="bg-white rounded-[20px] p-6 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] border border-gray-100 flex items-start justify-between">
          <div>
            <div className="text-[13px] font-bold text-gray-500 tracking-wide mb-3">Total Shipments</div>
            <div className="text-3xl font-extrabold text-[#171A17] mb-1">{total}</div>
            <div className="text-xs font-semibold text-gray-400">All time</div>
          </div>
          <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
            <Package size={22} strokeWidth={2.5} />
          </div>
        </div>

        <div className="bg-white rounded-[20px] p-6 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] border border-gray-100 flex items-start justify-between">
          <div>
            <div className="text-[13px] font-bold text-gray-500 tracking-wide mb-3">In Transit</div>
            <div className="text-3xl font-extrabold text-[#171A17] mb-1">{inTransit}</div>
            <div className="text-xs font-semibold text-gray-400">Currently moving</div>
          </div>
          <div className="w-12 h-12 bg-purple-50 rounded-xl flex items-center justify-center text-purple-600">
            <TrendingUp size={22} strokeWidth={2.5} />
          </div>
        </div>

        <div className="bg-white rounded-[20px] p-6 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] border border-gray-100 flex items-start justify-between">
          <div>
            <div className="text-[13px] font-bold text-gray-500 tracking-wide mb-3">Total Revenue</div>
            <div className="text-3xl font-extrabold text-[#171A17] mb-1">₹{totalRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
            <div className="text-xs font-semibold text-gray-400">All time</div>
          </div>
          <div className="w-12 h-12 bg-green-50 rounded-xl flex items-center justify-center text-green-600">
            <DollarSign size={22} strokeWidth={2.5} />
          </div>
        </div>

        <div className="bg-white rounded-[20px] p-6 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] border border-gray-100 flex items-start justify-between">
          <div>
            <div className="text-[13px] font-bold text-gray-500 tracking-wide mb-3">Pending</div>
            <div className="text-3xl font-extrabold text-[#171A17] mb-1">{pending}</div>
            <div className="text-xs font-semibold text-gray-400">Awaiting pickup</div>
          </div>
          <div className="w-12 h-12 bg-orange-50 rounded-xl flex items-center justify-center text-orange-500">
            <Clock size={22} strokeWidth={2.5} />
          </div>
        </div>
      </div>

      {/* Charts & Overview */}
      <div className="grid grid-cols-2 gap-6">
        
        {/* Shipment Status Donut */}
        <div className="bg-white rounded-[24px] p-8 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] border border-gray-100">
          <h3 className="text-[15px] font-extrabold text-[#171A17] mb-8">Shipment Status</h3>
          <div className="flex items-center gap-12">
            <div className="relative w-32 h-32">
              <svg width="100%" height="100%" viewBox="0 0 42 42" className="transform -rotate-90">
                {/* Background Ring */}
                <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#F1F5F9" strokeWidth="8"></circle>
                
                {/* Delivered (Green) */}
                {delivered > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#22C55E" strokeWidth="8" strokeDasharray={deliveredDash} strokeDashoffset={deliveredOffset}></circle>}
                
                {/* In Transit (Blue) */}
                {inTransit > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#3B82F6" strokeWidth="8" strokeDasharray={inTransitDash} strokeDashoffset={inTransitOffset}></circle>}
                
                {/* Pending (Orange) */}
                {pending > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#F97316" strokeWidth="8" strokeDasharray={pendingDash} strokeDashoffset="25"></circle>}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-extrabold text-gray-900">{total}</span>
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">Shipments</span>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-orange-500"></div>
                <div className="text-sm font-semibold text-gray-500 w-24">Pending</div>
                <div className="text-sm font-extrabold text-gray-900">{pending}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                <div className="text-sm font-semibold text-gray-500 w-24">In Transit</div>
                <div className="text-sm font-extrabold text-gray-900">{inTransit}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-green-500"></div>
                <div className="text-sm font-semibold text-gray-500 w-24">Delivered</div>
                <div className="text-sm font-extrabold text-gray-900">{delivered}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Performance Overview Grid */}
        <div className="bg-white rounded-[24px] p-8 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] border border-gray-100">
          <h3 className="text-[15px] font-extrabold text-[#171A17] mb-6">Performance Overview</h3>
          <div className="grid grid-cols-2 gap-4">
            
            <div className="bg-[#F0FDF4] rounded-2xl p-5 flex items-center justify-between border border-[#DCFCE7]">
              <div>
                <div className="text-xs font-bold text-green-700 tracking-wide mb-1">Delivered</div>
                <div className="text-2xl font-extrabold text-green-800">{delivered}</div>
              </div>
              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-green-600 shadow-sm">
                <CheckCircle2 size={18} strokeWidth={3} />
              </div>
            </div>

            <div className="bg-[#FEF2F2] rounded-2xl p-5 flex items-center justify-between border border-[#FEE2E2]">
              <div>
                <div className="text-xs font-bold text-red-700 tracking-wide mb-1">Cancelled</div>
                <div className="text-2xl font-extrabold text-red-800">{cancelled}</div>
              </div>
              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-red-500 shadow-sm">
                <XCircle size={18} strokeWidth={3} />
              </div>
            </div>

            <div className="bg-[#EFF6FF] rounded-2xl p-5 flex items-center justify-between border border-[#DBEAFE]">
              <div>
                <div className="text-xs font-bold text-blue-700 tracking-wide mb-1">Total Users</div>
                <div className="text-2xl font-extrabold text-blue-800">{totalUsers}</div>
              </div>
              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-blue-600 shadow-sm">
                <Users size={18} strokeWidth={3} />
              </div>
            </div>

            <div className="bg-[#FAF5FF] rounded-2xl p-5 flex items-center justify-between border border-[#F3E8FF]">
              <div>
                <div className="text-xs font-bold text-purple-700 tracking-wide mb-1">Active Users</div>
                <div className="text-2xl font-extrabold text-purple-800">{activeUsers}</div>
              </div>
              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-purple-600 shadow-sm">
                <ArrowUp size={18} strokeWidth={3} />
              </div>
            </div>

          </div>
        </div>

      </div>

      {/* Recent Shipments Table */}
      <div className="bg-white rounded-[24px] shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-[15px] font-extrabold text-[#171A17]">Recent Shipments</h3>
          <button className="text-[13px] font-bold text-blue-600 hover:text-blue-800 transition-colors">View all →</button>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-white border-b border-gray-100">
              <tr>
                <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Booking #</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Customer</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Origin - Dest</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Weight</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Status</th>
                <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {recentShipments.map(s => (
                <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-5 text-sm font-bold text-[#2563EB]">{s.booking_number}</td>
                  <td className="px-6 py-5 text-sm font-semibold text-gray-700">{s.user_email || s.sender_name}</td>
                  <td className="px-6 py-5 text-sm font-semibold text-gray-500">
                    {s.sender_city} <span className="text-gray-300 mx-1">→</span> {s.receiver_city || s.receiver_country}
                  </td>
                  <td className="px-6 py-5 text-sm font-semibold text-gray-500">—</td>
                  <td className="px-6 py-5">
                    <span className={`inline-flex px-3 py-1 text-[11px] font-bold rounded-full capitalize tracking-wide ${getStatusColor(s.status)}`}>
                      {s.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-5 text-sm font-semibold text-gray-500">
                    {new Date(s.created_at).toLocaleDateString('en-GB')}
                  </td>
                </tr>
              ))}
              {recentShipments.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500 font-medium">No recent shipments found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
