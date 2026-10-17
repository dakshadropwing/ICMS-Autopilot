'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  superadminApi,
  systemAnnouncementsApi,
  SystemHealthData,
  ExpiringTenantInfo,
  SystemAnnouncement,
  AnnouncementCreate,
  AnnouncementSeverity,
} from '@/lib/api';
import {
  BellRing,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  Loader2,
  Megaphone,
  Radio,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { PageHeader, ErrorState, ConfirmModal } from '@/components/ui';

type AlertSeverity = 'critical' | 'warning' | 'info';
type PlatformAlert = {
  id: string;
  severity: AlertSeverity;
  title: string;
  description: string;
  source: string;
  tenant_id?: number;
  tenant_name?: string;
  action_href?: string;
  action_label?: string;
  timestamp: string;
};

function SeverityIcon({ severity }: { severity: AlertSeverity }) {
  if (severity === 'critical') return <AlertCircle size={15} style={{ color: 'var(--error-text)', flexShrink: 0 }} />;
  if (severity === 'warning') return <AlertTriangle size={15} style={{ color: 'var(--warning-text)', flexShrink: 0 }} />;
  return <Info size={15} style={{ color: 'var(--info-text)', flexShrink: 0 }} />;
}

function AnnouncementSeverityBadge({ severity }: { severity: AnnouncementSeverity }) {
  const map: Record<AnnouncementSeverity, { badge: string; label: string }> = {
    info: { badge: 'badge-info', label: 'Info' },
    warning: { badge: 'badge-warning', label: 'Warning' },
    critical: { badge: 'badge-error', label: 'Critical' },
    maintenance: { badge: 'badge-warning', label: 'Maintenance' },
  };
  const conf = map[severity] || map.info;
  return <span className={`badge ${conf.badge}`}>{conf.label}</span>;
}

export default function AlertsPage() {
  const [activeTab, setActiveTab] = useState<'alerts' | 'announcements'>('alerts');
  const [loading, setLoading] = useState(true);
  const [alerts, setAlerts] = useState<PlatformAlert[]>([]);
  const [error, setError] = useState('');

  // Announcements state
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SystemAnnouncement | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState<AnnouncementCreate>({
    title: '',
    message: '',
    severity: 'info',
    target_tenant_id: null,
    target_role: null,
    is_active: true,
    is_dismissible: true,
    link_url: '',
    link_label: '',
    starts_at: null,
    expires_at: null,
  });

  const buildAlerts = (expiring: ExpiringTenantInfo[], health: SystemHealthData | null): PlatformAlert[] => {
    const result: PlatformAlert[] = [];
    const now = new Date().toISOString();

    if (health) {
      const overall = (health.overall_status || '').toLowerCase();
      const dbStatus = (health.database.status || '').toLowerCase();
      if (!['healthy', 'ok', 'connected'].includes(overall)) {
        result.push({
          id: 'health-degraded',
          severity: 'critical',
          title: 'Platform Health Degraded',
          description: `Overall status: "${health.overall_status}". Check System Health diagnostics.`,
          source: 'System Monitor',
          action_href: '/system-health',
          action_label: 'View Health',
          timestamp: health.timestamp || now,
        });
      }
      if (!['healthy', 'ok', 'connected'].includes(dbStatus)) {
        result.push({
          id: 'db-degraded',
          severity: 'critical',
          title: 'Database Status Degraded',
          description: `Database status: ${health.database.status}`,
          source: 'System Monitor',
          action_href: '/system-health',
          action_label: 'View Health',
          timestamp: health.timestamp || now,
        });
      }
      if (health.monolith_service && !health.monolith_service.reachable) {
        result.push({
          id: 'monolith-down',
          severity: 'critical',
          title: 'Core Monolith Connectivity Offline',
          description: `Superadmin cannot reach the primary backend service: ${health.monolith_service.error || 'Connection refused'}`,
          source: 'Monolith Monitor',
          action_href: '/system-health',
          action_label: 'View Health',
          timestamp: now,
        });
      }
      health.integrations.forEach(intg => {
        const intgStatus = (intg.status || '').toLowerCase();
        if (!['healthy', 'ok', 'configured', 'active'].includes(intgStatus)) {
          result.push({
            id: `integration-${intg.provider}`,
            severity: 'warning',
            title: `Integration Issue: ${intg.provider}`,
            description: `${intg.provider} (${intg.category}) status: ${intg.status}`,
            source: 'Integration Monitor',
            action_href: '/integrations',
            action_label: 'View Integrations',
            timestamp: now,
          });
        }
      });
    }

    expiring.forEach(t => {
      result.push({
        id: `expiry-${t.tenant_id}`,
        severity: t.is_expired ? 'critical' : t.days_remaining <= 7 ? 'warning' : 'info',
        title: t.is_expired ? `Tenant Expired: ${t.company_name}` : `Expiring: ${t.company_name}`,
        description: t.is_expired
          ? `Locked. Subscription ended ${t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'recently'}.`
          : `Expires in ${t.days_remaining}d.`,
        source: 'Subscription Monitor',
        tenant_id: t.tenant_id,
        tenant_name: t.company_name,
        action_href: `/tenants/${t.tenant_id}?tab=subscription`,
        action_label: 'View Subscription',
        timestamp: now,
      });
    });

    return result.sort((a, b) => ({ critical: 0, warning: 1, info: 2 }[a.severity] - { critical: 0, warning: 1, info: 2 }[b.severity]));
  };

  const loadAlerts = async () => {
    setLoading(true);
    setError('');
    try {
      const [dashboard, health] = await Promise.allSettled([
        superadminApi.getDashboard(),
        superadminApi.getSystemHealth(),
      ]);
      const dashData = dashboard.status === 'fulfilled' ? dashboard.value : null;
      const healthData = health.status === 'fulfilled' ? health.value : null;
      setAlerts(buildAlerts(dashData?.expiring_tenants || [], healthData));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load platform alerts');
    } finally {
      setLoading(false);
    }
  };

  const loadAnnouncements = async () => {
    setAnnouncementsLoading(true);
    try {
      const data = await systemAnnouncementsApi.list();
      setAnnouncements(data);
    } catch (e: unknown) {
      console.error('Failed to load announcements:', e);
    } finally {
      setAnnouncementsLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
    loadAnnouncements();
  }, []);

  const handleToggleAnnouncementActive = async (announcement: SystemAnnouncement) => {
    try {
      await systemAnnouncementsApi.update(announcement.id, {
        is_active: !announcement.is_active,
      });
      await loadAnnouncements();
    } catch (e: any) {
      alert(`Failed to update status: ${e.message}`);
    }
  };

  const handleDeleteAnnouncement = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await systemAnnouncementsApi.delete(deleteTarget.id);
      setDeleteTarget(null);
      await loadAnnouncements();
    } catch (e: any) {
      alert(`Failed to delete announcement: ${e.message}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) {
      setModalError('Title and message are required.');
      return;
    }
    setModalSubmitting(true);
    setModalError('');
    try {
      const payload: AnnouncementCreate = {
        title: form.title.trim(),
        message: form.message.trim(),
        severity: form.severity || 'info',
        target_tenant_id: form.target_tenant_id ? Number(form.target_tenant_id) : null,
        target_role: form.target_role?.trim() || null,
        is_active: form.is_active,
        is_dismissible: form.is_dismissible,
        link_url: form.link_url?.trim() || null,
        link_label: form.link_label?.trim() || null,
        starts_at: form.starts_at || null,
        expires_at: form.expires_at || null,
      };
      await systemAnnouncementsApi.create(payload);
      setShowModal(false);
      setForm({
        title: '',
        message: '',
        severity: 'info',
        target_tenant_id: null,
        target_role: null,
        is_active: true,
        is_dismissible: true,
        link_url: '',
        link_label: '',
        starts_at: null,
        expires_at: null,
      });
      await loadAnnouncements();
    } catch (err: any) {
      setModalError(err.message || 'Failed to publish announcement');
    } finally {
      setModalSubmitting(false);
    }
  };

  const critical = alerts.filter(a => a.severity === 'critical');
  const warning = alerts.filter(a => a.severity === 'warning');
  const info = alerts.filter(a => a.severity === 'info');

  const alertBg = (s: AlertSeverity) =>
    s === 'critical'
      ? { background: 'var(--error-bg)', borderColor: 'var(--error-border)' }
      : s === 'warning'
      ? { background: 'var(--warning-bg)', borderColor: 'var(--warning-border)' }
      : { background: 'var(--info-bg)', borderColor: 'var(--info-border)' };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alerts & Broadcasts"
        subtitle="Operational telemetry, subscription warnings, and system-wide announcements"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            {activeTab === 'announcements' && (
              <button
                onClick={() => {
                  setModalError('');
                  setShowModal(true);
                }}
                className="btn btn-primary"
              >
                <Plus size={14} /> New Broadcast
              </button>
            )}
            <button
              onClick={() => {
                if (activeTab === 'alerts') loadAlerts();
                else loadAnnouncements();
              }}
              className="btn btn-secondary"
            >
              <RefreshCw
                size={13}
                className={loading || announcementsLoading ? 'animate-spin' : ''}
              />
              Refresh
            </button>
          </div>
        }
      />

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 12, borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
        <button
          onClick={() => setActiveTab('alerts')}
          className={`btn btn-sm ${activeTab === 'alerts' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <BellRing size={14} />
          System Alerts ({alerts.length})
        </button>
        <button
          onClick={() => setActiveTab('announcements')}
          className={`btn btn-sm ${activeTab === 'announcements' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <Radio size={14} />
          Announcements & Broadcasts ({announcements.length})
        </button>
      </div>

      {activeTab === 'alerts' && (
        <div className="space-y-5">
          {/* Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            {[
              { label: 'Critical', count: critical.length, style: { background: 'var(--error-bg)', borderColor: 'var(--error-border)', color: 'var(--error-text)' } },
              { label: 'Warning',  count: warning.length,  style: { background: 'var(--warning-bg)', borderColor: 'var(--warning-border)', color: 'var(--warning-text)' } },
              { label: 'Info',     count: info.length,     style: { background: 'var(--info-bg)', borderColor: 'var(--info-border)', color: 'var(--info-text)' } },
            ].map(({ label, count, style }) => (
              <div key={label} className="panel p-5 text-center" style={style}>
                <div style={{ fontSize: 28, fontWeight: 700 }}>{count}</div>
                <div style={{ fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em', marginTop: 4 }}>{label}</div>
              </div>
            ))}
          </div>

          {error && <ErrorState compact message={error} onRetry={loadAlerts} />}

          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
              <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
            </div>
          ) : alerts.length === 0 ? (
            <div className="panel py-16 text-center">
              <CheckCircle2 size={32} style={{ color: 'var(--success-text)', margin: '0 auto 12px' }} />
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>All Clear</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>No active platform alerts.</div>
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map(alert => (
                <div key={alert.id} className="panel p-4" style={{ ...alertBg(alert.severity), display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <SeverityIcon severity={alert.severity} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-1)' }}>{alert.title}</span>
                      <span className={`badge ${alert.severity === 'critical' ? 'badge-error' : alert.severity === 'warning' ? 'badge-warning' : 'badge-info'}`}>
                        {alert.severity}
                      </span>
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--text-2)' }}>{alert.description}</p>
                    <div style={{ fontSize: 11, color: 'var(--text-4)', marginTop: 4 }}>
                      Source: {alert.source}{alert.tenant_name ? ` · ${alert.tenant_name}` : ''}
                    </div>
                  </div>
                  {alert.action_href && (
                    <Link href={alert.action_href} className="btn btn-secondary btn-sm" style={{ flexShrink: 0 }}>
                      {alert.action_label || 'View'}
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'announcements' && (
        <div className="space-y-4">
          <div className="panel p-4" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Megaphone size={20} style={{ color: 'var(--accent-primary)' }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>Emergency Broadcasts & In-App Announcements</div>
                <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                  Publish global banners across all tenants or target specific tenants & user roles. Banners sync instantly to the core monolith.
                </div>
              </div>
            </div>
            <button
              onClick={() => {
                setModalError('');
                setShowModal(true);
              }}
              className="btn btn-primary btn-sm"
            >
              <Plus size={13} /> Publish Broadcast
            </button>
          </div>

          {announcementsLoading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
              <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
            </div>
          ) : announcements.length === 0 ? (
            <div className="panel py-16 text-center">
              <Megaphone size={32} style={{ color: 'var(--text-4)', margin: '0 auto 12px' }} />
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>No Announcements Published</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>
                Broadcast maintenance schedules, critical advisories, or release notes to your tenants.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {announcements.map(announcement => (
                <div
                  key={announcement.id}
                  className="panel p-4"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    opacity: announcement.is_active ? 1 : 0.6,
                    borderLeft: `4px solid ${
                      announcement.severity === 'critical'
                        ? 'var(--error-text)'
                        : announcement.severity === 'warning' || announcement.severity === 'maintenance'
                        ? 'var(--warning-text)'
                        : 'var(--accent-primary)'
                    }`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <AnnouncementSeverityBadge severity={announcement.severity} />
                      <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-1)' }}>{announcement.title}</span>
                      {!announcement.is_active && (
                        <span className="badge badge-neutral" style={{ fontSize: 10 }}>Inactive</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        onClick={() => handleToggleAnnouncementActive(announcement)}
                        className="btn btn-secondary btn-sm"
                        title={announcement.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {announcement.is_active ? <EyeOff size={13} /> : <Eye size={13} />}
                        {announcement.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        onClick={() => setDeleteTarget(announcement)}
                        className="btn btn-secondary btn-sm"
                        style={{ color: 'var(--error-text)' }}
                        title="Delete announcement"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <p style={{ fontSize: 13, color: 'var(--text-2)', margin: 0, whiteSpace: 'pre-wrap' }}>
                    {announcement.message}
                  </p>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 11, color: 'var(--text-4)', flexWrap: 'wrap', paddingTop: 4 }}>
                    <div>
                      <strong>Target:</strong>{' '}
                      {announcement.target_tenant_id ? `Tenant #${announcement.target_tenant_id}` : 'All Tenants (Platform-Wide)'}
                      {announcement.target_role ? ` · Role: ${announcement.target_role}` : ' · All Roles'}
                    </div>
                    {announcement.link_url && (
                      <a
                        href={announcement.link_url}
                        target="_blank"
                        rel="noreferrer"
                        style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--accent-primary)' }}
                      >
                        <ExternalLink size={11} /> {announcement.link_label || announcement.link_url}
                      </a>
                    )}
                    <div>
                      {announcement.is_dismissible ? 'Dismissible' : 'Persistent (Non-dismissible)'}
                    </div>
                    <div>
                      Created: {new Date(announcement.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Broadcast Creation Modal */}
      {showModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="panel p-6"
            style={{ width: '100%', maxWidth: 540, maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Megaphone size={18} style={{ color: 'var(--accent-primary)' }} />
                <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-1)', margin: 0 }}>
                  Publish System Announcement
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="btn btn-secondary btn-sm"
              >
                ✕
              </button>
            </div>

            {modalError && <div className="mb-4"><ErrorState compact message={modalError} /></div>}

            <form onSubmit={handleCreateAnnouncement} className="space-y-4">
              <div>
                <label className="label" style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                  Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Scheduled Infrastructure Upgrade"
                  value={form.title}
                  onChange={e => setForm({ ...form, title: e.target.value })}
                  className="input w-full"
                />
              </div>

              <div>
                <label className="label" style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                  Message *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Describe the notice, impacted services, or operational guidelines..."
                  value={form.message}
                  onChange={e => setForm({ ...form, message: e.target.value })}
                  className="input w-full"
                  style={{ fontFamily: 'inherit', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="label" style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                    Severity
                  </label>
                  <select
                    value={form.severity}
                    onChange={e => setForm({ ...form, severity: e.target.value as AnnouncementSeverity })}
                    className="input w-full"
                  >
                    <option value="info">Info (Blue)</option>
                    <option value="warning">Warning (Amber)</option>
                    <option value="maintenance">Maintenance (Orange)</option>
                    <option value="critical">Critical / Emergency (Red)</option>
                  </select>
                </div>

                <div>
                  <label className="label" style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                    Target Tenant ID (Optional)
                  </label>
                  <input
                    type="number"
                    placeholder="Blank for All Tenants"
                    value={form.target_tenant_id ?? ''}
                    onChange={e =>
                      setForm({
                        ...form,
                        target_tenant_id: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="input w-full"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="label" style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                    Target Role (Optional)
                  </label>
                  <select
                    value={form.target_role ?? ''}
                    onChange={e => setForm({ ...form, target_role: e.target.value || null })}
                    className="input w-full"
                  >
                    <option value="">All Roles</option>
                    <option value="admin">Admins only</option>
                    <option value="staff">Staff only</option>
                    <option value="customer">Customers only</option>
                  </select>
                </div>

                <div>
                  <label className="label" style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                    Link Label (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Learn More"
                    value={form.link_label ?? ''}
                    onChange={e => setForm({ ...form, link_label: e.target.value })}
                    className="input w-full"
                  />
                </div>
              </div>

              <div>
                <label className="label" style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                  Link URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="https://status.yourdomain.com/incident/..."
                  value={form.link_url ?? ''}
                  onChange={e => setForm({ ...form, link_url: e.target.value })}
                  className="input w-full"
                />
              </div>

              <div style={{ display: 'flex', gap: 20, paddingTop: 6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={e => setForm({ ...form, is_active: e.target.checked })}
                  />
                  Active Immediately
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.is_dismissible}
                    onChange={e => setForm({ ...form, is_dismissible: e.target.checked })}
                  />
                  Allow Dismissal by Users
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="btn btn-secondary"
                  disabled={modalSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={modalSubmitting}
                >
                  {modalSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Megaphone size={14} />}
                  Publish Broadcast
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <ConfirmModal
          open={!!deleteTarget}
          title="Delete Announcement"
          description={`Are you sure you want to delete "${deleteTarget.title}"? This will remove the broadcast from all tenant portals immediately.`}
          confirmLabel="Delete Broadcast"
          confirmVariant="danger"
          loading={deleting}
          onConfirm={handleDeleteAnnouncement}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
