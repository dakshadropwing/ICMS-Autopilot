'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  shipmentsApi, ShipmentOut,
  addressesApi, AddressOut, AddressCreate,
  kycApi, KYCDoc,
  supportApi, SupportTicket,
} from '@/lib/api';
import {
  Package, Plus, Clock, CheckCircle2, Truck, ArrowRight,
  AlertCircle, Search, MapPin, FileText, ShieldCheck, ChevronRight,
  Home, Building2, Trash2, Check, Upload, MessageSquare, Send,
  HelpCircle, ExternalLink, RefreshCw, X, AlertTriangle
} from 'lucide-react';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fastStagger, staggerItem, fadeUp } from '@/lib/motion';

// ─── Status Badges ─────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  pending:          { label: 'Pending',          cls: 'bg-amber-100 text-amber-800' },
  booked:           { label: 'Booked',           cls: 'bg-amber-100 text-amber-800' },
  confirmed:        { label: 'Confirmed',        cls: 'bg-blue-100 text-blue-800' },
  assigned:         { label: 'Assigned',         cls: 'bg-blue-100 text-blue-800' },
  picked_up:        { label: 'Picked Up',        cls: 'bg-violet-100 text-violet-800' },
  dispatched:       { label: 'Dispatched',       cls: 'bg-orange-100 text-orange-800' },
  in_transit:       { label: 'In Transit',       cls: 'bg-orange-100 text-orange-800' },
  out_for_delivery: { label: 'Out for Delivery', cls: 'bg-sky-100 text-sky-800' },
  delivered:        { label: 'Delivered',        cls: 'bg-[#EAF5EB] text-[#2C6E35]' },
  cancelled:        { label: 'Cancelled',        cls: 'bg-red-100 text-red-800' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? {
    label: status.replace(/_/g, ' '),
    cls: 'bg-gray-100 text-gray-800',
  };
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

function KYCStatusBadge({ status }: { status: string }) {
  if (status === 'approved') {
    return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-[#EAF5EB] text-[#2C6E35] border border-[#2C6E35]/20"><CheckCircle2 size={12} /> Approved</span>;
  }
  if (status === 'rejected') {
    return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200"><AlertTriangle size={12} /> Rejected</span>;
  }
  return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200"><Clock size={12} /> Under Review</span>;
}

function TicketStatusBadge({ status }: { status: string }) {
  if (status === 'resolved' || status === 'closed') {
    return <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-[#EAF5EB] text-[#2C6E35]">Resolved</span>;
  }
  if (status === 'in_progress') {
    return <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-50 text-blue-700">In Progress</span>;
  }
  return <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-50 text-amber-700">Open</span>;
}

// ─── Modal Shell ───────────────────────────────────────────────────────────────

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="relative bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-lg p-6 sm:p-8 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
          <h3 className="text-xl font-bold text-[#171A17]">{title}</h3>
          <button onClick={onClose} className="p-2 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <X size={18} />
          </button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

// ─── Greeting ──────────────────────────────────────────────────────────────────

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

// ─── Main Customer Dashboard ───────────────────────────────────────────────────

export default function DashboardPage() {
  const { isLoggedIn, loading, user } = useAuth();
  const router = useRouter();

  // Active Tab: 'shipments' | 'addresses' | 'kyc' | 'support'
  const [activeTab, setActiveTab] = useState<'shipments' | 'addresses' | 'kyc' | 'support'>('shipments');

  // Shipments state
  const [shipments, setShipments]   = useState<ShipmentOut[]>([]);
  const [fetching, setFetching]     = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [search, setSearch]         = useState('');

  // Addresses state
  const [addresses, setAddresses] = useState<AddressOut[]>([]);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [addrForm, setAddrForm] = useState<AddressCreate>({
    label: 'Home',
    full_name: '',
    phone: '',
    address_line1: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India',
    is_default: false,
  });
  const [savingAddr, setSavingAddr] = useState(false);

  // KYC state
  const [kycDocs, setKycDocs] = useState<KYCDoc[]>([]);
  const [loadingKyc, setLoadingKyc] = useState(false);
  const [showKycModal, setShowKycModal] = useState(false);
  const [kycForm, setKycForm] = useState({
    doc_type: 'passport',
    file_url: '',
    file_name: '',
  });
  const [uploadingKyc, setUploadingKyc] = useState(false);

  // Support Tickets state
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [ticketForm, setTicketForm] = useState({
    subject: '',
    category: 'general',
    priority: 'normal',
    shipment_id: '',
    message: '',
  });
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [replyMessage, setReplyMessage] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  // Load Shipments
  const loadShipments = () => {
    if (!isLoggedIn) return;
    setFetching(true);
    setFetchError('');
    shipmentsApi.list()
      .then(setShipments)
      .catch((e: Error) => setFetchError(e.message))
      .finally(() => setFetching(false));
  };

  useEffect(() => {
    loadShipments();
  }, [isLoggedIn]);

  // Load Addresses
  const loadAddresses = async () => {
    setLoadingAddresses(true);
    try {
      const data = await addressesApi.list();
      setAddresses(data);
    } catch {
      // ignore
    } finally {
      setLoadingAddresses(false);
    }
  };

  // Load KYC
  const loadKyc = async () => {
    setLoadingKyc(true);
    try {
      const data = await kycApi.list();
      setKycDocs(data);
    } catch {
      // ignore
    } finally {
      setLoadingKyc(false);
    }
  };

  // Load Support Tickets
  const loadTickets = async () => {
    setLoadingTickets(true);
    try {
      const data = await supportApi.listTickets();
      setTickets(data);
    } catch {
      // ignore
    } finally {
      setLoadingTickets(false);
    }
  };

  useEffect(() => {
    if (!isLoggedIn) return;
    if (activeTab === 'addresses') loadAddresses();
    if (activeTab === 'kyc') loadKyc();
    if (activeTab === 'support') loadTickets();
  }, [activeTab, isLoggedIn]);

  if (loading || !isLoggedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-4 text-[#2C6E35]">
          <div className="w-12 h-12 border-4 border-[#2C6E35] border-t-transparent rounded-full animate-spin shadow-lg" />
          <span className="text-sm font-bold tracking-widest uppercase">Loading Secure Portal…</span>
        </div>
      </div>
    );
  }

  const total     = shipments.length;
  const inTransit = shipments.filter(s => ['in_transit','dispatched','picked_up','out_for_delivery'].includes(s.status)).length;
  const delivered = shipments.filter(s => s.status === 'delivered').length;
  const pending   = shipments.filter(s => ['booked','pending','assigned','confirmed'].includes(s.status)).length;

  const stats = [
    { label: 'Total Shipments', value: total,     Icon: Package,      iconBg: 'bg-blue-50/50',   iconCl: 'text-blue-600' },
    { label: 'In Transit',      value: inTransit, Icon: Truck,        iconBg: 'bg-orange-50/50', iconCl: 'text-orange-500' },
    { label: 'Delivered',       value: delivered, Icon: CheckCircle2, iconBg: 'bg-[#EAF5EB]',   iconCl: 'text-[#2C6E35]' },
    { label: 'Pending Action',  value: pending,   Icon: Clock,        iconBg: 'bg-amber-50/50',  iconCl: 'text-amber-600' },
  ];

  const firstName = user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0] ?? 'there';

  const filtered = search.trim()
    ? shipments.filter(s =>
        s.booking_number.toLowerCase().includes(search.toLowerCase()) ||
        (s.receiver_country ?? '').toLowerCase().includes(search.toLowerCase()) ||
        (s.courier_name ?? '').toLowerCase().includes(search.toLowerCase())
      )
    : shipments;

  // Address Submit
  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrForm.full_name || !addrForm.address_line1 || !addrForm.city) return;
    setSavingAddr(true);
    try {
      await addressesApi.create(addrForm);
      setShowAddressModal(false);
      setAddrForm({
        label: 'Home',
        full_name: '',
        phone: '',
        address_line1: '',
        city: '',
        state: '',
        pincode: '',
        country: 'India',
        is_default: false,
      });
      loadAddresses();
    } catch (err: any) {
      alert(err.message || 'Failed to save address');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (id: number) => {
    if (!confirm('Are you sure you want to delete this address?')) return;
    try {
      await addressesApi.delete(id);
      loadAddresses();
    } catch (err: any) {
      alert(err.message || 'Failed to delete address');
    }
  };

  // KYC Submit
  const handleUploadKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycForm.file_name) return;
    setUploadingKyc(true);
    try {
      await kycApi.upload({
        doc_type: kycForm.doc_type,
        file_url: kycForm.file_url || `https://documents.uniex.in/kyc/${encodeURIComponent(kycForm.file_name)}`,
        file_name: kycForm.file_name,
      });
      setShowKycModal(false);
      setKycForm({ doc_type: 'passport', file_url: '', file_name: '' });
      loadKyc();
    } catch (err: any) {
      alert(err.message || 'Failed to upload document');
    } finally {
      setUploadingKyc(false);
    }
  };

  // Ticket Submit
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketForm.subject || !ticketForm.message) return;
    setCreatingTicket(true);
    try {
      const created = await supportApi.createTicket({
        subject: ticketForm.subject,
        message: ticketForm.message,
        category: ticketForm.category,
        priority: ticketForm.priority,
        shipment_id: ticketForm.shipment_id ? Number(ticketForm.shipment_id) : undefined,
      });
      setShowTicketModal(false);
      setTicketForm({ subject: '', category: 'general', priority: 'normal', shipment_id: '', message: '' });
      loadTickets();
      setActiveTicket(created);
    } catch (err: any) {
      alert(err.message || 'Failed to create ticket');
    } finally {
      setCreatingTicket(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyMessage.trim()) return;
    setSendingReply(true);
    try {
      await supportApi.reply(activeTicket.id, replyMessage.trim());
      setReplyMessage('');
      const updated = await supportApi.getTicket(activeTicket.id);
      setActiveTicket(updated);
      loadTickets();
    } catch (err: any) {
      alert(err.message || 'Failed to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <WhatsAppButton />
      
      {/* Top Gradient */}
      <div className="absolute top-0 left-0 right-0 h-96 bg-gradient-to-b from-[#EAF5EB]/40 to-transparent z-0 pointer-events-none" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-10 relative z-10">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 gap-6">
          <div>
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-2">
              <ShieldCheck size={16} /> Customer Portal
            </motion.div>
            <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-3xl sm:text-4xl font-bold text-[#171A17] tracking-tight">
              {getGreeting()}, <span className="text-[#2C6E35]">{firstName}</span>.
            </motion.h1>
            <p className="text-sm text-[#565C56] mt-1 font-medium">
              Manage international bookings, saved addresses, KYC verification, and support requests.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/book"
              className="inline-flex items-center justify-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-6 py-3.5 rounded-2xl font-bold text-sm transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5"
            >
              <Plus size={16} strokeWidth={3} />
              Book Shipment
            </Link>
          </div>
        </div>

        {/* ── Navigation Tabs ── */}
        <div className="flex items-center gap-2 border-b border-gray-100 pb-4 mb-8 overflow-x-auto">
          {[
            { id: 'shipments', label: 'My Shipments', icon: Package, badge: total > 0 ? total : undefined },
            { id: 'addresses', label: 'Saved Addresses', icon: MapPin, badge: addresses.length > 0 ? addresses.length : undefined },
            { id: 'kyc', label: 'KYC Verification', icon: ShieldCheck, badge: kycDocs.some(d => d.status === 'approved') ? 'Verified' : undefined },
            { id: 'support', label: 'Support & Tickets', icon: MessageSquare, badge: tickets.filter(t => t.status === 'open').length || undefined },
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2C6E35] text-white shadow-sm'
                    : 'bg-[#F9FBF9] text-[#565C56] hover:bg-gray-100 hover:text-[#171A17]'
                }`}
              >
                <Icon size={16} />
                {tab.label}
                {tab.badge !== undefined && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${isActive ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-700'}`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── TAB 1: SHIPMENTS ── */}
        {activeTab === 'shipments' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            {/* Stat cards */}
            <motion.div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8" variants={fastStagger} initial="hidden" animate="show">
              {fetching
                ? Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="bg-white rounded-3xl border border-gray-100 p-6 animate-pulse shadow-sm h-24" />
                  ))
                : stats.map(({ label, value, Icon, iconBg, iconCl }) => (
                    <motion.div
                      key={label}
                      variants={staggerItem}
                      whileHover={{ y: -3 }}
                      className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm hover:shadow-md transition-all duration-300"
                    >
                      <div className="flex items-center gap-4">
                        <div className={`w-12 h-12 ${iconBg} rounded-2xl flex items-center justify-center shrink-0`}>
                          <Icon size={22} className={iconCl} strokeWidth={2.5} />
                        </div>
                        <div>
                          <div className="text-2xl font-bold text-[#171A17]">{value}</div>
                          <div className="text-[11px] text-[#565C56] font-semibold uppercase tracking-wider">{label}</div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
            </motion.div>

            {/* Table Card */}
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="px-6 sm:px-8 py-5 bg-[#F9FBF9] border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <h2 className="font-bold text-[#171A17] text-lg">Shipment Records</h2>
                  {!fetching && total > 0 && (
                    <span className="text-[11px] text-[#565C56] bg-white border border-gray-200 px-3 py-1 rounded-full font-bold uppercase tracking-wider">
                      {total} Shipments
                    </span>
                  )}
                </div>
                {!fetching && total > 0 && (
                  <div className="relative max-w-sm w-full sm:w-80">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search bookings, country…"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm text-[#171A17] font-medium placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                    />
                  </div>
                )}
              </div>

              {fetchError ? (
                <div className="p-12 text-center">
                  <AlertCircle size={32} className="text-red-500 mx-auto mb-3" />
                  <p className="text-[#171A17] font-bold">Failed to load shipments</p>
                  <p className="text-sm text-gray-500 mt-1 mb-4">{fetchError}</p>
                  <button
                    onClick={loadShipments}
                    className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl font-bold text-xs transition-all shadow-sm"
                  >
                    <RefreshCw size={14} /> Retry
                  </button>
                </div>
              ) : fetching ? (
                <div className="p-12 text-center">
                  <RefreshCw size={24} className="animate-spin text-[#2C6E35] mx-auto mb-2" />
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-wider">Loading Shipments…</p>
                </div>
              ) : total === 0 ? (
                <div className="py-20 text-center px-4 bg-white">
                  <div className="w-16 h-16 bg-[#F9FBF9] border border-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Package size={28} className="text-[#2C6E35]" />
                  </div>
                  <h3 className="text-lg font-bold text-[#171A17]">No shipments found</h3>
                  <p className="text-sm text-gray-500 mt-1 mb-6 max-w-sm mx-auto">
                    Book your first international shipment to get instant courier rates and live tracking.
                  </p>
                  <Link
                    href="/book"
                    className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-6 py-3 rounded-xl font-bold text-sm transition-all"
                  >
                    Start Booking <ArrowRight size={15} />
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 bg-[#FCFDFC]">
                        {['Booking #', 'Route', 'Courier', 'Weight', 'Total', 'Status', 'Date', ''].map(h => (
                          <th key={h} className="px-6 py-4 text-left text-[10px] font-bold text-gray-400 uppercase tracking-widest">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {filtered.map(s => (
                        <tr key={s.id} className="hover:bg-[#F9FBF9]/60 transition-colors">
                          <td className="px-6 py-4 font-mono font-bold text-[#2C6E35]">
                            <Link href={`/dashboard/shipments/${encodeURIComponent(s.booking_number)}`} className="hover:underline">
                              {s.booking_number}
                            </Link>
                          </td>
                          <td className="px-6 py-4 font-medium text-gray-800">
                            {s.sender_city || 'India'} → {s.receiver_country}
                          </td>
                          <td className="px-6 py-4 font-semibold text-gray-700">{s.courier_name || 'Express'}</td>
                          <td className="px-6 py-4 text-gray-600 font-mono">{s.chargeable_weight ?? s.actual_weight} kg</td>
                          <td className="px-6 py-4 font-bold text-gray-900">₹{s.total_price?.toLocaleString('en-IN') || '—'}</td>
                          <td className="px-6 py-4"><StatusBadge status={s.status} /></td>
                          <td className="px-6 py-4 text-xs text-gray-400">
                            {new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <Link
                              href={`/dashboard/shipments/${encodeURIComponent(s.booking_number)}`}
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#2C6E35] hover:underline"
                            >
                              View <ChevronRight size={14} />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ── TAB 2: SAVED ADDRESSES ── */}
        {activeTab === 'addresses' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-xl font-bold text-[#171A17]">Your Saved Addresses</h2>
                <p className="text-sm text-gray-500 mt-0.5">Quickly autofill sender details during parcel booking.</p>
              </div>
              <button
                onClick={() => setShowAddressModal(true)}
                className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm"
              >
                <Plus size={16} /> Add Address
              </button>
            </div>

            {loadingAddresses ? (
              <div className="p-12 text-center">
                <RefreshCw size={24} className="animate-spin text-[#2C6E35] mx-auto mb-2" />
                <p className="text-xs text-gray-400 font-bold uppercase">Loading Addresses…</p>
              </div>
            ) : addresses.length === 0 ? (
              <div className="bg-white rounded-3xl border border-gray-100 p-12 text-center">
                <MapPin size={32} className="text-gray-300 mx-auto mb-3" />
                <h3 className="text-base font-bold text-gray-800">No saved addresses yet</h3>
                <p className="text-sm text-gray-500 mt-1 mb-6 max-w-sm mx-auto">
                  Save your home, office, or warehouse address to speed up recurring shipments.
                </p>
                <button
                  onClick={() => setShowAddressModal(true)}
                  className="inline-flex items-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-5 py-2.5 rounded-xl font-bold text-sm transition-all"
                >
                  <Plus size={15} /> Add First Address
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {addresses.map(addr => (
                  <div
                    key={addr.id}
                    className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 relative hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#EAF5EB] text-[#2C6E35]">
                          {addr.label?.toLowerCase() === 'office' ? <Building2 size={12} /> : <Home size={12} />}
                          {addr.label || 'Address'}
                        </span>
                        {addr.is_default && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md">
                            Default
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-[#171A17] text-base">{addr.full_name}</h4>
                      {addr.phone && <p className="text-xs text-gray-500 font-medium mt-0.5">📞 {addr.phone}</p>}
                      <p className="text-sm text-gray-600 mt-2 leading-relaxed font-medium">
                        {addr.address_line1}, {addr.city} {addr.state && `· ${addr.state}`} {addr.pincode && `· ${addr.pincode}`}
                      </p>
                      <p className="text-xs text-gray-400 font-semibold mt-1">{addr.country}</p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-end">
                      <button
                        onClick={() => handleDeleteAddress(addr.id)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-red-500 hover:text-red-700 transition-colors p-1"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* ── TAB 3: KYC VERIFICATION ── */}
        {activeTab === 'kyc' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              
              {/* Left explanation card */}
              <div className="lg:col-span-1 bg-gradient-to-br from-[#171A17] to-[#2C6E35] text-white rounded-3xl p-8 shadow-xl flex flex-col justify-between">
                <div>
                  <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center mb-6">
                    <ShieldCheck size={26} className="text-white" />
                  </div>
                  <h3 className="text-2xl font-bold tracking-tight mb-2">Customs KYC Mandate</h3>
                  <p className="text-sm text-white/80 leading-relaxed font-normal">
                    As per Indian Customs regulations (CBIC Notification No. 56/95), government ID proof is mandatory for international export consignments.
                  </p>
                  <div className="mt-6 space-y-2 text-xs text-white/90">
                    <div className="flex items-center gap-2">✓ Passport (Individual)</div>
                    <div className="flex items-center gap-2">✓ Aadhaar Card (Front & Back)</div>
                    <div className="flex items-center gap-2">✓ PAN Card / Driving License</div>
                    <div className="flex items-center gap-2">✓ IEC / GST Certificate (Commercial)</div>
                  </div>
                </div>
                <div className="mt-8 pt-6 border-t border-white/10">
                  <button
                    onClick={() => setShowKycModal(true)}
                    className="w-full bg-white text-[#171A17] hover:bg-[#EAF5EB] py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-lg"
                  >
                    <Upload size={16} /> Submit New Document
                  </button>
                </div>
              </div>

              {/* Right document list */}
              <div className="lg:col-span-2 space-y-4">
                <h3 className="text-lg font-bold text-[#171A17] mb-2">Submitted Identity Proofs</h3>
                {loadingKyc ? (
                  <div className="p-12 text-center bg-white rounded-3xl border border-gray-100">
                    <RefreshCw size={24} className="animate-spin text-[#2C6E35] mx-auto mb-2" />
                    <p className="text-xs text-gray-400 font-bold uppercase">Verifying KYC Records…</p>
                  </div>
                ) : kycDocs.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-gray-100 p-12 text-center">
                    <FileText size={32} className="text-gray-300 mx-auto mb-3" />
                    <h4 className="font-bold text-gray-800">No KYC documents submitted yet</h4>
                    <p className="text-sm text-gray-500 mt-1 mb-6 max-w-md mx-auto">
                      Submit your Passport, Aadhaar, or PAN proof to ensure your international shipments clear customs without delays.
                    </p>
                    <button
                      onClick={() => setShowKycModal(true)}
                      className="bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl font-bold text-sm transition-all"
                    >
                      Upload KYC Document
                    </button>
                  </div>
                ) : (
                  kycDocs.map(doc => (
                    <div
                      key={doc.id}
                      className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4">
                        <div className="w-12 h-12 rounded-xl bg-[#EAF5EB] flex items-center justify-center shrink-0">
                          <FileText size={22} className="text-[#2C6E35]" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-base text-[#171A17] uppercase tracking-wide">{doc.doc_type}</h4>
                            <KYCStatusBadge status={doc.status} />
                          </div>
                          <p className="text-xs text-gray-500 font-mono mt-1">
                            {doc.file_name || 'Document ID'} · Submitted on {new Date(doc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </p>
                          {doc.rejection_reason && (
                            <p className="text-xs text-red-600 font-medium mt-2 bg-red-50 p-2 rounded-lg border border-red-100">
                              Reason: {doc.rejection_reason}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-2">
                        {doc.file_url && (
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors"
                          >
                            <ExternalLink size={12} /> View File
                          </a>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

            </div>
          </motion.div>
        )}

        {/* ── TAB 4: SUPPORT TICKETS ── */}
        {activeTab === 'support' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-xl font-bold text-[#171A17]">Support Helpdesk</h2>
                <p className="text-sm text-gray-500 mt-0.5">Direct line to our operations team for queries & claims.</p>
              </div>
              <button
                onClick={() => setShowTicketModal(true)}
                className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm"
              >
                <Plus size={16} /> Open Support Ticket
              </button>
            </div>

            {loadingTickets ? (
              <div className="p-12 text-center">
                <RefreshCw size={24} className="animate-spin text-[#2C6E35] mx-auto mb-2" />
                <p className="text-xs text-gray-400 font-bold uppercase">Loading Tickets…</p>
              </div>
            ) : tickets.length === 0 ? (
              <div className="bg-white rounded-3xl border border-gray-100 p-12 text-center">
                <MessageSquare size={32} className="text-gray-300 mx-auto mb-3" />
                <h3 className="text-base font-bold text-gray-800">No active support tickets</h3>
                <p className="text-sm text-gray-500 mt-1 mb-6 max-w-sm mx-auto">
                  Have a question about pickup scheduling, customs clearance, or billing? Create a ticket anytime.
                </p>
                <button
                  onClick={() => setShowTicketModal(true)}
                  className="bg-[#171A17] hover:bg-[#2C6E35] text-white px-5 py-2.5 rounded-xl font-bold text-sm transition-all"
                >
                  Create Support Ticket
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {tickets.map(ticket => (
                  <div
                    key={ticket.id}
                    onClick={() => setActiveTicket(ticket)}
                    className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 hover:shadow-md hover:border-[#2C6E35]/30 cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-bold text-[#2C6E35] bg-[#EAF5EB] px-2.5 py-0.5 rounded-md">
                          {ticket.ticket_number}
                        </span>
                        <TicketStatusBadge status={ticket.status} />
                        <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                          {ticket.category}
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-[#171A17]">{ticket.subject}</h4>
                      <p className="text-xs text-gray-500 line-clamp-1">{ticket.message}</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-gray-400 font-medium shrink-0">
                      <span>{ticket.replies.length} replies</span>
                      <span>{new Date(ticket.updated_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</span>
                      <ChevronRight size={16} className="text-gray-400" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

      </div>

      {/* ── MODAL: ADD ADDRESS ── */}
      <AnimatePresence>
        {showAddressModal && (
          <Modal title="Save Delivery / Pickup Address" onClose={() => setShowAddressModal(false)}>
            <form onSubmit={handleSaveAddress} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Label</label>
                <div className="grid grid-cols-3 gap-2">
                  {['Home', 'Office', 'Warehouse'].map(lbl => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setAddrForm({ ...addrForm, label: lbl })}
                      className={`py-2 rounded-xl text-xs font-bold transition-all border ${
                        addrForm.label === lbl
                          ? 'bg-[#2C6E35] text-white border-[#2C6E35]'
                          : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Contact Name *</label>
                <input
                  type="text"
                  required
                  value={addrForm.full_name}
                  onChange={e => setAddrForm({ ...addrForm, full_name: e.target.value })}
                  placeholder="e.g. John Doe"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Phone Number *</label>
                <input
                  type="tel"
                  required
                  value={addrForm.phone || ''}
                  onChange={e => setAddrForm({ ...addrForm, phone: e.target.value })}
                  placeholder="e.g. 9876543210"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Street Address *</label>
                <input
                  type="text"
                  required
                  value={addrForm.address_line1}
                  onChange={e => setAddrForm({ ...addrForm, address_line1: e.target.value })}
                  placeholder="Door / Flat #, Building, Street"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={addrForm.city}
                    onChange={e => setAddrForm({ ...addrForm, city: e.target.value })}
                    placeholder="Chennai"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Pincode</label>
                  <input
                    type="text"
                    value={addrForm.pincode || ''}
                    onChange={e => setAddrForm({ ...addrForm, pincode: e.target.value })}
                    placeholder="600001"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-3 rounded-xl font-bold text-sm transition-all disabled:opacity-50"
                >
                  {savingAddr ? 'Saving Address…' : 'Save Address'}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      {/* ── MODAL: UPLOAD KYC ── */}
      <AnimatePresence>
        {showKycModal && (
          <Modal title="Upload KYC Document" onClose={() => setShowKycModal(false)}>
            <form onSubmit={handleUploadKyc} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Document Type *</label>
                <select
                  value={kycForm.doc_type}
                  onChange={e => setKycForm({ ...kycForm, doc_type: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                >
                  <option value="passport">Passport (Recommended for Courier)</option>
                  <option value="aadhaar">Aadhaar Card</option>
                  <option value="pan">PAN Card</option>
                  <option value="driving_license">Driving License</option>
                  <option value="gst_iec">GST / IEC Certificate (Commercial)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Document / File Name *</label>
                <input
                  type="text"
                  required
                  value={kycForm.file_name}
                  onChange={e => setKycForm({ ...kycForm, file_name: e.target.value })}
                  placeholder="e.g. passport_front_back.pdf"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">File Storage URL / Reference</label>
                <input
                  type="text"
                  value={kycForm.file_url}
                  onChange={e => setKycForm({ ...kycForm, file_url: e.target.value })}
                  placeholder="https://... or leave blank for auto-upload"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={uploadingKyc}
                  className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-3 rounded-xl font-bold text-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Upload size={16} />
                  {uploadingKyc ? 'Submitting for Review…' : 'Submit Document'}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      {/* ── MODAL: OPEN TICKET ── */}
      <AnimatePresence>
        {showTicketModal && (
          <Modal title="Open New Support Ticket" onClose={() => setShowTicketModal(false)}>
            <form onSubmit={handleCreateTicket} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  value={ticketForm.subject}
                  onChange={e => setTicketForm({ ...ticketForm, subject: e.target.value })}
                  placeholder="e.g. Delay in pickup for booking ICMS-..."
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Category</label>
                  <select
                    value={ticketForm.category}
                    onChange={e => setTicketForm({ ...ticketForm, category: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                  >
                    <option value="general">General Query</option>
                    <option value="pickup">Pickup Related</option>
                    <option value="delivery">Customs & Transit</option>
                    <option value="billing">Billing & Invoices</option>
                    <option value="damage">Damage / Claims</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Priority</label>
                  <select
                    value={ticketForm.priority}
                    onChange={e => setTicketForm({ ...ticketForm, priority: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                  >
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Detailed Message *</label>
                <textarea
                  rows={4}
                  required
                  value={ticketForm.message}
                  onChange={e => setTicketForm({ ...ticketForm, message: e.target.value })}
                  placeholder="Describe your issue with all relevant details..."
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={creatingTicket}
                  className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-3 rounded-xl font-bold text-sm transition-all disabled:opacity-50"
                >
                  {creatingTicket ? 'Submitting Ticket…' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      {/* ── MODAL: TICKET DETAIL & REPLIES ── */}
      <AnimatePresence>
        {activeTicket && (
          <Modal title={`Ticket ${activeTicket.ticket_number}`} onClose={() => setActiveTicket(null)}>
            <div className="space-y-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <TicketStatusBadge status={activeTicket.status} />
                  <span className="text-xs text-gray-400 font-semibold uppercase">{activeTicket.category}</span>
                </div>
                <h3 className="text-lg font-bold text-[#171A17]">{activeTicket.subject}</h3>
                <p className="text-sm text-gray-700 mt-2 bg-gray-50 p-4 rounded-xl border border-gray-100">
                  {activeTicket.message}
                </p>
              </div>

              {/* Message thread */}
              <div className="space-y-3 pt-3 border-t border-gray-100 max-h-60 overflow-y-auto">
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Conversation History</h4>
                {activeTicket.replies.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">No replies yet. Our support desk will respond shortly.</p>
                ) : (
                  activeTicket.replies.map(r => (
                    <div
                      key={r.id}
                      className={`p-3 rounded-xl text-xs ${
                        r.is_staff_reply
                          ? 'bg-[#EAF5EB] text-[#171A17] ml-4 border border-[#2C6E35]/20'
                          : 'bg-gray-100 text-gray-800 mr-4'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold mb-1">
                        <span>{r.is_staff_reply ? 'UniEx Operations Desk' : 'You'}</span>
                        <span className="text-[10px] font-normal text-gray-500">
                          {new Date(r.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="leading-relaxed">{r.message}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Reply box */}
              <form onSubmit={handleSendReply} className="pt-3 border-t border-gray-100 flex gap-2">
                <input
                  type="text"
                  required
                  value={replyMessage}
                  onChange={e => setReplyMessage(e.target.value)}
                  placeholder="Type your reply to staff…"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyMessage.trim()}
                  className="bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1"
                >
                  <Send size={14} />
                  Send
                </button>
              </form>
            </div>
          </Modal>
        )}
      </AnimatePresence>

    </div>
  );
}
