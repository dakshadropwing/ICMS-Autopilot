'use client';

import React, { useState, useEffect } from 'react';
import {
  Boxes, ShieldCheck, CheckCircle2, Zap, ArrowUpRight,
  Settings, RefreshCw, AlertCircle, ExternalLink, Sliders,
  Building2, Users, MessageCircle, Globe, Printer, Banknote, Code,
  Check, X, Sparkles, HelpCircle, ChevronRight, Bot, Headphones,
  Cpu, Wallet, Megaphone, FileScan, Workflow, Lock
} from 'lucide-react';
import { tenantApi } from '@uniex/api-client';
import { Button } from '@uniex/shared-ui';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import PageIntro from './PageIntro';
import Link from 'next/link';

type Toast = { message: string; tone: 'success' | 'error' };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface PluginItem {
  code: string;
  key: string;
  name: string;
  description: string;
  category: string;
  price_monthly: number;
  currency: string;
  icon: string;
  features: string[];
  default_config: Record<string, any>;
  config: Record<string, any>;
  is_enabled: boolean;
  included_in_plan: boolean;
  is_addon: boolean;
  requires_setup: boolean;
  setup_route?: string | null;
  plugin_type?: string;
  parent_key?: string | null;
  blocked_reason?: string | null;
}

const ICON_MAP: Record<string, React.ElementType> = {
  Building2,
  Users,
  MessageCircle,
  Globe,
  Printer,
  Banknote,
  Code,
  Boxes,
  Sparkles,
  Bot,
  Headphones,
  Cpu,
  Wallet,
  Megaphone,
  FileScan,
  Workflow,
};

const CATEGORY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  ai: { bg: 'bg-emerald-50 dark:bg-emerald-950/50', text: 'text-emerald-700 dark:text-emerald-300', border: 'border-emerald-300 dark:border-emerald-700/70' },
  automation: { bg: 'bg-violet-50 dark:bg-violet-950/40', text: 'text-violet-700 dark:text-violet-300', border: 'border-violet-200 dark:border-violet-800/60' },
  operations: { bg: 'bg-emerald-50 dark:bg-emerald-950/40', text: 'text-emerald-700 dark:text-emerald-300', border: 'border-emerald-200 dark:border-emerald-800/60' },
  crm: { bg: 'bg-blue-50 dark:bg-blue-950/40', text: 'text-blue-700 dark:text-blue-300', border: 'border-blue-200 dark:border-blue-800/60' },
  messaging: { bg: 'bg-green-50 dark:bg-green-950/40', text: 'text-green-700 dark:text-green-300', border: 'border-green-200 dark:border-green-800/60' },
  branding: { bg: 'bg-purple-50 dark:bg-purple-950/40', text: 'text-purple-700 dark:text-purple-300', border: 'border-purple-200 dark:border-purple-800/60' },
  finance: { bg: 'bg-amber-50 dark:bg-amber-950/40', text: 'text-amber-700 dark:text-amber-300', border: 'border-amber-200 dark:border-amber-800/60' },
  developer: { bg: 'bg-indigo-50 dark:bg-indigo-950/40', text: 'text-indigo-700 dark:text-indigo-300', border: 'border-indigo-200 dark:border-indigo-800/60' },
};

function formatBlockedReason(reason?: string | null): string | null {
  if (!reason) return null;
  if (reason === 'AI_DISABLED_GLOBAL') return 'Platform AI Kill-Switch OFF';
  if (reason === 'AI_PILOT_RESTRICTED') return 'Pilot Allowlist Restricted';
  if (reason.startsWith('PARENT_DISABLED:')) return `Requires ${reason.split(':')[1] === 'ai_agent' ? 'AI-CORE' : reason.split(':')[1]}`;
  return reason;
}

