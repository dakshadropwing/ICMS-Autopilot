'use client';

import React, { useEffect, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useAppTheme } from "@/contexts/AppThemeContext";
import { getApiBaseUrl, isDevelopmentEnvironment } from "@/lib/api";
import { validateFullName, validateEmail, validatePhone, validatePassword } from "@/lib/validation";
import PageIntro from "./PageIntro";
import PortalModal from "./PortalModal";
import { IconChip, Tone } from "./crm/CrmDashboardPanels";
import {
  AlertCircle, Building2, CheckCircle, Filter, Plus, RefreshCw, Truck, UserCog, Users, Eye, EyeOff, X,
  KeyRound, Shield, Check, Copy, AlertTriangle, Save, Download, Bot, Sparkles, Clock, UserPlus, UserX, Archive
} from "lucide-react";
import { staffAdminApi, type StaffOverviewStats, type StaffRecord } from "@uniex/api-client";
import { StaffProfileDrawer } from "./StaffProfileDrawer";
import { StaffRolesPermissionsPanel, StaffManagementAgentPanel } from "./StaffRbacAndAgentPanels";
import { StaffCreateEditModal } from "./StaffFormModal";

export interface AdminUser {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  hub_id?: number | null;
  hub_name?: string | null;
  hub_code?: string | null;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

const formatLabel = (s: string) => {
  if (!s) return "";
  const special: Record<string, string> = { 
    ndr: "NDR", 
    awb_generated: "AWB Generated",
    return_to_origin: "Return to Origin",
    rto: "RTO"
  };
  const key = s.toLowerCase();
  if (special[key]) return special[key];
  return s.split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
};

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  const primaryBaseUrl = getApiBaseUrl();
  const method = (options.method || "GET").toUpperCase();
  const isSafeMethod = method === "GET";

  let res: Response;
  try {
    res = await fetch(`${primaryBaseUrl}${path}`, { ...options, headers });
  } catch (primaryErr: any) {
    if (isSafeMethod && isDevelopmentEnvironment() && primaryBaseUrl !== "http://localhost:8000") {
      try {
        res = await fetch(`http://localhost:8000${path}`, { ...options, headers });
      } catch {
        throw new Error("Unable to connect to server. Please check your network connection or try again.");
      }
    } else {
      if (primaryErr instanceof TypeError || primaryErr?.name === "TypeError") {
        throw new Error("Unable to connect to server. Please check your network connection or try again.");
      }
      throw primaryErr;
    }
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (typeof err.detail === "string") {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail.map((d: any) => d.msg || JSON.stringify(d)).join(", ");
      } else if (err.detail && typeof err.detail === "object") {
        detail = err.detail.msg || JSON.stringify(err.detail);
      } else {
        detail = err.message || JSON.stringify(err);
      }
    } catch { }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const ROLE_COLORS: Record<string, string> = {
  superadmin: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30',
  admin: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30',
  operations: 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/30',
  marketing: 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-500/30',
  crm: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30',
  finance: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
  hub_manager: 'bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-200 dark:border-teal-500/30',
  pickup_executive: 'bg-cyan-50 dark:bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-200 dark:border-cyan-500/30',
  driver: 'bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-500/30',
  vendor: 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-500/30',
  customer: 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-[var(--text-muted)] border-gray-200 dark:border-white/10',
};

// Kept in sync with the backend's VALID_ROLES (apps/admin's counterpart to
// app/api/admin.py) — a role listed here must also be wired into
// backend/app/core/rbac.py's SYSTEM_ROLES/ROLE_RANK/DEFAULT_ROLE_PERMISSIONS,
// otherwise accounts created with it silently get zero permissions.
// Roles that are reached and verified by phone in the field.
const FIELD_STAFF_ROLES = ['pickup_executive', 'driver'];

const STAFF_ROLES: string[] = [
  'admin',
  'operations',
  'marketing',
  'crm',
  'finance',
  'hub_manager',
  'pickup_executive',
  'driver',
];

const ROLE_DESCRIPTIONS: Record<string, string> = {
  admin: 'Full administrator access to all portal features and employee credential management',
  operations: 'Operations staff: Shipments, booking, dispatch, pickups, tracking, manifest, hubs, and deliveries',
  marketing: 'Marketing staff: CRM leads, marketing campaigns, promo coupons, blog articles, and content',
  crm: 'CRM sales staff: Leads, prospects, sales pipeline, follow-ups, quotations, and customer support',
  finance: 'Finance staff: Invoices, payments, vendor bills, wallet lookup, pricing console, and financial reports',
  hub_manager: 'Hub manager: Manages staff roster, inwarding, and dispatch for their assigned hub',
  pickup_executive: 'Field rider: Pickup execution, run sheets, cash handover, and your incentive wallet',
  driver: 'Delivery driver: Delivery execution, run sheets, and POD submission',
  vendor: 'External partner / vendor access',
  customer: 'Customer account',
};

function generateSecurePassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  let pw = '';
  pw += upper[Math.floor(Math.random() * upper.length)];
  pw += lower[Math.floor(Math.random() * lower.length)];
  pw += digits[Math.floor(Math.random() * digits.length)];
  pw += symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 0; i < 8; i++) {
    pw += all[Math.floor(Math.random() * all.length)];
  }
  return pw;
}

