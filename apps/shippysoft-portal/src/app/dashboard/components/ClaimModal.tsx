'use client';

import React, { useState } from 'react';
import { claimsApi, type ClaimItem } from '@/lib/api';
import { ShieldAlert, AlertTriangle, CheckCircle2, XCircle, RefreshCw, Plus, Trash2 } from 'lucide-react';
import { errorMessage } from '@/lib/errorMessage';

interface ClaimModalProps {
  shipmentId: number;
  bookingNumber: string;
  onClose: () => void;
  onSuccess: (claim: ClaimItem) => void;
}

export default function ClaimModal({
  shipmentId,
  bookingNumber,
  onClose,
  onSuccess,
}: ClaimModalProps) {
  const [claimType, setClaimType] = useState('DAMAGED');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>(['']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddUrl = () => {
    setEvidenceUrls([...evidenceUrls, '']);
  };

  const handleRemoveUrl = (index: number) => {
    setEvidenceUrls(evidenceUrls.filter((_, i) => i !== index));
  };

  const handleUrlChange = (index: number, val: string) => {
    const next = [...evidenceUrls];
    next[index] = val;
    setEvidenceUrls(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(amount);
    if (!parsedAmount || parsedAmount <= 0) {
      setError('Please enter a valid claimed amount in ₹.');
      return;
    }
    if (!description.trim() || description.trim().length < 10) {
      setError('Please provide a detailed incident explanation (at least 10 characters).');
      return;
    }

    const validUrls = evidenceUrls.map((u) => u.trim()).filter(Boolean);
    const badUrl = validUrls.find((u) => !/^https?:\/\/\S+$/i.test(u));
    if (badUrl) {
      setError('Evidence links must be full web addresses starting with http:// or https://.');
      return;
    }
    if (validUrls.length > 10) {
      setError('You can attach at most 10 evidence links.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await claimsApi.fileClaim({
        shipment_id: shipmentId,
        claim_type: claimType,
        amount_claimed: parsedAmount,
        currency: 'INR',
        description: description.trim(),
        evidence_urls: validUrls,
      });
      onSuccess(res);
    } catch (err: unknown) {
      setError(errorMessage(err) || 'Failed to file claim. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-gray-100 p-6 text-ink">
        <div className="flex items-start justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-rose-50 flex items-center justify-center text-rose-500">
              <ShieldAlert size={18} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink">File Transit Damage / Loss Claim</h2>
              <p className="text-xs text-ink-muted">Shipment #{bookingNumber}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
          >
            <XCircle size={20} />
          </button>
        </div>

        {error && (
          <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
          <div>
            <label className="block font-medium text-ink-soft mb-1">Incident Type</label>
            <select
              value={claimType}
              onChange={(e) => setClaimType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-brand"
            >
              <option value="DAMAGED">Damaged Parcel / Broken Goods</option>
              <option value="LOST">Lost in Transit (Not Delivered)</option>
              <option value="PILFERED">Missing / Pilfered Contents</option>
              <option value="DELAYED">Severe Transit Delay</option>
              <option value="WRONG_DELIVERY">Delivered to Wrong Address</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-ink-soft mb-1">Claimed Compensation Amount (₹)</label>
            <input
              type="number"
              step="0.01"
              required
              placeholder="e.g. 2500"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-brand font-mono"
            />
          </div>

          <div>
            <label className="block font-medium text-ink-soft mb-1">Detailed Description of Incident</label>
            <textarea
              rows={3}
              required
              placeholder="Please describe how the package was damaged, outer box condition, contents lost, etc..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-brand resize-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-medium text-ink-soft">Evidence Links (Damage Photos / Invoices)</label>
              <button
                type="button"
                onClick={handleAddUrl}
                className="text-[11px] font-medium text-brand hover:underline flex items-center gap-1"
              >
                <Plus size={12} /> Add link
              </button>
            </div>
            {evidenceUrls.map((url, idx) => (
              <div key={idx} className="flex items-center gap-2 mb-2">
                <input
                  type="url"
                  placeholder="https://drive.google.com/... or image link"
                  value={url}
                  onChange={(e) => handleUrlChange(idx, e.target.value)}
                  className="flex-1 px-3 py-1.5 border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-brand text-xs"
                />
                {evidenceUrls.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveUrl(idx)}
                    className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-gray-50"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 rounded-xl hover:bg-gray-50 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 bg-brand text-white rounded-xl hover:opacity-95 text-xs font-semibold shadow-sm flex items-center gap-1.5 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw size={13} className="animate-spin" />
                  Submitting Claim...
                </>
              ) : (
                'Submit Claim'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
