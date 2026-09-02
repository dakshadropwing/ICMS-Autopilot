'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { Package, RefreshCw, ArrowLeft, User, MapPin } from 'lucide-react';
import Link from 'next/link';

export default function CreateShipmentPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Sender info
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [senderAddress, setSenderAddress] = useState('');

  // Recipient info
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientAddress, setRecipientAddress] = useState('');

  // Details
  const [weight, setWeight] = useState('');
  const [pieces, setPieces] = useState('1');
  const [declaredValue, setDeclaredValue] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) {
      router.replace('/login');
    }
  }, [loading, isLoggedIn, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderName || !senderPhone || !senderAddress || !recipientName || !recipientPhone || !recipientAddress || !weight || !declaredValue) {
      setError('Please fill all required fields');
      return;
    }

    setIsSubmitting(true);
    try {
      const { shipmentsApi } = await import('@uniex/api-client');
      const shipmentData = {
        sender_name: senderName,
        sender_phone: senderPhone,
        sender_email: senderEmail,
        origin_address: senderAddress,
        recipient_name: recipientName,
        recipient_phone: recipientPhone,
        recipient_email: recipientEmail,
        destination_address: recipientAddress,
        weight_kg: parseFloat(weight),
        pieces: parseInt(pieces),
        declared_value: parseFloat(declaredValue),
        description,
      };

      const result = await shipmentsApi.create(shipmentData as any);
      router.push(`/shipments/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shipment');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/shipments" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><Package className="w-5 h-5 text-accent" />Create Shipment</h1>
      </header>

      <div className="max-w-3xl mx-auto p-6">
        {error && (
          <div className="p-4 mb-6 bg-rose-500/10 border border-rose-500/30 rounded-lg">
            <p className="text-sm text-rose-700 font-medium">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="p-6 rounded-2xl border border-border bg-card space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2"><User className="w-5 h-5 text-accent" />Sender Details</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input type="text" value={senderName} onChange={e => setSenderName(e.target.value)} placeholder="Full Name" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input type="tel" value={senderPhone} onChange={e => setSenderPhone(e.target.value)} placeholder="Phone" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input type="email" value={senderEmail} onChange={e => setSenderEmail(e.target.value)} placeholder="Email (optional)" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent md:col-span-2" />
              <textarea value={senderAddress} onChange={e => setSenderAddress(e.target.value)} placeholder="Full Address" rows={2} className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent md:col-span-2" />
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-border bg-card space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2"><MapPin className="w-5 h-5 text-accent" />Recipient Details</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input type="text" value={recipientName} onChange={e => setRecipientName(e.target.value)} placeholder="Full Name" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input type="tel" value={recipientPhone} onChange={e => setRecipientPhone(e.target.value)} placeholder="Phone" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input type="email" value={recipientEmail} onChange={e => setRecipientEmail(e.target.value)} placeholder="Email (optional)" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent md:col-span-2" />
              <textarea value={recipientAddress} onChange={e => setRecipientAddress(e.target.value)} placeholder="Full Address" rows={2} className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent md:col-span-2" />
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-border bg-card space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2"><Package className="w-5 h-5 text-accent" />Shipment Details</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input type="number" step="0.1" value={weight} onChange={e => setWeight(e.target.value)} placeholder="Weight (kg)" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input type="number" value={pieces} onChange={e => setPieces(e.target.value)} placeholder="Pieces" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input type="number" step="0.01" value={declaredValue} onChange={e => setDeclaredValue(e.target.value)} placeholder="Declared Value (₹)" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent" />
              <input type="text" value={description} onChange={e => setDescription(e.target.value)} placeholder="Description" className="p-3 rounded-xl border bg-input text-foreground focus:ring-2 focus:ring-accent md:col-span-2" />
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button type="submit" disabled={isSubmitting} className="px-8 py-3 rounded-xl bg-accent hover:bg-accent/90 text-white font-bold transition-all disabled:opacity-50">
              {isSubmitting ? 'Creating...' : 'Create Shipment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
