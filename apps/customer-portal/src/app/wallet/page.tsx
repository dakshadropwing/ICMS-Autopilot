'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Wallet, ArrowLeft, RefreshCw, Plus, TrendingUp, TrendingDown } from 'lucide-react';

export default function WalletPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();
  const [balance, setBalance] = useState<any>(null);
  const [txns, setTxns] = useState<any[]>([]);
  const [amount, setAmount] = useState('');
  const [topping, setTopping] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) { router.replace('/login'); return; }
    if (!loading && isLoggedIn) load();
  }, [loading, isLoggedIn]);

  const load = async () => {
    try {
      const { walletApi } = await import('@uniex/api-client');
      const [bal, transactions] = await Promise.all([walletApi.getBalance(), walletApi.getTransactions()]);
      setBalance(bal); setTxns(transactions);
    } catch { } finally { setDataLoading(false); }
  };

  const topup = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    setTopping(true); setMessage('');
    try {
      const { walletApi } = await import('@uniex/api-client');
      await walletApi.topup({ amount: amt });
      setMessage(`₹${amt.toLocaleString()} added successfully!`);
      setAmount('');
      load();
    } catch (err) {
      setMessage('Top-up failed. Please try again.');
    } finally { setTopping(false); }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><Wallet className="w-5 h-5 text-accent" />My Wallet</h1>
      </header>

      <div className="max-w-2xl mx-auto p-6 space-y-5">
        {dataLoading ? (
          <div className="space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="h-24 bg-muted/30 rounded-2xl animate-pulse" />)}</div>
        ) : (
          <>
            <div className="bg-gradient-to-br from-accent to-sky-600 text-white rounded-2xl p-6">
              <p className="text-sky-100 text-sm font-bold">AVAILABLE BALANCE</p>
              <p className="text-4xl font-black mt-2">₹{Number(balance?.available_balance || 0).toLocaleString()}</p>
              <p className="text-sky-100 text-xs mt-2">Ledger balance: ₹{Number(balance?.ledger_balance || 0).toLocaleString()}</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                <p className="text-xs text-emerald-700 font-bold">TOTAL CREDITED</p>
                <p className="text-2xl font-black text-emerald-700 mt-2">
                  ₹{txns.filter(t => t.type === 'credit').reduce((s: number, t: any) => s + Number(t.amount), 0).toLocaleString()}
                </p>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4">
                <p className="text-xs text-rose-700 font-bold">TOTAL DEBITED</p>
                <p className="text-2xl font-black text-rose-700 mt-2">
                  ₹{txns.filter(t => t.type === 'debit').reduce((s: number, t: any) => s + Number(t.amount), 0).toLocaleString()}
                </p>
              </div>
            </div>

            <form onSubmit={topup} className="bg-card border border-border rounded-2xl p-6 space-y-4">
              <h2 className="font-black text-foreground">Add Money</h2>
              {message && <p className={`text-sm font-medium ${message.includes('failed') ? 'text-rose-600' : 'text-emerald-600'}`}>{message}</p>}
              <div className="flex gap-3">
                <div className="flex-1 relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground font-bold">₹</span>
                  <input type="number" min="1" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Enter amount"
                    className="w-full pl-8 pr-4 py-3 rounded-xl border border-border bg-input text-foreground focus:ring-2 focus:ring-accent" />
                </div>
                <button type="submit" disabled={topping || !amount} className="px-6 py-3 bg-accent hover:bg-accent-dark text-white font-bold rounded-xl disabled:opacity-50 flex items-center gap-2">
                  <Plus className="w-4 h-4" />{topping ? 'Adding…' : 'Add'}
                </button>
              </div>
              <div className="flex gap-2">
                {[500, 1000, 2000, 5000].map(p => (
                  <button key={p} type="button" onClick={() => setAmount(String(p))} className="px-3 py-1.5 border border-border rounded-lg text-sm font-bold text-muted-foreground hover:border-accent hover:text-accent transition-all">₹{p}</button>
                ))}
              </div>
            </form>

            {txns.length > 0 && (
              <div className="bg-card border border-border rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-border">
                  <h2 className="font-black text-foreground">Transaction History</h2>
                </div>
                <div className="divide-y divide-border">
                  {txns.map((t: any, i: number) => (
                    <div key={i} className="flex items-center justify-between px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${t.type === 'credit' ? 'bg-emerald-50' : 'bg-rose-50'}`}>
                          {t.type === 'credit' ? <TrendingUp className="w-4 h-4 text-emerald-600" /> : <TrendingDown className="w-4 h-4 text-rose-600" />}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-foreground">{t.description || t.type}</p>
                          <p className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</p>
                        </div>
                      </div>
                      <p className={`font-black ${t.type === 'credit' ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {t.type === 'credit' ? '+' : '-'}₹{Number(t.amount).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
