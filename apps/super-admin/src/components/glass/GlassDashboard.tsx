'use client';
import React from 'react';
import Link from 'next/link';
import {
  Building2, Users, Package, TrendingUp, AlertTriangle, Send, CheckCircle2,
  Clock, Loader2, RefreshCw, CalendarDays, ChevronDown, ArrowUpRight, ArrowDownRight,
} from 'lucide-react';
import type { SuperAdminDashboardData, ExpiringTenantInfo } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { GlassCard } from './GlassCard';
import { Sparkline } from './Sparkline';
import { BarChart } from './BarChart';
import { Donut } from './Donut';

type Props = {
  stats: SuperAdminDashboardData | null;
  scanning: boolean;
  notice: string;
  onScan: () => void;
  onRefresh: () => void;
  onRemind: (t: ExpiringTenantInfo) => void;
};

const num = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en-IN') : '—');

function Delta({ value, suffix }: { value: number; suffix: string }) {
  const up = value >= 0;
  const color = up ? '#34D399' : '#FF8585';
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700,
      color, background: up ? 'rgba(16,185,129,0.16)' : 'rgba(255,107,107,0.16)', border: `1px solid ${up ? 'rgba(16,185,129,0.4)' : 'rgba(255,107,107,0.4)'}`,
    }}>
      <Icon size={12} />{up ? '+' : ''}{value} {suffix}
    </span>
  );
}