function RoleBadge({ role }: { role: string }) {
  const cls = ROLE_COLORS[role] ?? 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-[var(--text-muted)] border-gray-200 dark:border-white/10';
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] uppercase tracking-widest font-bold border ${cls}`}>
      {formatLabel(role)}
    </span>
  );
}

function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <PortalModal isOpen={true} onClose={onClose} title={title} maxWidth={wide ? 'max-w-2xl' : 'max-w-md'}>
      {children}
    </PortalModal>
  );
}

function CreateStaffModal({
  onClose, onDone,
}: {
  onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({
    email: '', password: '', full_name: '', phone: '', role: 'operations',
    hub_id: null as number | null,
  });
  const [hubs, setHubs] = useState<Array<{ id: number; name: string; code: string; city: string }>>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [createdInfo, setCreatedInfo] = useState<{ email: string; password: string; role: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiFetch<Array<{ id: number; name: string; code: string; city: string }>>('/api/hubs')
      .then((data) => setHubs(data || []))
      .catch(() => {});
  }, []);

  const clearFieldError = (fieldName: string) => {
    setFieldErrors(prev => {
      if (!prev[fieldName]) return prev;
      const updated = { ...prev };
      delete updated[fieldName];
      return updated;
    });
  };

  const handleGeneratePassword = () => {
    const newPw = generateSecurePassword();
    setForm(f => ({ ...f, password: newPw }));
    setShowPassword(true);
    clearFieldError('password');
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      errs.email = emailCheck.message || 'Valid email address is required.';
    }

    const passCheck = validatePassword(form.password, true);
    if (!passCheck.valid) {
      errs.password = passCheck.message || 'Password is required (min 8 chars, 1 uppercase, 1 digit).';
    }

    // Full name is shown in assignments, incentives and audit trails, so it is always required.
    const nameCheck = validateFullName(form.full_name, 'Full Name', true);
    if (!form.full_name.trim() || !nameCheck.valid) {
      errs.full_name = nameCheck.message || 'Full name is required.';
    }

    // Field staff are contacted and verified by phone; office roles may leave it blank.
    const phoneRequired = FIELD_STAFF_ROLES.includes(form.role);
    if (form.phone || phoneRequired) {
      const phoneCheck = validatePhone(form.phone, phoneRequired);
      if (!phoneCheck.valid) {
        errs.phone = phoneCheck.message || (phoneRequired ? 'Phone number is required for field staff.' : 'Please enter a valid phone number.');
      }
    }

    if (form.role === 'hub_manager' && !form.hub_id) {
      errs.hub_id = 'Select the hub this manager will run.';
    }

    if (!form.role || !STAFF_ROLES.includes(form.role)) {
      errs.role = 'Please select a valid role.';
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validateForm()) return;

    setSaving(true);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: form.email.trim(),
          password: form.password,
          full_name: form.full_name.trim(),
          phone: form.phone.trim() || null,
          role: form.role,
          hub_id: form.hub_id ? Number(form.hub_id) : null,
        }),
      });
      setCreatedInfo({
        email: form.email.trim(),
        password: form.password,
        role: form.role,
      });
      onDone();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create staff account');
    } finally { setSaving(false); }
  };

  const copyLoginDetails = () => {
    if (!createdInfo) return;
    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : 'Admin Portal';
    const text = `UNiEx Platform - Employee Login Credentials\n\nEmail: ${createdInfo.email}\nPassword: ${createdInfo.password}\nAssigned Role: ${createdInfo.role.replace(/_/g, ' ')}\nLogin URL: ${loginUrl}\n\nPlease keep these credentials secure and sign in to access your dashboard.`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (createdInfo) {
    return (
      <Modal title="Staff Account Created Successfully" onClose={onClose}>
        <div className="space-y-4">
          <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm mb-1">
              <CheckCircle size={16} className="text-emerald-600" />
              <span>Login Credentials Ready</span>
            </div>
            <p className="text-xs text-emerald-700">
              The employee account has been created. You can share these credentials with the team member to log in to their assigned operations dashboard.
            </p>
          </div>

          <div className="bg-slate-900 text-slate-100 p-4 rounded-xl space-y-2 text-xs font-mono">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Email:</span>
              <span className="font-bold text-white select-all">{createdInfo.email}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Password:</span>
              <span className="font-bold text-emerald-400 select-all">{createdInfo.password}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Role:</span>
              <span className="capitalize font-bold text-blue-300">{createdInfo.role.replace(/_/g, ' ')}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-[var(--text-muted)]">Portal:</span>
              <span className="text-slate-300">Operations Admin</span>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={copyLoginDetails}
              className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Credentials Copied!' : 'Copy Login Details'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-[var(--bg-surface-hover)] hover:bg-gray-200 dark:bg-white/10 text-[var(--text-secondary)] rounded-xl text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Create Employee Login & Access" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Login Email <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => {
              setForm((f) => ({ ...f, email: e.target.value }));
              clearFieldError('email');
            }}
            placeholder="employee@uniex.in"
            className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.email
                ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          />
          {fieldErrors.email && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.email}</span>
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
              Login Password <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={handleGeneratePassword}
              className="text-[11px] font-semibold text-[var(--brand-hover)] hover:underline flex items-center gap-1"
            >
              <KeyRound size={12} />
              <span>Generate Strong Password</span>
            </button>
          </div>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => {
                setForm((f) => ({ ...f, password: e.target.value }));
                clearFieldError('password');
              }}
              placeholder="Enter strong password (min 8 characters)"
              className={`w-full border rounded-xl pl-3 pr-10 py-2 text-sm font-mono focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.password
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {fieldErrors.password ? (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.password}</span>
            </p>
          ) : (
            <p className="text-[var(--text-muted)] text-[11px] mt-1">Must be at least 8 characters with 1 uppercase letter and 1 number.</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Full Name <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => {
                setForm((f) => ({ ...f, full_name: e.target.value }));
                clearFieldError('full_name');
              }}
              placeholder="e.g. Ramesh Kumar"
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.full_name
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.full_name && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.full_name}</span>
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
              Phone Number {FIELD_STAFF_ROLES.includes(form.role) && <span className="text-red-500">*</span>}
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
                clearFieldError('phone');
              }}
              placeholder="+91 98765 43210"
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.phone
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.phone && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.phone}</span>
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Access Role & Login Type <span className="text-red-500">*</span>
          </label>
          <select
            value={form.role}
            onChange={(e) => {
              setForm((f) => ({ ...f, role: e.target.value }));
              clearFieldError('role');
            }}
            className={`w-full border rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.role
                ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          >
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {r === 'operations' && 'Operations Staff — (Shipments, Booking, Manifest, Tracking, Hubs)'}
                {r === 'marketing' && 'Marketing Staff — (CRM, Leads, Pipeline, Quotes, Coupons, Blog)'}
                {r === 'crm' && 'CRM Sales Staff — (Leads, Pipeline, Follow-ups, Quotations, Tasks)'}
                {r === 'finance' && 'Finance Officer — (Invoices, Payments, Vendor Bills, Pricing, Reports)'}
                {r === 'hub_manager' && 'Hub Manager — (Hub Staff, Shipments Inwarding & Dispatch)'}
                {r === 'pickup_executive' && 'Pickup Executive — (Field pickups and cash collection)'}
                {r === 'driver' && 'Delivery Rider — (Delivery execution & run sheets)'}
                {r === 'admin' && 'Tenant Administrator — (Full Organisation Control)'}
              </option>
            ))}
          </select>
          {ROLE_DESCRIPTIONS[form.role] && (
            <p className="text-[11px] text-[var(--text-muted)] mt-1.5 p-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg">
              <strong className="text-[var(--text-secondary)]">Access Scope:</strong> {ROLE_DESCRIPTIONS[form.role]}
            </p>
          )}
          {fieldErrors.role && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.role}</span>
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Assigned Hub {form.role === 'hub_manager' ? <span className="text-red-500">*</span> : <span className="normal-case font-medium text-[var(--text-muted)]">(optional)</span>}
          </label>
          <select
            value={form.hub_id ?? ''}
            onChange={(e) => {
              setForm((f) => ({ ...f, hub_id: e.target.value ? Number(e.target.value) : null }));
              clearFieldError('hub_id');
            }}
            className={`w-full border rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 ${
              fieldErrors.hub_id
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          >
            <option value="">No specific hub / Organisation-wide</option>
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.code}) — {h.city}
              </option>
            ))}
          </select>
          {fieldErrors.hub_id && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.hub_id}</span>
            </p>
          )}
          <p className="text-[11px] text-[var(--text-muted)] mt-1">
            Required for hub managers. Pickup executives and riders attached to a hub are prioritised for shipments in that hub; without one they are assigned by proximity.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex space-x-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-[var(--border-soft)] text-[var(--text-secondary)] py-2.5 rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-60 flex items-center justify-center space-x-2 shadow-sm"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
            <span>{saving ? 'Creating Employee…' : 'Create Staff Login'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Edit Staff Modal ─────────────────────────────────────────────────────────


function EditStaffModal({
  user, onClose, onDone,
}: {
  user: AdminUser; onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({
    email: user.email,
    password: '',
    full_name: user.full_name ?? '',
    phone: user.phone ?? '',
    role: user.role,
    hub_id: user.hub_id ?? null as number | null,
    is_active: user.is_active,
  });
  const [hubs, setHubs] = useState<Array<{ id: number; name: string; code: string; city: string }>>([]);
  const [changePassword, setChangePassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiFetch<Array<{ id: number; name: string; code: string; city: string }>>('/api/hubs')
      .then((data) => setHubs(data || []))
      .catch(() => {});
  }, []);

  const clearFieldError = (fieldName: string) => {
    setFieldErrors(prev => {
      if (!prev[fieldName]) return prev;
      const updated = { ...prev };
      delete updated[fieldName];
      return updated;
    });
  };

  const handleGeneratePassword = () => {
    const newPw = generateSecurePassword();
    setForm(f => ({ ...f, password: newPw }));
    setShowPassword(true);
    clearFieldError('password');
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      errs.email = emailCheck.message || 'Valid email address is required.';
    }

    if (changePassword && form.password) {
      const passCheck = validatePassword(form.password, true);
      if (!passCheck.valid) {
        errs.password = passCheck.message || 'New password must be min 8 chars with 1 uppercase and 1 digit.';
      }
    }

    if (form.full_name) {
      const nameCheck = validateFullName(form.full_name, 'Full Name', false);
      if (!nameCheck.valid) {
        errs.full_name = nameCheck.message || 'Please enter a valid full name.';
      }
    }

    if (form.phone) {
      const phoneCheck = validatePhone(form.phone, false);
      if (!phoneCheck.valid) {
        errs.phone = phoneCheck.message || 'Please enter a valid phone number.';
      }
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validateForm()) return;

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        email: form.email.trim().toLowerCase(),
        full_name: form.full_name.trim() || null,
        phone: form.phone.trim() || null,
        role: form.role,
        hub_id: form.hub_id ? Number(form.hub_id) : null,
        is_active: form.is_active,
      };

      if (changePassword && form.password.trim()) {
        payload.password = form.password.trim();
      }

      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (changePassword && form.password.trim()) {
        setSuccessInfo(`Login credentials updated successfully. New password has been set for ${form.email}.`);
      } else {
        onDone();
        onClose();
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update employee details');
    } finally { setSaving(false); }
  };

  const copyUpdatedDetails = () => {
    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : 'Admin Portal';
    const text = `UNiEx Platform - Updated Login Credentials\n\nEmail: ${form.email}\nPassword: ${form.password}\nRole: ${form.role.replace(/_/g, ' ')}\nLogin URL: ${loginUrl}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (successInfo) {
    return (
      <Modal title="Credentials Updated Successfully" onClose={() => { onDone(); onClose(); }}>
        <div className="space-y-4">
          <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm mb-1">
              <CheckCircle size={16} className="text-emerald-600" />
              <span>Password Changed Successfully</span>
            </div>
            <p className="text-xs text-emerald-700">{successInfo}</p>
          </div>

          <div className="bg-slate-900 text-slate-100 p-4 rounded-xl space-y-2 text-xs font-mono">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Email:</span>
              <span className="font-bold text-white select-all">{form.email}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">New Password:</span>
              <span className="font-bold text-emerald-400 select-all">{form.password}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-[var(--text-muted)]">Role:</span>
              <span className="capitalize font-bold text-blue-300">{form.role.replace(/_/g, ' ')}</span>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={copyUpdatedDetails}
              className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied!' : 'Copy New Credentials'}</span>
            </button>
            <button
              type="button"
              onClick={() => { onDone(); onClose(); }}
              className="px-4 py-2.5 bg-[var(--bg-surface-hover)] hover:bg-gray-200 dark:bg-white/10 text-[var(--text-secondary)] rounded-xl text-xs font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={`Edit Staff Credentials — ${user.email}`} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Login Email <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => {
              setForm((f) => ({ ...f, email: e.target.value }));
              clearFieldError('email');
            }}
            className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.email
                ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          />
          {fieldErrors.email && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.email}</span>
            </p>
          )}
        </div>

        {/* Password reset section */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={changePassword}
                onChange={(e) => {
                  setChangePassword(e.target.checked);
                  if (!e.target.checked) setForm(f => ({ ...f, password: '' }));
                }}
                className="w-4 h-4 text-[var(--brand-primary)] border-[var(--border-strong)] rounded"
              />
              <KeyRound size={14} className="text-amber-600" />
              <span>Reset / Change Login Password</span>
            </label>
            {changePassword && (
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="text-[11px] font-semibold text-[var(--brand-hover)] hover:underline flex items-center gap-1"
              >
                <KeyRound size={12} />
                <span>Generate Password</span>
              </button>
            )}
          </div>

          {changePassword && (
            <div className="pt-1">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, password: e.target.value }));
                    clearFieldError('password');
                  }}
                  placeholder="Enter new employee password"
                  className={`w-full border rounded-xl pl-3 pr-10 py-2 text-sm font-mono focus:outline-none focus:ring-2 transition-colors bg-[var(--bg-card)] ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20'
                      : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {fieldErrors.password ? (
                <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{fieldErrors.password}</span>
                </p>
              ) : (
                <p className="text-[var(--text-muted)] text-[11px] mt-1">Leave blank to keep existing password.</p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Full Name</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => {
                setForm((f) => ({ ...f, full_name: e.target.value }));
                clearFieldError('full_name');
              }}
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.full_name
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.full_name && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.full_name}</span>
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
                clearFieldError('phone');
              }}
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.phone
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.phone && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.phone}</span>
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Assigned Role</label>
          <select
            value={form.role}
            onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
          >
            {[...STAFF_ROLES, 'customer'].map((r) => (
              <option key={r} value={r}>
                {r === 'operations' && 'Operations Staff — (Shipments, Booking, Manifest, Tracking, Hubs)'}
                {r === 'marketing' && 'Marketing Staff — (CRM, Leads, Pipeline, Quotes, Coupons, Blog)'}
                {r === 'crm' && 'CRM Sales Staff — (Leads, Pipeline, Follow-ups, Quotations, Tasks)'}
                {r === 'finance' && 'Finance Officer — (Invoices, Payments, Vendor Bills, Pricing, Reports)'}
                {r === 'hub_manager' && 'Hub Manager — (Hub Staff, Shipments Inwarding & Dispatch)'}
                {r === 'pickup_executive' && 'Pickup Executive — (Field pickups and cash collection)'}
                {r === 'driver' && 'Delivery Rider — (Delivery execution & run sheets)'}
                {r === 'admin' && 'Tenant Administrator — (Full Organisation Control)'}
                {r === 'customer' && 'Customer Account'}
              </option>
            ))}
          </select>
          {ROLE_DESCRIPTIONS[form.role] && (
            <p className="text-[11px] text-[var(--text-muted)] mt-1.5 p-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg">
              <strong className="text-[var(--text-secondary)]">Access Scope:</strong> {ROLE_DESCRIPTIONS[form.role]}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Assigned Hub
          </label>
          <select
            value={form.hub_id ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, hub_id: e.target.value ? Number(e.target.value) : null }))}
            className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
          >
            <option value="">No specific hub / Organisation-wide</option>
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.code}) — {h.city}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[var(--text-muted)] mt-1">
            Staff and pickup executives attached to this hub handle pickups and operations specifically for this region.
          </p>
        </div>

        <div className="flex items-center justify-between p-3 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl">
          <div>
            <label htmlFor="is_active_toggle" className="text-xs font-bold text-[var(--text-primary)] block cursor-pointer">Account Status</label>
            <span className="text-[11px] text-[var(--text-muted)]">Active accounts can log in; deactivated accounts are immediately locked out.</span>
          </div>
          <input
            type="checkbox"
            id="is_active_toggle"
            checked={form.is_active}
            onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            className="w-5 h-5 text-[var(--brand-primary)] border-[var(--border-strong)] rounded cursor-pointer"
          />
        </div>

        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex space-x-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-[var(--border-soft)] text-[var(--text-secondary)] py-2.5 rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-60 flex items-center justify-center space-x-2 shadow-sm"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            <span>{saving ? 'Saving Changes…' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Shipment Documents Dropdown ─────────────────────────────────────────────


