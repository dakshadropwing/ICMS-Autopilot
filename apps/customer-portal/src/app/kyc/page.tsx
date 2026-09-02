'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { KYCDoc } from '@uniex/api-client';
import { AlertTriangle, CheckCircle2, Clock, FileCheck, Upload } from 'lucide-react';
import { useRequireAuth } from '@/contexts/AuthContext';
import { AppShell, ShellSkeleton } from '@/components/AppShell';
import {
  Button,
  FieldLabel,
  GlassCard,
  Notice,
  SectionHeading,
  Skeleton,
  StatusPill,
} from '@/components/ui';
import { formatDate, statusLabel } from '@/lib/format';

const DOC_TYPES = [
  { value: 'aadhaar', label: 'Aadhaar card' },
  { value: 'pan', label: 'PAN card' },
  { value: 'passport', label: 'Passport' },
  { value: 'gst_certificate', label: 'GST certificate' },
  { value: 'business_registration', label: 'Business registration' },
];

const MAX_FILE_BYTES = 10 * 1024 * 1024;

type Overall = {
  icon: typeof Clock;
  tone: string;
  label: string;
  hint: string;
};

export default function KYCPage() {
  const { ready } = useRequireAuth();

  const [documents, setDocuments] = useState<KYCDoc[]>([]);
  const [allApproved, setAllApproved] = useState(false);
  const [docType, setDocType] = useState(DOC_TYPES[0].value);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [result, setResult] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { kycApi } = await import('@uniex/api-client');
      const status = await kycApi.status();
      setDocuments(status.documents ?? []);
      setAllApproved(status.all_approved);
    } catch {
      setLoadError('We could not load your verification status. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const overall = useMemo<Overall>(() => {
    if (allApproved && documents.length > 0) {
      return {
        icon: CheckCircle2,
        tone: 'text-ok',
        label: 'Verified',
        hint: 'Your documents have been approved. Nothing further is needed.',
      };
    }
    if (documents.some((doc) => doc.status === 'rejected')) {
      return {
        icon: AlertTriangle,
        tone: 'text-danger',
        label: 'Action needed',
        hint: 'One or more documents were rejected. Upload a replacement below.',
      };
    }
    if (documents.length > 0) {
      return {
        icon: Clock,
        tone: 'text-warn',
        label: 'Under review',
        hint: 'We are checking your documents. This usually takes under 24 hours.',
      };
    }
    return {
      icon: Upload,
      tone: 'text-muted-foreground',
      label: 'Not submitted',
      hint: 'Upload an identity document to unlock international bookings.',
    };
  }, [allApproved, documents]);

  const pickFile = (selected: File | null) => {
    setFileError('');
    if (selected && selected.size > MAX_FILE_BYTES) {
      setFileError('That file is over 10 MB. Please upload a smaller scan.');
      setFile(null);
      return;
    }
    setFile(selected);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) return;

    setSubmitting(true);
    setResult(null);
    try {
      const { kycApi } = await import('@uniex/api-client');
      await kycApi.upload({ doc_type: docType, file });
      setResult({ tone: 'ok', text: 'Document received. We will review it within 24 hours.' });
      setFile(null);
      load();
    } catch {
      setResult({ tone: 'danger', text: 'That upload did not go through. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (!ready) return <ShellSkeleton />;

  const OverallIcon = overall.icon;
  const canSubmit = !allApproved || documents.length === 0;

  return (
    <AppShell title="KYC verification">
      <div className="mx-auto w-full max-w-xl space-y-5">
        {loadError ? <Notice tone="danger">{loadError}</Notice> : null}

        <GlassCard index={0} className="p-6">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-40" />
              <Skeleton className="h-3 w-full" />
            </div>
          ) : (
            <div className="flex items-start gap-4">
              <OverallIcon
                className={`mt-1 h-8 w-8 shrink-0 ${overall.tone}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <FieldLabel>Verification status</FieldLabel>
                <p className={`mt-1 text-xl font-semibold tracking-tight ${overall.tone}`}>
                  {overall.label}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{overall.hint}</p>
              </div>
            </div>
          )}
        </GlassCard>

        {!loading && documents.length > 0 ? (
          <GlassCard index={1} className="overflow-hidden">
            <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--glass-border)' }}>
              <SectionHeading>Submitted documents</SectionHeading>
            </div>
            <ul>
              {documents.map((doc, i) => (
                <li
                  key={doc.id}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                  style={i === 0 ? undefined : { borderTop: '1px solid var(--glass-border)' }}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{statusLabel(doc.doc_type)}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {doc.file_name || 'Document'}
                      {' · '}
                      {formatDate(doc.created_at)}
                    </p>
                    {doc.rejection_reason ? (
                      <p className="mt-1 text-xs text-danger">{doc.rejection_reason}</p>
                    ) : null}
                  </div>
                  <StatusPill status={doc.status} />
                </li>
              ))}
            </ul>
          </GlassCard>
        ) : null}

        {canSubmit ? (
          <GlassCard index={2} className="p-6">
            <form onSubmit={submit} className="space-y-5">
              <SectionHeading>Upload a document</SectionHeading>

              {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}

              <div className="space-y-2">
                <label htmlFor="doc-type" className="block text-sm font-medium text-foreground">
                  Document type
                </label>
                <select
                  id="doc-type"
                  value={docType}
                  onChange={(event) => setDocType(event.target.value)}
                  style={{ borderColor: 'var(--glass-border)' }}
                  className="focus-ring min-h-11 w-full rounded-sm border bg-input px-4 py-3 text-sm text-foreground"
                >
                  {DOC_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="doc-file" className="block text-sm font-medium text-foreground">
                  File
                </label>
                <label
                  htmlFor="doc-file"
                  className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-sm border-2 border-dashed px-4 py-6 text-center transition-colors"
                  style={{ borderColor: file ? 'var(--accent)' : 'var(--glass-border)' }}
                >
                  <Upload
                    className={`h-6 w-6 ${file ? 'text-accent' : 'text-muted-foreground'}`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="text-sm text-foreground">
                    {file ? file.name : 'Choose a PDF, JPG or PNG'}
                  </span>
                  <span className="text-xs text-muted-foreground">Up to 10 MB</span>
                  <input
                    id="doc-file"
                    type="file"
                    className="sr-only"
                    accept=".pdf,.jpg,.jpeg,.png"
                    aria-describedby={fileError ? 'doc-file-error' : undefined}
                    onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                  />
                </label>
                {fileError ? (
                  <p id="doc-file-error" className="text-xs text-danger" role="alert">
                    {fileError}
                  </p>
                ) : null}
              </div>

              <Button type="submit" disabled={submitting || !file} className="w-full">
                <FileCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {submitting ? 'Uploading' : 'Submit for verification'}
              </Button>
            </form>
          </GlassCard>
        ) : null}

        <GlassCard index={3} className="p-6">
          <div className="mb-4">
            <SectionHeading>Accepted documents</SectionHeading>
          </div>
          <ul className="space-y-3">
            {DOC_TYPES.map((type) => (
              <li key={type.value} className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" strokeWidth={1.75} aria-hidden="true" />
                {type.label}
              </li>
            ))}
          </ul>
        </GlassCard>
      </div>
    </AppShell>
  );
}
