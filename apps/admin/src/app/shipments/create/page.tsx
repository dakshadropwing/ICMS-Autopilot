'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { shipmentsApi, carrierApi } from '@uniex/api-client';
import {
  Package, RefreshCw, AlertCircle, ArrowLeft, ArrowRight, CheckCircle, MapPin, User, Truck
} from 'lucide-react';
import Link from 'next/link';

type Step = 'sender' | 'recipient' | 'details' | 'carrier' | 'confirm';

export default function CreateShipmentPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();

  const [step, setStep] = useState<Step>('sender');
  const [isSubmitting, setIsSubmitting] = useState(false);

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

  // Shipment details
  const [weight, setWeight] = useState('');
  const [pieces, setPieces] = useState('1');
  const [declaredValue, setDeclaredValue] = useState('');
  const [description, setDescription] = useState('');

  // Carrier selection
  const [carriers, setCarriers] = useState<any[]>([]);
  const [selectedCarrier, setSelectedCarrier] = useState('');
  const [carrierLoading, setCarrierLoading] = useState(false);

  const [error, setError] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') {
      router.replace('/login');
      return;
    }
    if (!tenant) return;
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadCarriers = async () => {
    setCarrierLoading(true);
    try {
      const data = await carrierApi.getRegistry();
      setCarriers(data);
    } catch (err) {
      console.error('Failed to load carriers:', err);
      setError('Failed to load carrier options');
    } finally {
      setCarrierLoading(false);
    }
  };

  const handleStepChange = (newStep: Step, validate = true) => {
    if (validate) {
      if (step === 'sender' && (!senderName || !senderPhone || !senderAddress)) {
        setError('Please fill all sender details');
        return;
      }
      if (step === 'recipient' && (!recipientName || !recipientPhone || !recipientAddress)) {
        setError('Please fill all recipient details');
        return;
      }
      if (step === 'details' && (!weight || !declaredValue)) {
        setError('Please fill all shipment details');
        return;
      }
      if (step === 'carrier' && !selectedCarrier) {
        setError('Please select a carrier');
        return;
      }
    }

    setError('');
    setStep(newStep);

    if (newStep === 'carrier' && carriers.length === 0) {
      loadCarriers();
    }
  };

  const handleSubmit = async () => {
    if (!recipientName || !selectedCarrier) {
      setError('Please complete all steps');
      return;
    }

    setIsSubmitting(true);
    try {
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
        carrier_code: selectedCarrier,
      };

      const result = await shipmentsApi.create(shipmentData);
      router.push(`/shipments/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shipment');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-accent" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link
          href="/shipments"
          className="p-2 hover:bg-muted/30 rounded-lg transition-colors"
        >
          <ArrowLeft className="w-6 h-6 text-foreground" />
        </Link>
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Package className="w-7 h-7 text-accent" />
            Create Shipment
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Book a new shipment in steps</p>
        </div>
      </div>

      {/* Progress Steps */}
      <div className="flex items-center justify-between">
        {(['sender', 'recipient', 'details', 'carrier', 'confirm'] as const).map((s, idx) => (
          <div key={s} className="flex items-center flex-1">
            <button
              onClick={() => handleStepChange(s, false)}
              className={`w-10 h-10 rounded-full font-bold flex items-center justify-center transition-all ${
                step === s || (step > s)
                  ? 'bg-accent text-white'
                  : 'bg-muted/30 text-muted-foreground border border-border'
              }`}
            >
              {step > s ? <CheckCircle className="w-5 h-5" /> : idx + 1}
            </button>
            {idx < 4 && (
              <div
                className={`flex-1 h-1 mx-2 transition-all ${
                  step > s ? 'bg-accent' : 'bg-muted/30'
                }`}
              />
            )}
          </div>
        ))}
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-lg">
          <p className="text-sm text-rose-700 font-medium">{error}</p>
        </div>
      )}

      {/* Step Content */}
      <div className="p-6 rounded-lg border border-border bg-card">
        {step === 'sender' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <User className="w-5 h-5 text-accent" />
              Sender Information
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Full Name"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
              />
              <input
                type="tel"
                value={senderPhone}
                onChange={(e) => setSenderPhone(e.target.value)}
                placeholder="Phone Number"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
              />
              <input
                type="email"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="Email (optional)"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors md:col-span-2"
              />
              <textarea
                value={senderAddress}
                onChange={(e) => setSenderAddress(e.target.value)}
                placeholder="Full Address"
                rows={3}
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors md:col-span-2"
              />
            </div>
          </div>
        )}

        {step === 'recipient' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <MapPin className="w-5 h-5 text-accent" />
              Recipient Information
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Full Name"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
              />
              <input
                type="tel"
                value={recipientPhone}
                onChange={(e) => setRecipientPhone(e.target.value)}
                placeholder="Phone Number"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
              />
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="Email (optional)"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors md:col-span-2"
              />
              <textarea
                value={recipientAddress}
                onChange={(e) => setRecipientAddress(e.target.value)}
                placeholder="Full Address"
                rows={3}
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors md:col-span-2"
              />
            </div>
          </div>
        )}

        {step === 'details' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Package className="w-5 h-5 text-accent" />
              Shipment Details
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input
                type="number"
                step="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="Weight (kg)"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
              />
              <input
                type="number"
                value={pieces}
                onChange={(e) => setPieces(e.target.value)}
                placeholder="Number of Pieces"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
              />
              <input
                type="number"
                step="0.01"
                value={declaredValue}
                onChange={(e) => setDeclaredValue(e.target.value)}
                placeholder="Declared Value (₹)"
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
              />
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contents Description"
                rows={3}
                className="px-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors md:col-span-2"
              />
            </div>
          </div>
        )}

        {step === 'carrier' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Truck className="w-5 h-5 text-accent" />
              Select Carrier
            </h2>
            {carrierLoading ? (
              <div className="text-center py-8">
                <RefreshCw className="w-8 h-8 text-accent animate-spin mx-auto" />
              </div>
            ) : carriers.length === 0 ? (
              <p className="text-muted-foreground">No carriers available</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {carriers.map((carrier) => (
                  <button
                    key={carrier.code}
                    onClick={() => setSelectedCarrier(carrier.code)}
                    className={`p-4 rounded-lg border-2 text-left transition-all ${
                      selectedCarrier === carrier.code
                        ? 'border-accent bg-accent/5'
                        : 'border-border hover:border-accent/50'
                    }`}
                  >
                    <p className="font-bold text-foreground">{carrier.name}</p>
                    <p className="text-xs text-muted-foreground mt-1">{carrier.category}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 'confirm' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-foreground">Confirm Details</h2>
            <div className="space-y-4 text-sm">
              <div>
                <p className="text-muted-foreground font-bold">From</p>
                <p className="text-foreground">{senderName} - {senderAddress}</p>
              </div>
              <div>
                <p className="text-muted-foreground font-bold">To</p>
                <p className="text-foreground">{recipientName} - {recipientAddress}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-muted-foreground font-bold">Weight</p>
                  <p className="text-foreground">{weight} kg</p>
                </div>
                <div>
                  <p className="text-muted-foreground font-bold">Value</p>
                  <p className="text-foreground">₹{declaredValue}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Navigation Buttons */}
      <div className="flex gap-2 justify-end">
        {step !== 'sender' && (
          <button
            onClick={() => {
              const steps: Step[] = ['sender', 'recipient', 'details', 'carrier', 'confirm'];
              const currentIdx = steps.indexOf(step);
              if (currentIdx > 0) {
                setStep(steps[currentIdx - 1]);
                setError('');
              }
            }}
            className="px-4 py-2 rounded-lg bg-muted/30 hover:bg-muted/50 text-foreground border border-border font-bold text-sm transition-all flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        )}

        {step !== 'confirm' && (
          <button
            onClick={() => {
              const steps: Step[] = ['sender', 'recipient', 'details', 'carrier', 'confirm'];
              const currentIdx = steps.indexOf(step);
              if (currentIdx < steps.length - 1) {
                handleStepChange(steps[currentIdx + 1]);
              }
            }}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-accent to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white font-bold text-sm transition-all flex items-center gap-2"
          >
            Next
            <ArrowRight className="w-4 h-4" />
          </button>
        )}

        {step === 'confirm' && (
          <button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-accent to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white font-bold text-sm transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {isSubmitting ? 'Creating...' : 'Create Shipment'}
          </button>
        )}
      </div>

      {/* Info */}
      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">
          Fill all fields to create a shipment. You can edit details after booking if needed.
        </p>
      </div>
    </div>
  );
}
