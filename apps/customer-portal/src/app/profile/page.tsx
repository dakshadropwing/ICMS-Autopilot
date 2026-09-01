'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { User, ArrowLeft, RefreshCw, Save, LogOut, Eye, EyeOff } from 'lucide-react';

export default function ProfilePage() {
  const { user, isLoggedIn, loading, logout } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) { router.replace('/login'); return; }
    if (user) { setName(user.name || ''); setPhone((user as any).phone || ''); }
  }, [loading, isLoggedIn, user]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setMessage('');
    try {
      const { adminApi } = await import('@uniex/api-client');
      await adminApi.updateProfile({ name, phone });
      setMessage('Profile updated successfully!');
    } catch { setMessage('Failed to update profile.'); } finally { setSaving(false); }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPw || !newPw) return;
    setSaving(true); setMessage('');
    try {
      const { authApi } = await import('@uniex/api-client');
      await authApi.changePassword({ current_password: currentPw, new_password: newPw });
      setMessage('Password changed! Please sign in again.');
      setTimeout(() => { logout(); router.replace('/login'); }, 2000);
    } catch { setMessage('Failed to change password. Check current password.'); } finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><User className="w-5 h-5 text-accent" />My Profile</h1>
        <button onClick={() => { logout(); router.replace('/login'); }} className="ml-auto flex items-center gap-2 px-4 py-2 border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-xl text-sm font-bold transition-all">
          <LogOut className="w-4 h-4" />Sign Out
        </button>
      </header>

      <div className="max-w-xl mx-auto p-6 space-y-5">
        <div className="bg-card border border-border rounded-2xl p-6 flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-accent/10 flex items-center justify-center text-2xl font-black text-accent">
            {user?.name?.charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="font-black text-foreground text-lg">{user?.name}</p>
            <p className="text-muted-foreground text-sm">{user?.email}</p>
            <span className="inline-block mt-1 px-2 py-0.5 bg-sky-50 text-sky-700 text-xs font-bold rounded-full">Customer</span>
          </div>
        </div>

        {message && <p className={`text-sm font-medium p-3 rounded-xl ${message.includes('Failed') || message.includes('failed') ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>{message}</p>}

        <form onSubmit={saveProfile} className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <h2 className="font-black text-foreground">Personal Information</h2>
          <div>
            <label className="block text-sm font-bold text-foreground mb-2">Full Name</label>
            <input value={name} onChange={e => setName(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-input text-foreground focus:ring-2 focus:ring-accent" />
          </div>
          <div>
            <label className="block text-sm font-bold text-foreground mb-2">Email</label>
            <input value={user?.email || ''} disabled className="w-full px-4 py-3 rounded-xl border border-border bg-muted text-muted-foreground cursor-not-allowed" />
          </div>
          <div>
            <label className="block text-sm font-bold text-foreground mb-2">Phone</label>
            <input value={phone} onChange={e => setPhone(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-border bg-input text-foreground focus:ring-2 focus:ring-accent" />
          </div>
          <button type="submit" disabled={saving} className="flex items-center gap-2 px-5 py-2.5 bg-accent text-white font-bold rounded-xl disabled:opacity-50">
            <Save className="w-4 h-4" />{saving ? 'Saving…' : 'Save Changes'}
          </button>
        </form>

        <form onSubmit={changePassword} className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <h2 className="font-black text-foreground">Change Password</h2>
          {['Current Password', 'New Password'].map((lbl, idx) => (
            <div key={lbl}>
              <label className="block text-sm font-bold text-foreground mb-2">{lbl}</label>
              <div className="relative">
                <input type={showPw ? 'text' : 'password'} value={idx === 0 ? currentPw : newPw}
                  onChange={e => idx === 0 ? setCurrentPw(e.target.value) : setNewPw(e.target.value)}
                  className="w-full px-4 py-3 pr-12 rounded-xl border border-border bg-input text-foreground focus:ring-2 focus:ring-accent" />
                {idx === 1 && (
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                    {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                )}
              </div>
            </div>
          ))}
          <button type="submit" disabled={saving || !currentPw || !newPw} className="px-5 py-2.5 border border-border text-foreground font-bold rounded-xl disabled:opacity-50 hover:border-accent hover:text-accent transition-all">
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
