'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { adminApi, type CustomerInfo } from '@uniex/api-client';
import {
  Users, RefreshCw, AlertCircle, Search, Filter, CheckCircle, Clock, AlertTriangle, Eye
} from 'lucide-react';
import Link from 'next/link';

type KYCStatus = 'pending' | 'approved' | 'rejected' | 'not_submitted';

export default function CustomersPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [customers, setCustomers] = useState<CustomerInfo[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kycFilter, setKycFilter] = useState<KYCStatus | 'all'>('all');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') {
      router.replace('/login');
      return;
    }
    if (!tenant) return;

    loadCustomers();
  }, [loading, isLoggedIn, user, tenant, router, kycFilter]);

  const loadCustomers = async () => {
    setDataLoading(true);
    try {
      const data = await adminApi.getUsers(
        0, 
        50, 
        kycFilter !== 'all' ? kycFilter : undefined
      );
      setCustomers(data);
    } catch (err) {
      console.error('Failed to load customers:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const filteredCustomers = customers.filter((customer) =>
    customer.name?.toLowerCase().includes(search.toLowerCase()) ||
    customer.email?.toLowerCase().includes(search.toLowerCase()) ||
    customer.phone?.toLowerCase().includes(search.toLowerCase())
  );

  const kycIcon = (status: string) => {
    switch (status) {
      case 'approved':
        return <CheckCircle className="w-4 h-4 text-emerald-500" />;
      case 'pending':
        return <Clock className="w-4 h-4 text-amber-500" />;
      case 'rejected':
        return <AlertTriangle className="w-4 h-4 text-rose-500" />;
      default:
        return <AlertCircle className="w-4 h-4 text-gray-500" />;
    }
  };

  const kycBg = (status: string) => {
    switch (status) {
      case 'approved':
        return 'bg-emerald-500/10 text-emerald-700';
      case 'pending':
        return 'bg-amber-500/10 text-amber-700';
      case 'rejected':
        return 'bg-rose-500/10 text-rose-700';
      default:
        return 'bg-gray-500/10 text-gray-700';
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-accent" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Users className="w-7 h-7 text-accent" />
            Customers
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage customer accounts and KYC status</p>
        </div>
        <button
          onClick={loadCustomers}
          disabled={dataLoading}
          className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
        >
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {/* Search & Filters */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or phone..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors text-sm"
            />
          </div>
        </div>

        {/* KYC Status Filter Tabs */}
        <div className="flex gap-2 flex-wrap">
          {(['all', 'approved', 'pending', 'rejected', 'not_submitted'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setKycFilter(status)}
              className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${
                kycFilter === status
                  ? 'bg-accent text-white'
                  : 'bg-muted/30 text-muted-foreground hover:text-foreground border border-border'
              }`}
            >
              {status === 'all' ? 'All' : status.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Customers Table */}
      {dataLoading ? (
        <div className="space-y-3">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-12 bg-muted/20 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filteredCustomers.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <Users className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No customers found</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-3 text-left font-bold text-foreground">Name</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Email</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Phone</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">KYC Status</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Joined</th>
                <th className="px-6 py-3 text-right font-bold text-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.map((customer) => (
                <tr key={customer.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                  <td className="px-6 py-3 text-foreground font-bold">{customer.name}</td>
                  <td className="px-6 py-3 text-muted-foreground text-xs font-mono">{customer.email}</td>
                  <td className="px-6 py-3 text-foreground text-xs">{customer.phone}</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${kycBg(customer.kyc_status || 'not_submitted')}`}>
                      {kycIcon(customer.kyc_status || 'not_submitted')}
                      {customer.kyc_status?.replace(/_/g, ' ') || 'Not Submitted'}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">
                    {customer.created_at ? new Date(customer.created_at).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <button className="p-2 text-muted-foreground hover:text-accent hover:bg-muted/30 rounded-lg transition-colors inline-flex">
                      <Eye className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Total Customers</p>
          <p className="text-2xl font-black text-foreground mt-2">{customers.length}</p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">KYC Approved</p>
          <p className="text-2xl font-black text-emerald-500 mt-2">
            {customers.filter((c) => c.kyc_status === 'approved').length}
          </p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">KYC Pending</p>
          <p className="text-2xl font-black text-amber-500 mt-2">
            {customers.filter((c) => c.kyc_status === 'pending').length}
          </p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Not Submitted</p>
          <p className="text-2xl font-black text-gray-500 mt-2">
            {customers.filter((c) => !c.kyc_status || c.kyc_status === 'not_submitted').length}
          </p>
        </div>
      </div>

      {/* Info */}
      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">
          KYC approval is required for customers to use premium features. Follow up on pending KYC requests.
        </p>
      </div>
    </div>
  );
}
