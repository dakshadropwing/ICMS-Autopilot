'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { Settings, RefreshCw, AlertCircle, Plus, Trash2, Edit2, Shield, Bell, Key } from 'lucide-react';

const ROLES = ['admin','finance','operations','support'];

export default function SettingsPage() {
  const { user, loading, isLoggedIn, refreshUser } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [tab, setTab] = useState<'users'|'notifications'|'security'>('users');
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('operations');
  const [inviting, setInviting] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
    if (user?.role !== 'admin') { router.replace('/'); return; }
    if (!tenant) return;
    loadTeam();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadTeam = async () => {
    setDataLoading(true);
    try {
      const { adminApi } = await import('@uniex/api-client');
      const data = await adminApi.getTeamMembers();
      setTeamMembers(data || []);
    } catch (err) {
      console.error('Failed to load team:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const inviteMember = async () => {
    if (!inviteEmail || !inviteRole) return;
    setInviting(true);
    try {
      const { adminApi } = await import('@uniex/api-client');
      await adminApi.inviteTeamMember({ email: inviteEmail, role: inviteRole });
      setMessage('Invitation sent!');
      setShowInvite(false);
      setInviteEmail('');
      loadTeam();
    } catch (err) {
      setMessage(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setInviting(false);
    }
  };

  const roleBg = (role: string) => {
    switch (role) {
      case 'admin':      return 'bg-accent/10 text-accent';
      case 'finance':    return 'bg-emerald-500/10 text-emerald-700';
      case 'operations': return 'bg-amber-500/10 text-amber-700';
      case 'support':    return 'bg-blue-500/10 text-blue-700';
      default:           return 'bg-gray-500/10 text-gray-700';
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  }

  if (user?.role !== 'admin') return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
          <Settings className="w-7 h-7 text-accent" />
          Admin Settings
        </h1>
        <p className="text-muted-foreground text-xs mt-1">Manage team, notifications, and security</p>
      </div>

      <div className="flex gap-2">
        {(['users','notifications','security'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${tab === t ? 'bg-accent text-white' : 'bg-muted/30 text-muted-foreground border border-border hover:text-foreground'}`}>
            {t === 'users' && <Shield className="w-4 h-4" />}
            {t === 'notifications' && <Bell className="w-4 h-4" />}
            {t === 'security' && <Key className="w-4 h-4" />}
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {message && (
        <div className={`p-4 rounded-lg border ${message.startsWith('Error') ? 'bg-rose-500/10 border-rose-500/30 text-rose-700' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'}`}>
          <p className="text-sm font-medium">{message}</p>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-foreground">Team Members</h2>
            <button onClick={() => setShowInvite(!showInvite)} className="px-4 py-2 bg-gradient-to-r from-accent to-blue-600 text-white rounded-lg text-sm font-bold flex items-center gap-2">
              <Plus className="w-4 h-4" />Invite Member
            </button>
          </div>

          {showInvite && (
            <div className="p-5 rounded-lg border border-accent/30 bg-accent/5">
              <h3 className="font-bold text-foreground mb-4">Invite New Member</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="Email address" className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent md:col-span-2" />
                <select value={inviteRole} onChange={e => setInviteRole(e.target.value)} className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground focus:ring-2 focus:ring-accent">
                  {ROLES.map(r => <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>)}
                </select>
              </div>
              <div className="flex gap-2 mt-3">
                <button onClick={inviteMember} disabled={inviting || !inviteEmail} className="px-4 py-2 bg-accent text-white rounded-lg text-sm font-bold disabled:opacity-50">{inviting ? 'Sending…' : 'Send Invite'}</button>
                <button onClick={() => { setShowInvite(false); setInviteEmail(''); }} className="px-4 py-2 border border-border rounded-lg text-sm font-bold text-muted-foreground">Cancel</button>
              </div>
            </div>
          )}

          {dataLoading ? (
            <div className="space-y-3">{[...Array(4)].map((_, i) => <div key={i} className="h-16 bg-muted/20 rounded-lg animate-pulse" />)}</div>
          ) : (
            <div className="space-y-2">
              {/* Current user */}
              <div className="p-4 rounded-lg border-2 border-accent/30 bg-accent/5 flex items-center justify-between">
                <div>
                  <p className="font-bold text-foreground">{user?.name} <span className="text-xs text-accent">(You)</span></p>
                  <p className="text-xs text-muted-foreground">{user?.email}</p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${roleBg(user?.role || '')}`}>{user?.role}</span>
              </div>
              {teamMembers.map(member => (
                <div key={member.id} className="p-4 rounded-lg border border-border bg-card flex items-center justify-between hover:border-accent/30 transition-all">
                  <div>
                    <p className="font-bold text-foreground">{member.name}</p>
                    <p className="text-xs text-muted-foreground">{member.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${roleBg(member.role)}`}>{member.role}</span>
                    <button className="p-2 text-muted-foreground hover:text-accent hover:bg-accent/10 rounded-lg"><Edit2 className="w-4 h-4" /></button>
                    <button className="p-2 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="p-6 rounded-lg border border-border bg-card space-y-4">
          <h2 className="font-bold text-foreground">Notification Preferences</h2>
          {[
            { label: 'New shipment booked', desc: 'Alert when a customer books a new shipment' },
            { label: 'Delivery failed', desc: 'Alert when a delivery attempt fails' },
            { label: 'KYC submitted', desc: 'Alert when a customer submits KYC documents' },
            { label: 'Support ticket opened', desc: 'Alert when a new support ticket is raised' },
            { label: 'Low wallet balance', desc: 'Alert when customer wallet balance drops below threshold' },
          ].map(pref => (
            <div key={pref.label} className="flex items-center justify-between py-3 border-b border-border last:border-0">
              <div>
                <p className="text-sm font-bold text-foreground">{pref.label}</p>
                <p className="text-xs text-muted-foreground">{pref.desc}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" defaultChecked className="sr-only peer" />
                <div className="w-10 h-6 bg-muted rounded-full peer peer-checked:bg-accent after:content-[''] after:absolute after:top-1 after:left-1 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
              </label>
            </div>
          ))}
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-4">
          <div className="p-6 rounded-lg border border-border bg-card">
            <h2 className="font-bold text-foreground mb-4">API Access</h2>
            <div className="p-4 rounded-lg bg-muted/30 border border-border">
              <p className="text-xs text-muted-foreground font-bold uppercase mb-2">API Key</p>
              <p className="font-mono text-sm text-foreground">••••••••••••••••••••••••••••••••</p>
              <div className="flex gap-2 mt-3">
                <button className="px-3 py-1.5 text-xs border border-border rounded-lg text-muted-foreground hover:text-foreground">Reveal</button>
                <button className="px-3 py-1.5 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-700 rounded-lg">Regenerate</button>
              </div>
            </div>
          </div>
          <div className="p-6 rounded-lg border border-border bg-card">
            <h2 className="font-bold text-foreground mb-4">Change Password</h2>
            <div className="space-y-3 max-w-md">
              <input type="password" placeholder="Current password" className="w-full px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent" />
              <input type="password" placeholder="New password" className="w-full px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent" />
              <input type="password" placeholder="Confirm new password" className="w-full px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent" />
              <button className="px-4 py-2 bg-accent text-white rounded-lg text-sm font-bold">Update Password</button>
            </div>
          </div>
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Only admin role can access Settings. Manage team permissions carefully to maintain data security.</p>
      </div>
    </div>
  );
}