const label: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: 'var(--text-3)' };
const bigNum: React.CSSProperties = { fontSize: 32, fontWeight: 800, color: '#fff', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' };
const iconBox = (bg: string): React.CSSProperties => ({
  width: 38, height: 38, borderRadius: 14, background: bg, border: '1px solid rgba(255,255,255,0.14)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)',
});

export function GlassDashboard({ stats, scanning, notice, onScan, onRefresh, onRemind }: Props) {
  const { user } = useAuth();
  const first = (user?.full_name || '').trim().split(/\s+/)[0] || 'there';
  const today = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short' });

  const growth = stats?.tenant_growth ?? [];
  const growthVals = growth.map(g => g.tenants);
  const growthDelta = growth.length >= 2 ? growth[growth.length - 1].tenants - growth[growth.length - 2].tenants : null;

  const statusSlices = stats ? [
    { label: 'Active', value: stats.active_tenants, color: '#10B981' },
    { label: 'Trial', value: stats.trial_tenants, color: '#F59E0B' },
    { label: 'Suspended', value: stats.suspended_tenants, color: '#FB923C' },
    { label: 'Expired', value: stats.expired_tenants, color: '#FF6B6B' },
  ] : [];
  const known = statusSlices.reduce((s, x) => s + x.value, 0);
  if (stats && stats.total_tenants > known) statusSlices.push({ label: 'Other', value: stats.total_tenants - known, color: '#22D3EE' });

  const usage = stats?.usage_by_tenant ?? [];
  const maxShip = Math.max(1, ...usage.map(u => u.shipments));
  const expiring = stats?.expiring_tenants ?? [];

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {/* Greeting */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14, padding: '4px 4px 6px' }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
            Hello, {first}! <span aria-hidden>👋</span>
          </h1>
          <p style={{ fontSize: 14, color: 'var(--text-3)', marginTop: 4 }}>Here&apos;s what&apos;s happening across the platform.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label className="glass-pill" title="Figures are platform totals; period filtering is not available yet">
            <select aria-label="Period" defaultValue="month">
              <option value="month">This month</option>
            </select>
            <ChevronDown size={14} aria-hidden style={{ color: 'var(--text-3)' }} />
          </label>
          <span className="glass-pill" title="Today"><CalendarDays size={15} aria-hidden style={{ color: '#60A5FA' }} />{today}</span>
          <button onClick={onScan} disabled={scanning} className="btn btn-secondary" title="Scan all tenants for subscription expiration" style={{ height: 40 }}>
            {scanning ? <Loader2 size={13} className="animate-spin" /> : <Clock size={13} />}{scanning ? 'Scanning…' : 'Scan Expirations'}
          </button>
          <button onClick={onRefresh} className="btn btn-secondary" aria-label="Refresh" style={{ height: 40 }}><RefreshCw size={13} />Refresh</button>
          <Link href="/tenants" className="btn btn-primary" style={{ height: 40 }}><Building2 size={14} />Onboard Tenant</Link>
        </div>
      </div>

      {notice && (
        <div className="alert-banner alert-banner-success" role="status">
          <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
          <span className="text-sm font-medium flex-1">{notice}</span>
        </div>
      )}

      {/* Hero + secondary stats */}
      <div className="glass-stats">
        <GlassCard hero index={0} style={{ padding: 22, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 18, minHeight: 170 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,0.92)' }}>Platform GMV</span>
            <span style={iconBox('rgba(255,255,255,0.18)')}><TrendingUp size={18} color="#fff" /></span>
          </div>
          <div>
            <div style={{ ...bigNum, fontSize: 38 }}>{stats ? `₹${num(stats.platform_revenue_inr)}` : '—'}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {[['Today', stats?.today_shipments], ['This month', stats?.monthly_shipments]].map(([k, v]) => (
                <span key={k as string} style={{ padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, color: '#fff', background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}>
                  {k as string}: {num(v as number | undefined)} shipments
                </span>
              ))}
            </div>
          </div>
        </GlassCard>

        <GlassCard index={1} style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={label}>Total Tenants</span>
            <span style={iconBox('rgba(34,211,238,0.16)')}><Building2 size={17} color="#22D3EE" /></span>
          </div>
          <div style={bigNum}>{num(stats?.total_tenants)}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-3)' }}>
            {growthDelta !== null && <Delta value={growthDelta} suffix="vs last month" />}
            <span>{num(stats?.active_tenants)} active</span>
          </div>
          <Sparkline values={growthVals} color="#22D3EE" />
        </GlassCard>

        <GlassCard index={2} style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={label}>Platform Users</span>
            <span style={iconBox('rgba(139,92,246,0.20)')}><Users size={17} color="#A78BFA" /></span>
          </div>
          <div style={bigNum}>{num(stats?.total_users)}</div>
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{num(stats?.total_customers)} customers</div>
        </GlassCard>

        <GlassCard index={3} style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={label}>Total Shipments</span>
            <span style={iconBox('rgba(16,185,129,0.18)')}><Package size={17} color="#34D399" /></span>
          </div>
          <div style={bigNum}>{num(stats?.total_shipments)}</div>
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{num(stats?.today_shipments)} today · {num(stats?.monthly_shipments)} this month</div>
        </GlassCard>
      </div>

      {/* Charts */}
      <div className="glass-split">
        <GlassCard index={4} hover={false} style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Tenant growth</h2>
              <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Tenants per month</p>
            </div>
            <span className="badge badge-info">{growth.length ? `${growth.length} months` : 'No data'}</span>
          </div>
          {growth.length > 0
            ? <BarChart data={growth.map(g => ({ label: g.month, value: g.tenants }))} unit=" tenants" />
            : <p style={{ color: 'var(--text-3)', fontSize: 13, padding: '40px 0', textAlign: 'center' }}>—  No monthly series reported yet.</p>}
        </GlassCard>

        <GlassCard index={5} hover={false} style={{ padding: 22 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Tenants by status</h2>
          <p style={{ fontSize: 12, color: 'var(--text-3)', margin: '2px 0 16px' }}>Current distribution</p>
          {stats && stats.total_tenants > 0
            ? <Donut slices={statusSlices} centerValue={num(stats.total_tenants)} centerLabel="tenants" />
            : <p style={{ color: 'var(--text-3)', fontSize: 13, padding: '40px 0', textAlign: 'center' }}>—</p>}
        </GlassCard>
      </div>

      {/* Expiring tenants */}
      {expiring.length > 0 && (
        <GlassCard index={6} hover={false} style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.08)', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={iconBox('rgba(255,107,107,0.16)')}><AlertTriangle size={16} color="#FF8585" /></span>
              <div>
                <h2 style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Subscription expiration alerts</h2>
                <p style={{ fontSize: 12, color: 'var(--text-3)' }}>Tenants expiring soon or locked due to non-payment</p>
              </div>
            </div>
            <span className="badge badge-error">{expiring.length} action needed</span>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 8, display: 'grid', gap: 4 }}>
            {expiring.map(t => (
              <li key={t.tenant_id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 16, flexWrap: 'wrap' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.06)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                <span aria-hidden style={{ width: 38, height: 38, borderRadius: 14, background: 'linear-gradient(135deg,#5B5BF0,#22D3EE)', color: '#fff', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {(t.company_name || '?').charAt(0).toUpperCase()}
                </span>
                <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.company_name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.plan_name} · {t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'N/A'} · Reminder: {t.reminder_sent_at ? new Date(t.reminder_sent_at).toLocaleDateString() : 'not sent'}
                  </div>
                </div>
                {t.is_expired ? <span className="badge badge-error">EXPIRED</span> : <span className="badge badge-warning">Expires in {t.days_remaining}d</span>}
                <button onClick={() => onRemind(t)} className="btn btn-sm btn-secondary"><Send size={12} />Send Reminder</button>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}

      {/* Top tenants */}
      <GlassCard index={7} hover={false} style={{ padding: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Top tenants by volume</h2>
            <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Shipments and users per tenant</p>
          </div>
          <Link href="/tenants" className="btn btn-ghost btn-sm">View all →</Link>
        </div>
        {usage.length === 0 ? (
          <p style={{ color: 'var(--text-3)', fontSize: 13 }}>— Usage data will appear once tenants start shipping.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 14 }}>
            {usage.map((u, i) => (
              <li key={u.tenant_id}>
                <Link href={`/tenants/${u.tenant_id}`} style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#fff', flex: '1 1 140px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.company_name}</span>
                    <span className={`badge ${u.status === 'active' ? 'badge-success' : u.status === 'trial' ? 'badge-warning' : u.status === 'expired' || u.status === 'suspended' ? 'badge-error' : 'badge-neutral'}`}>{u.status}</span>
                    <span style={{ fontSize: 13, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{num(u.shipments)} shipments · {num(u.users)} users</span>
                  </div>
                  <div className="glass-track" role="progressbar" aria-valuemin={0} aria-valuemax={maxShip} aria-valuenow={u.shipments} aria-label={`${u.company_name} shipments`}>
                    <div className="glass-fill" style={{ width: `${Math.max(2, (u.shipments / maxShip) * 100)}%`, ['--gi' as string]: i }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}
