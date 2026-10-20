'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Loader2, CheckCircle2, Building2 } from 'lucide-react';

const SUPERADMIN_API = process.env.NEXT_PUBLIC_SUPERADMIN_API_URL || 'http://localhost:8001';

interface SignupForm {
  company_name: string;
  admin_name: string;
  admin_email: string;
  admin_phone: string;
  country: string;
}

export default function TrialSignupPage() {
  const [form, setForm] = useState<SignupForm>({
    company_name: '',
    admin_name: '',
    admin_email: '',
    admin_phone: '',
    country: 'India',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    tenant_id: number;
    slug: string;
    trial_ends_at: string;
    message: string;
  } | null>(null);

  const set = (field: keyof SignupForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(prev => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`${SUPERADMIN_API}/api/public/signup/trial`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_name: form.company_name,
          admin_name: form.admin_name,
          admin_email: form.admin_email,
          admin_phone: form.admin_phone || undefined,
          country: form.country,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || 'Signup failed. Please try again.');
        return;
      }
      setResult(data);
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24, background: 'var(--surface-subtle, #f9fafb)',
      }}>
        <div className="panel" style={{ maxWidth: 440, width: '100%', textAlign: 'center', padding: 40 }}>
          <CheckCircle2 size={48} style={{ color: 'var(--success-text, #16a34a)', margin: '0 auto 16px' }} />
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>You&rsquo;re in!</h1>
          <p style={{ color: 'var(--text-2)', marginBottom: 20, lineHeight: 1.6 }}>{result.message}</p>
          <div style={{
            background: 'var(--surface-subtle)', borderRadius: 8, padding: '12px 16px',
            fontSize: 12, color: 'var(--text-3)', marginBottom: 24, textAlign: 'left',
          }}>
            <div><strong>Tenant ID:</strong> {result.tenant_id}</div>
            <div><strong>Slug:</strong> {result.slug}</div>
            <div><strong>Trial ends:</strong> {new Date(result.trial_ends_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-3)' }}>
            Check your email for login instructions. Questions?{' '}
            <a href="mailto:support@uniex.in" style={{ color: 'var(--brand-primary, #1a56db)' }}>support@uniex.in</a>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 24, background: 'var(--surface-subtle, #f9fafb)',
    }}>
      <div className="panel" style={{ maxWidth: 440, width: '100%', padding: 40 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <Building2 size={28} style={{ color: 'var(--brand-primary, #1a56db)' }} />
          <div>
            <h1 style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2 }}>Start your free trial</h1>
            <p style={{ fontSize: 12, color: 'var(--text-3)' }}>No credit card required</p>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label className="label">Company / Business Name *</label>
            <input className="input" required value={form.company_name} onChange={set('company_name')}
              placeholder="Acme Logistics Pvt Ltd" />
          </div>
          <div>
            <label className="label">Your Full Name *</label>
            <input className="input" required value={form.admin_name} onChange={set('admin_name')}
              placeholder="Rahul Sharma" />
          </div>
          <div>
            <label className="label">Work Email *</label>
            <input className="input" type="email" required value={form.admin_email} onChange={set('admin_email')}
              placeholder="rahul@acmelogistics.com" />
          </div>
          <div>
            <label className="label">Phone (optional)</label>
            <input className="input" type="tel" value={form.admin_phone} onChange={set('admin_phone')}
              placeholder="+91 98765 43210" />
          </div>
          <div>
            <label className="label">Country</label>
            <select className="input" value={form.country} onChange={set('country')}>
              <option>India</option>
              <option>United States</option>
              <option>United Kingdom</option>
              <option>UAE</option>
              <option>Singapore</option>
              <option>Australia</option>
              <option>Canada</option>
            </select>
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}
            style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}>
            {submitting ? <Loader2 size={15} className="animate-spin" /> : null}
            {submitting ? 'Creating your account…' : 'Start Free Trial →'}
          </button>
        </form>

        <p style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 16, textAlign: 'center' }}>
          Already have an account?{' '}
          <Link href="/login" style={{ color: 'var(--brand-primary, #1a56db)', fontWeight: 600 }}>Sign in</Link>
        </p>
      </div>
    </div>
  );
}
