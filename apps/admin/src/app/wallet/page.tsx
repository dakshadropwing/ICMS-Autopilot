'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { walletApi } from '@uniex/api-client';
import { Wallet, RefreshCw, AlertCircle, Plus, ArrowUpRight, ArrowDownLeft, TrendingUp } from 'lucide-react';

export default function WalletPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [balance, setBalance] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [topupAmount, setTopupAmount] = useState('');
  const [topupLoading, setTopupLoading] = useState(false);
  const [showTopup, setShowTopup] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
    if (!tenant) return;
    loadData();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadData = async () => {
    setDataLoading(true);
    try {
      const [bal, txns] = await Promise.all([
        walletApi.getBalance(),
        walletApi.getTransactions(),
      ]);
      setBalance(bal);
      setTransactions(txns || []);
    } catch (err) {
      console.error('Failed to load wallet:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const handleTopup = async () => {
    if (!topupAmount || parseFloat(topupAmount) <= 0) return;
    setTopupLoading(true);
    try {
      await walletApi.topup({ amount: parseFloat(topupAmount) });
      setMessage('Topup successful!');
      setShowTopup(false);
      setTopupAmount('');
      loadData();
    } catch (err) {
      setMessage(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setTopupLoading(false);
    }
  };

  const txnIcon = (type: string) => {
    switch (type) {
      case 'credit': return <ArrowDownLeft className="w-4 h-4 text-emerald-500" />;
      case 'debit': return <ArrowUpRight className="w-4 h-4 text-rose-500" />;
      default: return <TrendingUp className="w-4 h-4 text-accent" />;
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Wallet className="w-7 h-7 text-accent" />
            Customer Wallet
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage wallet balance and transactions</p>
        </div>
        <div className="flex gap-2">
          <button onClick={loadData} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
            <RefreshCw className="w-4 h-4 inline mr-2" />Refresh
          </button>
          <button onClick={() => setShowTopup(!showTopup)} className="px-4 py-2 bg-gradient-to-r from-accent to-blue-600 text-white rounded-lg text-sm font-bold flex items-center gap-2">
            <Plus className="w-4 h-4" />Topup
          </button>
        </div>
      </div>

      {message && (
        <div className={`p-4 rounded-lg border ${message.startsWith('Error') ? 'bg-rose-500/10 border-rose-500/30 text-rose-700' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'}`}>
          <p className="text-sm font-medium">{message}</p>
        </div>
      )}

      {showTopup && (
        <div className="p-6 rounded-lg border border-border bg-card">
          <h3 className="font-bold text-foreground mb-4">Add Funds</h3>
          <div className="flex gap-3">
            <input type="number" step="0.01" value={topupAmount} onChange={(e) => setTopupAmount(e.target.value)} placeholder="Amount (₹)" className="flex-1 px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent" />
            <button onClick={handleTopup} disabled={topupLoading || !topupAmount} className="px-6 py-2 bg-accent text-white rounded-lg font-bold text-sm disabled:opacity-50">
              {topupLoading ? 'Processing...' : 'Add ₹' + (topupAmount || '0')}
            </button>
            <button onClick={() => { setShowTopup(false); setTopupAmount(''); }} className="px-4 py-2 border border-border rounded-lg text-sm font-bold text-muted-foreground hover:text-foreground">Cancel</button>
          </div>
        </div>
      )}

      {dataLoading ? (
        <div className="space-y-4">{[...Array(3)].map((_, i) => <div key={i} className="h-24 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : (
        <>
          {balance && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-6 rounded-xl border-2 border-accent bg-accent/5">
                <p className="text-xs text-muted-foreground font-bold uppercase">Available Balance</p>
                <p className="text-4xl font-black text-accent mt-2">₹{balance.available_balance || 0}</p>
              </div>
              <div className="p-6 rounded-lg border border-border bg-card">
                <p className="text-xs text-muted-foreground font-bold uppercase">Total Credited</p>
                <p className="text-2xl font-black text-emerald-500 mt-2">₹{balance.total_credited || 0}</p>
              </div>
              <div className="p-6 rounded-lg border border-border bg-card">
                <p className="text-xs text-muted-foreground font-bold uppercase">Total Debited</p>
                <p className="text-2xl font-black text-rose-500 mt-2">₹{balance.total_debited || 0}</p>
              </div>
            </div>
          )}

          <div className="p-6 rounded-lg border border-border bg-card">
            <h2 className="font-bold text-foreground mb-4">Transaction History</h2>
            {transactions.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-8">No transactions yet</p>
            ) : (
              <div className="space-y-2">
                {transactions.map((txn) => (
                  <div key={txn.id} className="flex items-center justify-between p-3 rounded-lg hover:bg-muted/20 transition-colors">
                    <div className="flex items-center gap-3">
                      {txnIcon(txn.type)}
                      <div>
                        <p className="text-sm font-bold text-foreground">{txn.description || txn.type}</p>
                        <p className="text-xs text-muted-foreground">{new Date(txn.created_at).toLocaleString()}</p>
                      </div>
                    </div>
                    <p className={`font-black ${txn.type === 'credit' ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {txn.type === 'credit' ? '+' : '-'}₹{txn.amount}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Wallet funds can be used to pay for shipments. Topup via payment gateway or bank transfer.</p>
      </div>
    </div>
  );
}