export default function PluginsSection() {
  const [plugins, setPlugins] = useState<PluginItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [configModalPlugin, setConfigModalPlugin] = useState<PluginItem | null>(null);
  const [configJsonStr, setConfigJsonStr] = useState<string>('{}');
  const [saveConfigLoading, setSaveConfigLoading] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const { refresh: refreshFeatureFlags } = useFeatureFlags();

  const showToast = (message: string, tone: Toast['tone'] = 'success') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), tone === 'error' ? 5000 : 3500);
  };

  const closeConfigModal = () => {
    if (saveConfigLoading) return;
    setConfigModalPlugin(null);
    setConfigError(null);
  };

  useEffect(() => {
    if (!configModalPlugin) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeConfigModal(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const loadPlugins = async () => {
    try {
      setLoading(true);
      setError(null);
      const api = tenantApi as any;
      const res = await (api.getPlugins ? api.getPlugins() : []);
      setPlugins(res);
    } catch (err: any) {
      console.error('Failed to load plugins:', err);
      setError(err?.message || 'Failed to retrieve modular plugins catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlugins();
  }, []);

  const handleToggle = async (plugin: PluginItem) => {
    try {
      setActionLoading(plugin.key);
      const newStatus = !plugin.is_enabled;
      const api = tenantApi as any;
      const res = await api.togglePlugin(plugin.key, newStatus);
      const enabled = typeof res?.is_enabled === 'boolean' ? res.is_enabled : newStatus;

      // Refresh full plugin list so parent switches (AI-CORE) cascade live onto children and billing KPIs.
      const refreshed = api.getPlugins ? await api.getPlugins() : null;
      if (Array.isArray(refreshed)) {
        setPlugins(refreshed);
      } else {
        setPlugins(prev =>
          prev.map(p => (p.key === plugin.key ? { ...p, is_enabled: enabled } : p))
        );
      }
      showToast(res?.message || `${plugin.name} ${enabled ? 'activated' : 'deactivated'}.`);
      // Sidebar sections and route locks read the feature flags; refresh them
      // now instead of waiting for the next full page load.
      void refreshFeatureFlags();
    } catch (err: any) {
      showToast(err?.message || 'Failed to update plugin state.', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleOpenConfigModal = (plugin: PluginItem) => {
    setConfigModalPlugin(plugin);
    setConfigError(null);
    setConfigJsonStr(JSON.stringify(plugin.config || plugin.default_config || {}, null, 2));
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configModalPlugin) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(configJsonStr);
    } catch (err: any) {
      setConfigError(`This isn't valid JSON: ${err?.message || 'check for missing brackets, quotes or trailing commas'}.`);
      return;
    }
    if (!isPlainObject(parsed)) {
      setConfigError('The configuration must be a JSON object, e.g. { "dpi": 203 }.');
      return;
    }

    try {
      setSaveConfigLoading(true);
      setConfigError(null);
      const api = tenantApi as any;
      const res = await api.updatePluginConfig(configModalPlugin.key, parsed);
      // Show what the server stored (defaults merged in), not just what was typed.
      const savedConfig = isPlainObject(res?.config) ? res.config : parsed;
      setPlugins(prev =>
        prev.map(p => (p.key === configModalPlugin.key
          ? { ...p, config: savedConfig, ...(typeof res?.is_enabled === 'boolean' ? { is_enabled: res.is_enabled } : {}) }
          : p))
      );
      showToast(`Configuration for ${configModalPlugin.name} saved.`);
      setConfigModalPlugin(null);
    } catch (err: any) {
      setConfigError(err?.message || 'Failed to save plugin configuration.');
    } finally {
      setSaveConfigLoading(false);
    }
  };

  const categories = ['all', 'ai', 'automation', 'operations', 'crm', 'messaging', 'branding', 'finance', 'developer'];
  const filteredPlugins = filterCategory === 'all'
    ? plugins
    : plugins.filter(p => p.category === filterCategory);

  const activeCount = plugins.filter(p => p.is_enabled).length;
  const addonSpend = plugins
    .filter(p => p.is_enabled && p.is_addon)
    .reduce((acc, curr) => acc + curr.price_monthly, 0);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-[var(--text-secondary)]">
        <RefreshCw className="animate-spin mb-3 text-[var(--brand-primary)]" size={28} />
        <p className="text-xs font-semibold uppercase tracking-wider">Loading Modular Plugins Catalog...</p>
      </div>
    );
  }

  if (error && plugins.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-center px-4" role="alert">
        <AlertCircle className="mb-3 text-red-500" size={28} />
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Couldn&apos;t load the plugins catalog</h2>
        <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-md">{error}</p>
        <Button variant="secondary" size="sm" className="mt-4 flex items-center gap-1.5" onClick={loadPlugins}>
          <RefreshCw size={13} />
          <span>Retry</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-zinc-900 text-white rounded-xl shadow-2xl border border-zinc-700 text-xs font-semibold animate-in slide-in-from-bottom duration-200"
        >
          {toast.tone === 'error'
            ? <AlertCircle size={16} className="text-red-400" />
            : <CheckCircle2 size={16} className="text-emerald-400" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header Intro */}
      <PageIntro
        title="ICMS AUTOPILOT — Plugins, AI Agents & Automations"
        description="Enable or disable governed AI copilots, automated 16-workflow rules, and deterministic logistics software modules per organization."
      />

      {/* ICMS AUTOPILOT Architecture Banner */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-zinc-900 via-zinc-800 to-zinc-900 text-white border border-zinc-700/80 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-white/10 rounded-xl backdrop-blur-sm border border-white/10">
            <Sparkles size={26} className="text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">ICMS AUTOPILOT Architecture</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Governed AI + Deterministic Core</span>
            </div>
            <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
              Every toggle enforces real runtime control across UI navigation, API endpoints, AI tool execution, and background schedulers—backed by tenant isolation, cost budgets, and human approval gates.
            </p>
          </div>
        </div>
        <Link href="/subscription">
          <Button variant="secondary" size="sm" className="whitespace-nowrap flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border-white/20 text-xs">
            <span>View Subscription Quotas</span>
            <ArrowUpRight size={14} />
          </Button>
        </Link>
      </div>

      {/* Metric KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
            <span>Active Modules</span>
            <Boxes size={18} className="text-[var(--brand-primary)]" />
          </div>
          <p className="text-2xl font-black mt-2 text-[var(--text-primary)] tabular-nums">
            {activeCount} <span className="text-xs font-semibold text-[var(--text-secondary)]">/ {plugins.length} active</span>
          </p>
          <div className="w-full bg-[var(--border-subtle)] h-1.5 rounded-full mt-3 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${(activeCount / Math.max(plugins.length, 1)) * 100}%` }}
            />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
            <span>Add-On Billing</span>
            <Banknote size={18} className="text-emerald-500" />
          </div>
          <p className="text-2xl font-black mt-2 text-[var(--text-primary)] tabular-nums">
            ₹{addonSpend.toLocaleString('en-IN')} <span className="text-xs font-semibold text-[var(--text-secondary)]">/ month</span>
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] mt-2">
            Billed on your regular consolidated monthly cycle.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
            <span>Platform Edition</span>
            <Zap size={18} className="text-amber-500" />
          </div>
          <p className="text-2xl font-black mt-2 text-[var(--text-primary)]">
            v3.0 <span className="text-xs font-semibold text-[var(--text-secondary)]">ICMS AUTOPILOT</span>
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] mt-2">
            Governed AI copilots, automated workflows &amp; microsecond ZPL rendering.
          </p>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none border-b border-[var(--border-subtle)]">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setFilterCategory(cat)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap ${
              filterCategory === cat
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Plugins Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredPlugins.map(plugin => {
          const Icon = ICON_MAP[plugin.icon] || Boxes;
          const catColors = CATEGORY_COLORS[plugin.category] || CATEGORY_COLORS.operations;
          const isToggling = actionLoading === plugin.key;
          const blockedLabel = formatBlockedReason(plugin.blocked_reason);
          const isLockedOff = Boolean(plugin.blocked_reason) && !plugin.is_enabled;

          return (
            <div
              key={plugin.key}
              className={`flex flex-col justify-between p-5 rounded-2xl border transition-all duration-200 bg-[var(--bg-surface)] ${
                plugin.is_enabled
                  ? 'border-emerald-300 dark:border-emerald-800/80 shadow-md ring-1 ring-emerald-500/10'
                  : 'border-[var(--border-subtle)] opacity-90 hover:opacity-100 hover:border-[var(--border-strong)]'
              }`}
            >
              <div>
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div className={`p-2.5 rounded-xl border ${catColors.bg} ${catColors.text} ${catColors.border}`}>
                      <Icon size={20} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                          {plugin.code}
                        </span>
                        {plugin.included_in_plan ? (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                            Included in Plan
                          </span>
                        ) : plugin.parent_key === 'ai_agent' && plugin.price_monthly === 0 ? (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                            AI Sub-Module
                          </span>
                        ) : (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                            Add-on Module
                          </span>
                        )}
                        {blockedLabel && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                            <Lock size={10} />
                            {blockedLabel}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)] mt-1">{plugin.name}</h3>
                    </div>
                  </div>

                  {/* Toggle Switch */}
                  <label className={`relative inline-flex items-center ${isLockedOff ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`} title={blockedLabel || undefined}>
                    <input
                      type="checkbox"
                      checked={plugin.is_enabled}
                      disabled={isToggling || isLockedOff}
                      onChange={() => handleToggle(plugin)}
                      aria-label={`${plugin.is_enabled ? 'Disable' : 'Enable'} ${plugin.name}`}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-zinc-200 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-zinc-600 peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {/* Description */}
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-4">
                  {plugin.description}
                </p>

                {/* Feature List */}
                <div className="space-y-1.5 mb-5 pt-3 border-t border-[var(--border-subtle)]">
                  {(plugin.features || []).map((feat: string, idx: number) => (
                    <div key={idx} className="flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
                      <Check size={13} className="text-emerald-500 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </div>
                  ))}
                  {plugin.key === 'ai_agent' && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-2.5 py-2 text-[11px]">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        Embedded Copilots: Booking, Fleet, Day-End, Hubs &amp; Reports
                      </span>
                      {plugin.is_enabled && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Link
                            href="/booking"
                            className="font-semibold text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-300"
                          >
                            Booking
                          </Link>
                          <Link
                            href="/pickup-executives"
                            className="font-semibold text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-300"
                          >
                            Fleet
                          </Link>
                          <Link
                            href="/hubs"
                            className="font-semibold text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-300"
                          >
                            Hubs
                          </Link>
                          <Link
                            href="/hub-reports"
                            className="font-semibold text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-300"
                          >
                            Reports
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Card Footer: Pricing & Action */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-secondary)]">
                    Monthly Add-on Rate
                  </div>
                  <div className="text-sm font-black text-[var(--text-primary)] tabular-nums">
                    {plugin.included_in_plan ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">₹0 (Plan Covered)</span>
                    ) : plugin.parent_key === 'ai_agent' && plugin.price_monthly === 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">Bundled in AI-CORE</span>
                    ) : (
                      <>₹{plugin.price_monthly.toLocaleString('en-IN')}<span className="text-[10px] font-normal text-[var(--text-secondary)]">/mo</span></>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-8 px-2.5 text-xs flex items-center gap-1"
                    onClick={() => handleOpenConfigModal(plugin)}
                    title="Configure Module Settings"
                  >
                    <Sliders size={13} />
                    <span>Config</span>
                  </Button>

                  {plugin.setup_route && (
                    <Link href={plugin.setup_route}>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-8 px-2 text-xs flex items-center"
                        title="Open Module Workspace"
                      >
                        <ExternalLink size={13} />
                      </Button>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Configuration Modal */}
      {configModalPlugin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={closeConfigModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="plugin-config-title"
            onClick={e => e.stopPropagation()}
            className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-[var(--bg-surface-hover)] rounded-lg">
                  <Sliders size={18} className="text-[var(--brand-primary)]" />
                </div>
                <div>
                  <h3 id="plugin-config-title" className="text-sm font-bold text-[var(--text-primary)]">
                    {configModalPlugin.name} Configuration
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)] font-mono">
                    Module Key: {configModalPlugin.key}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeConfigModal}
                aria-label="Close"
                className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[var(--text-primary)] mb-1">
                  Plugin JSON Configuration Object
                </label>
                <p className="text-[11px] text-[var(--text-secondary)] mb-2">
                  Tune runtime operational parameters (e.g. printer DPI, barcode scales, thresholds).
                </p>
                <textarea
                  value={configJsonStr}
                  onChange={e => { setConfigJsonStr(e.target.value); if (configError) setConfigError(null); }}
                  rows={8}
                  spellCheck={false}
                  aria-invalid={configError ? true : undefined}
                  aria-describedby={configError ? 'plugin-config-error' : undefined}
                  className={`w-full font-mono text-xs p-3 rounded-xl border bg-[var(--bg-surface-hover)] text-[var(--text-primary)] focus:outline-none focus:ring-2 ${
                    configError ? 'border-red-500 focus:ring-red-500/40' : 'border-[var(--border-strong)] focus:ring-[var(--brand-primary)]'
                  }`}
                />
                {configError && (
                  <p id="plugin-config-error" role="alert" className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                    <AlertCircle size={13} className="shrink-0 mt-px" />
                    <span>{configError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={closeConfigModal}
                  disabled={saveConfigLoading}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={saveConfigLoading}
                  className="bg-[var(--brand-primary)] text-white hover:opacity-90"
                >
                  {saveConfigLoading ? 'Saving...' : 'Save Configuration'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
