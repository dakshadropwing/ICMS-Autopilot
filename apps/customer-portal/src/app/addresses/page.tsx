'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MapPin, ArrowLeft, RefreshCw, Plus, Trash2, Home, Briefcase } from 'lucide-react';
import { addressesApi } from '@uniex/api-client';

export default function AddressBookPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();
  const [addresses, setAddresses] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  // New address state
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState('home');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) { router.replace('/login'); return; }
    if (!loading && isLoggedIn) load();
  }, [loading, isLoggedIn, router]);

  const load = async () => {
    setDataLoading(true);
    try {
      const data = await addressesApi.list();
      setAddresses(data);
    } catch { /* silent */ } finally { setDataLoading(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this address?')) return;
    try {
      await addressesApi.delete(id);
      setAddresses(prev => prev.filter(a => a.id !== id));
    } catch { alert('Failed to delete address'); }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !phone || !line1 || !city || !state || !pincode) {
      setError('Please fill all required fields'); return;
    }
    setSaving(true); setError('');
    try {
      const addr = await addressesApi.create({
        name, phone, type, address_line1: line1, city, state, postal_code: pincode, country: 'India'
      });
      setAddresses([...addresses, addr]);
      setShowForm(false);
      // Reset
      setName(''); setPhone(''); setLine1(''); setCity(''); setState(''); setPincode('');
    } catch {
      setError('Failed to save address');
    } finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><MapPin className="w-5 h-5 text-accent" />Address Book</h1>
        {!showForm && (
          <button onClick={() => setShowForm(true)} className="ml-auto flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-xl text-sm font-bold shadow-sm hover:bg-accent/90 transition-all">
            <Plus className="w-4 h-4" />New Address
          </button>
        )}
      </header>

      <div className="max-w-4xl mx-auto p-6 space-y-6">
        {showForm && (
          <form onSubmit={handleSave} className="bg-card border border-border rounded-2xl p-6 space-y-4 shadow-sm animate-in fade-in slide-in-from-top-4">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-foreground">Add New Address</h2>
              <button type="button" onClick={() => setShowForm(false)} className="text-sm font-bold text-muted-foreground hover:text-foreground">Cancel</button>
            </div>
            
            {error && <p className="text-sm font-medium p-3 rounded-xl bg-rose-50 text-rose-700">{error}</p>}
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Contact Name" className="px-4 py-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Phone Number" type="tel" className="px-4 py-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input value={line1} onChange={e => setLine1(e.target.value)} placeholder="Address Line 1" className="px-4 py-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent md:col-span-2" />
              <input value={city} onChange={e => setCity(e.target.value)} placeholder="City" className="px-4 py-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input value={state} onChange={e => setState(e.target.value)} placeholder="State" className="px-4 py-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input value={pincode} onChange={e => setPincode(e.target.value)} placeholder="PIN Code" className="px-4 py-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              
              <div className="flex items-center gap-2">
                {['home', 'work', 'other'].map(t => (
                  <button key={t} type="button" onClick={() => setType(t)}
                    className={`flex-1 py-3 rounded-xl border text-sm font-bold capitalize transition-all ${type === t ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground'}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" disabled={saving} className="w-full py-3 bg-accent text-white font-bold rounded-xl disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Address'}
            </button>
          </form>
        )}

        {dataLoading && !showForm ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[...Array(4)].map((_, i) => <div key={i} className="h-32 bg-muted/30 rounded-2xl animate-pulse" />)}
          </div>
        ) : addresses.length === 0 && !showForm ? (
          <div className="text-center py-16 bg-card border border-border rounded-2xl">
            <MapPin className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No saved addresses</p>
            <button onClick={() => setShowForm(true)} className="mt-4 text-accent font-bold text-sm">Add your first address</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map(a => (
              <div key={a.id} className="bg-card border border-border rounded-2xl p-5 relative group">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2 mb-2">
                    {a.type === 'home' ? <Home className="w-4 h-4 text-muted-foreground" /> : <Briefcase className="w-4 h-4 text-muted-foreground" />}
                    <span className="text-xs font-bold text-muted-foreground uppercase">{a.type}</span>
                    {a.is_default && <span className="text-[10px] px-2 py-0.5 bg-accent/10 text-accent rounded-full font-bold ml-2">DEFAULT</span>}
                  </div>
                  <button onClick={() => handleDelete(a.id)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg opacity-0 group-hover:opacity-100 transition-all">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="font-bold text-foreground text-lg">{a.name}</p>
                <p className="text-sm text-muted-foreground mt-1">{a.address_line1}, {a.address_line2}</p>
                <p className="text-sm text-muted-foreground">{a.city}, {a.state} {a.postal_code}</p>
                <p className="text-sm font-medium text-foreground mt-2">📞 {a.phone}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