export default function StaffSection() {
  const [activeView, setActiveView] = useState<'directory' | 'rbac' | 'agent'>('directory');
  const [users, setUsers] = useState<StaffRecord[]>([]);
  const [overview, setOverview] = useState<StaffOverviewStats | null>(null);
  const [totalRecords, setTotalRecords] = useState(0);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scanMsg, setScanMsg] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editUser, setEditUser] = useState<StaffRecord | null>(null);
  const [profileUserId, setProfileUserId] = useState<number | null>(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [incompleteOnly, setIncompleteOnly] = useState(false);

  const [colFilters, setColFilters] = useState({
    email: '',
    name: '',
    phone: '',
    role: '',
    status: '',
    department: '',
  });
  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const load = useCallback(() => {
    setLoading(true); setError('');
    Promise.all([
      staffAdminApi.getOverview(),
      staffAdminApi.listStaff({
        role: roleFilter || colFilters.role || undefined,
        department: colFilters.department || undefined,
        employment_status: colFilters.status || undefined,
        incomplete_only: incompleteOnly || undefined,
        q: (colFilters.name || colFilters.email || colFilters.phone || '').trim() || undefined,
        sort_by: sortField === 'name' ? 'full_name' : sortField === 'status' ? 'employment_status' : sortField,
        sort_order: sortOrder,
        skip: page * PAGE_SIZE,
        limit: PAGE_SIZE,
      }),
    ])
      .then(([ov, dir]) => {
        setOverview(ov);
        setUsers(dir.items || []);
        setTotalRecords(dir.total || 0);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [roleFilter, colFilters.role, colFilters.department, colFilters.status, colFilters.name, colFilters.email, colFilters.phone, incompleteOnly, sortField, sortOrder, page]);

  useEffect(() => { load(); }, [load]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
    setPage(0);
  };

  const runAutomationScan = async () => {
    setScanMsg('');
    try {
      const res = await staffAdminApi.runAutomationScan();
      setScanMsg(`Scan complete: ${res.incomplete_count} incomplete profiles flagged, ${res.reminders_sent} onboarding reminders sent.`);
      load();
    } catch (e: any) {
      setError(e?.message || 'Automation scan failed');
    }
  };

  const sortedStaff = users.filter((u) => {
    if (colFilters.email && !(u.email ?? '').toLowerCase().includes(colFilters.email.trim().toLowerCase())) return false;
    if (colFilters.name && !((u.full_name ?? '') + ' ' + (u.employee_code ?? '')).toLowerCase().includes(colFilters.name.trim().toLowerCase())) return false;
    if (colFilters.phone && !(u.phone ?? '').toLowerCase().includes(colFilters.phone.trim().toLowerCase())) return false;
    return true;
  });

  const activeFilterCount = Object.values(colFilters).filter(Boolean).length + (incompleteOnly ? 1 : 0);

  const staffKpis: { label: string; value: number; icon: any; tone: Tone }[] = [
    { label: 'Total Staff', value: overview?.total_staff ?? 0, icon: Users, tone: 'indigo' },
    { label: 'Active Staff', value: overview?.active_staff ?? 0, icon: CheckCircle, tone: 'brand' },
    { label: 'Inactive Staff', value: overview?.inactive_staff ?? 0, icon: UserX, tone: 'rose' },
    { label: 'Pending Onboarding', value: overview?.pending_onboarding ?? 0, icon: Clock, tone: 'amber' },
    { label: 'Suspended', value: overview?.suspended_staff ?? 0, icon: AlertTriangle, tone: 'rose' },
    { label: 'Recently Added (7d)', value: overview?.recently_added ?? 0, icon: UserPlus, tone: 'sky' },
    { label: 'Profile Updates Needed', value: overview?.requiring_profile_updates ?? 0, icon: Sparkles, tone: 'violet' },
  ];

  const ROLE_TABS = [
    { id: '', label: 'All Staff' },
    { id: 'operations', label: 'Operations' },
    { id: 'hub_manager', label: 'Hub Managers' },
    { id: 'pickup_executive', label: 'Pickup Executives' },
    { id: 'driver', label: 'Drivers' },
    { id: 'sorting_staff', label: 'Sorting Staff' },
    { id: 'dispatch_staff', label: 'Dispatch Staff' },
    { id: 'finance', label: 'Finance' },
    { id: 'admin', label: 'Admins' },
  ];

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={UserCog}
        title="Staff & Internal Team"
        description="Manage employee directory, lifecycle governance, RBAC permissions, and AI-assisted staff onboarding inside /staff."
        stat={`${totalRecords} staff members`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={runAutomationScan} className="btn-outline">
              <Sparkles size={14} />
              <span>Run Onboarding Scan</span>
            </button>
            <a
              href={`${getApiBaseUrl()}${staffAdminApi.exportCsvUrl({
                role: roleFilter || colFilters.role || undefined,
                employment_status: colFilters.status || undefined,
              })}`}
              target="_blank"
              rel="noreferrer"
              className="btn-outline"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </a>
            <button onClick={load} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button onClick={() => setShowCreate(true)} className="btn-primary">
              <Plus size={14} />
              <span>Add Staff</span>
            </button>
          </div>
        }
      />

      {scanMsg && (
        <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between">
          <span>{scanMsg}</span>
          <button onClick={() => setScanMsg('')} className="text-[11px] underline">Dismiss</button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* ── Live Overview KPI Ribbon ── */}
      <div className="@container">
        <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {staffKpis.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-3.5 py-3.5 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={c.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[24px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading && !overview ? '—' : c.value}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── In-Page Workspace Mode Tabs ── */}
      <div className="flex items-center gap-2 border-b border-[var(--border-soft)] pb-1">
        <button
          type="button"
          onClick={() => setActiveView('directory')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            activeView === 'directory'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Users size={14} />
          <span>Staff Directory ({totalRecords})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('rbac')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            activeView === 'rbac'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Shield size={14} />
          <span>Roles & Permissions</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('agent')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            activeView === 'agent'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Bot size={14} />
          <span>Staff Management Agent</span>
        </button>
      </div>

      {/* ── Main Workspace Card ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        {activeView === 'rbac' ? (
          <StaffRolesPermissionsPanel staffList={users} onAssigned={load} />
        ) : activeView === 'agent' ? (
          <StaffManagementAgentPanel onMutated={load} />
        ) : (
        <>
        {/* Role Underline Navigation Tabs */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <nav className="-mb-px flex gap-5 overflow-x-auto" aria-label="Role Tabs">
            {ROLE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setRoleFilter(tab.id); setPage(0); }}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors ${
                  roleFilter === tab.id
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={incompleteOnly}
                onChange={(e) => { setIncompleteOnly(e.target.checked); setPage(0); }}
              />
              <span>Needs Profile Update</span>
            </label>
            {activeFilterCount > 0 && (
              <button
                onClick={() => { setColFilters({ email: '', name: '', phone: '', role: '', status: '', department: '' }); setIncompleteOnly(false); setPage(0); }}
                className="text-xs text-[var(--brand-primary)] hover:underline font-semibold cursor-pointer"
              >
                Clear Filters ({activeFilterCount})
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <RefreshCw size={26} className="text-[var(--brand-primary)] animate-spin" />
            <span className="text-xs font-medium">Loading staff directory...</span>
          </div>
        ) : sortedStaff.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
              <UserCog size={24} />
            </div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Staff Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">No staff members match the selected filter criteria.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[68rem] text-left text-[13px]">
              <thead className="sticky top-0 z-10 border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]">
                <tr>
                  <th onClick={() => handleSort('employee_code')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] whitespace-nowrap">
                    Staff ID {sortField === 'employee_code' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('name')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] whitespace-nowrap">
                    Employee {sortField === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('email')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] whitespace-nowrap">
                    Email / Phone {sortField === 'email' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('department')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] whitespace-nowrap">
                    Dept & Designation
                  </th>
                  <th onClick={() => handleSort('role')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] whitespace-nowrap">
                    Role {sortField === 'role' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">Assigned Hub</th>
                  <th onClick={() => handleSort('status')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] whitespace-nowrap">
                    Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('joining_date')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] whitespace-nowrap">
                    Joined
                  </th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap min-w-[140px]">Actions</th>
                </tr>

                {/* Inline filter inputs */}
                <tr className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)]">
                  <td className="p-1.5"></td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter name / ID..."
                      value={colFilters.name}
                      onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)]"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter email..."
                      value={colFilters.email}
                      onChange={e => setColFilters(f => ({ ...f, email: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)]"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter dept..."
                      value={colFilters.department}
                      onChange={e => setColFilters(f => ({ ...f, department: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)]"
                    />
                  </td>
                  <td className="p-1.5">
                    <select
                      value={colFilters.role}
                      onChange={e => setColFilters(f => ({ ...f, role: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)]"
                    >
                      <option value="">All Roles</option>
                      {STAFF_ROLES.map(r => <option key={r} value={r}>{formatLabel(r)}</option>)}
                    </select>
                  </td>
                  <td className="p-1.5"></td>
                  <td className="p-1.5">
                    <select
                      value={colFilters.status}
                      onChange={e => { setColFilters(f => ({ ...f, status: e.target.value })); setPage(0); }}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)]"
                    >
                      <option value="">All Statuses</option>
                      <option value="active">Active</option>
                      <option value="pending_onboarding">Pending Onboarding</option>
                      <option value="inactive">Inactive</option>
                      <option value="suspended">Suspended</option>
                      <option value="archived">Archived</option>
                    </select>
                  </td>
                  <td className="p-1.5"></td>
                  <td className="p-1.5"></td>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {sortedStaff.map((u) => {
                  const statusTone =
                    u.employment_status === 'active'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                      : u.employment_status === 'pending_onboarding'
                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20'
                      : u.employment_status === 'suspended'
                      ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                      : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/10 dark:text-slate-400 dark:border-slate-500/20';
                  return (
                    <tr key={u.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap">
                        {u.employee_code}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setProfileUserId(u.id)}
                          className="flex items-center gap-2.5 text-left group cursor-pointer"
                        >
                          <div className="w-7 h-7 rounded-full bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center text-[10px] font-bold overflow-hidden shrink-0">
                            {u.profile_image_url ? (
                              <img src={u.profile_image_url} alt={u.full_name || u.email} className="w-full h-full object-cover" />
                            ) : (
                              (u.full_name || u.email).slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)]">
                              {u.full_name ?? '—'}
                            </div>
                            {u.requires_profile_update && (
                              <div className="text-[10px] text-amber-600 dark:text-amber-400">Needs profile update</div>
                            )}
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        <div className="font-medium text-[var(--text-primary)]">{u.email}</div>
                        <div className="text-[var(--text-muted)] font-mono">{u.phone ?? '—'}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">
                        <div className="font-medium text-[var(--text-primary)]">{u.department || '—'}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{u.designation || formatLabel(u.employment_type || 'full_time')}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap"><RoleBadge role={u.role} /></td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {u.hub_name ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 bg-sky-50 dark:bg-sky-500/10 dark:text-sky-300 border border-sky-200 dark:border-sky-500/20 px-2.5 py-0.5 rounded-full">
                            <Building2 size={11} className="shrink-0" />
                            <span>{u.hub_name}</span>
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${statusTone}`}>
                          {u.employment_status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[var(--text-muted)] text-xs whitespace-nowrap">
                        <div>{u.joining_date ? new Date(u.joining_date).toLocaleDateString() : (u.created_at ? new Date(u.created_at).toLocaleDateString() : '—')}</div>
                        {u.last_active_at && (
                          <div className="text-[10px]">Seen {new Date(u.last_active_at).toLocaleDateString()}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => setProfileUserId(u.id)}
                          className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
                        >
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditUser(u)}
                          className="text-xs font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer Pagination */}
        {!loading && totalRecords > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>
              Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalRecords)} of {totalRecords} staff members
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="btn-outline py-1 px-2.5 text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={(page + 1) * PAGE_SIZE >= totalRecords}
                onClick={() => setPage((p) => p + 1)}
                className="btn-outline py-1 px-2.5 text-xs disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {showCreate && (
        <StaffCreateEditModal
          allStaff={users}
          onClose={() => setShowCreate(false)}
          onDone={load}
        />
      )}
      {editUser && (
        <StaffCreateEditModal
          staff={editUser}
          allStaff={users}
          onClose={() => setEditUser(null)}
          onDone={load}
        />
      )}
      {profileUserId !== null && (
        <StaffProfileDrawer
          userId={profileUserId}
          onClose={() => setProfileUserId(null)}
          onUpdated={load}
          onEditRequested={(st) => {
            setProfileUserId(null);
            setEditUser(st);
          }}
        />
      )}
    </div>
  );
}

// ─── Customers Section ────────────────────────────────────────────────────────
