'use client';

import { useMemo, useState } from 'react';
import { Layers, PieChart, TrendingUp } from 'lucide-react';
import { cn } from '@uniex/shared-ui';
import type { CRMDashboardStats, CRMLead } from '@/lib/api';
import { CHART_TONES, DonutChart, TrendChart, type ChartTone, type DonutSegment, type TrendSeries } from './CrmCharts';
import { buildMonthly, formatCompactInr, sourceStats, stageStats, type StageStat } from './crmMetrics';
import {
  Panel,
  PanelEmpty,
  PanelError,
  PanelLink,
  Segmented,
  TONES,
  ToggleChip,
  formatInr,
  num,
  stageTone,
} from './CrmDashboardPanels';

/* Interactive analytics panels. Every figure is derived from real lead records (see crmMetrics). */

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="crm-smooth min-w-0" title={hint}>
      <div className="truncate text-[11px] font-medium text-[var(--text-subtle)]">{label}</div>
      <div className="mt-0.5 truncate text-base font-semibold tabular-nums text-[var(--text-primary)]">{value}</div>
    </div>
  );
}

/* ── Sales pipeline ─────────────────────────────────────────────────────── */

type PipelineMetric = 'count' | 'value';

export function PipelinePanel({
  stats,
  leads,
  onNavigate,
  onNewLead,
}: {
  stats: CRMDashboardStats;
  leads: CRMLead[] | null;
  onNavigate: (section: string) => void;
  onNewLead: () => void;
}) {
  const [metric, setMetric] = useState<PipelineMetric>('count');
  const [hovered, setHovered] = useState<string | null>(null);

  const { rows, hasValue } = useMemo(() => stageStats(leads, stats), [leads, stats]);
  const effective: PipelineMetric = hasValue ? metric : 'count';
  const metricOf = (r: StageStat) => (effective === 'value' ? r.value : r.count);
  const fmt = (v: number) => (effective === 'value' ? formatCompactInr(v) : num.format(v));

  const display = rows.filter((r) => metricOf(r) > 0);
  const total = display.reduce((sum, r) => sum + metricOf(r), 0);
  const top = Math.max(...display.map(metricOf), 0);

  const open = rows.filter((r) => r.stage !== 'Won' && r.stage !== 'Lost');
  const openCount = open.reduce((sum, r) => sum + r.count, 0);
  const openValue = open.reduce((sum, r) => sum + r.value, 0);
  const closed = (stats.converted_leads ?? 0) + (stats.lost_leads ?? 0);
  const winRate = closed > 0 ? `${Math.round(((stats.converted_leads ?? 0) / closed) * 100)}%` : '—';

  return (
    <Panel
      title="Sales pipeline"
      style="pipeline"
      className="@4xl:col-span-2"
      action={<PanelLink onClick={() => onNavigate('pipeline')}>Open board</PanelLink>}
    >
      {rows.length === 0 ? (
        <PanelEmpty
          icon={Layers}
          tone="indigo"
          title="No pipeline data yet"
          description="Add your first lead to begin tracking opportunities through each stage."
          actionLabel="Add lead"
          onAction={onNewLead}
        />
      ) : (
        <>
          <div className={cn('mb-4 grid grid-cols-2 gap-3 rounded-lg p-3 @md:grid-cols-4', TONES.indigo.tint)}>
            <Stat label="Open leads" value={num.format(openCount)} />
            <Stat
              label="Avg open deal"
              value={hasValue && openCount > 0 ? formatCompactInr(openValue / openCount) : '—'}
              hint="Average estimated monthly value of open leads"
            />
            <Stat label="Win rate" value={winRate} hint="Won ÷ (won + lost)" />
            <Stat label="Lost" value={num.format(stats.lost_leads ?? 0)} />
          </div>

          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[var(--text-subtle)]">
              {effective === 'value' ? 'Estimated monthly value by stage' : 'Leads by stage'}
            </span>
            {hasValue && (
              <Segmented
                label="Pipeline metric"
                value={metric}
                onChange={setMetric}
                options={[
                  { value: 'count', label: 'Count' },
                  { value: 'value', label: 'Value' },
                ]}
              />
            )}
          </div>

          {total === 0 ? (
            <p className="py-6 text-center text-[13px] text-[var(--text-subtle)]">No lead values recorded yet.</p>
          ) : (
            <>
              <div
                className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full"
                role="img"
                aria-label={`${effective === 'value' ? 'Value' : 'Leads'} by stage: ${display
                  .map((s) => `${s.stage} ${fmt(metricOf(s))}`)
                  .join(', ')}`}
              >
                {display.map((s) => (
                  <div
                    key={s.stage}
                    title={`${s.stage}: ${fmt(metricOf(s))} · ${Math.round((metricOf(s) / total) * 100)}%`}
                    onPointerEnter={() => setHovered(s.stage)}
                    onPointerLeave={() => setHovered(null)}
                    className={cn(
                      'h-full min-w-1 cursor-pointer transition-[opacity,width] duration-300',
                      stageTone(s.stage).solid,
                      hovered !== null && hovered !== s.stage && 'opacity-30',
                    )}
                    style={{ width: `${(metricOf(s) / total) * 100}%` }}
                    onClick={() => onNavigate(`leads?stage=${encodeURIComponent(s.stage)}`)}
                  />
                ))}
              </div>
              <ul className="mt-3 divide-y divide-[var(--border-soft)]">
                {display.map((s) => (
                  <li key={s.stage}>
                    <button
                      type="button"
                      onClick={() => onNavigate(`leads?stage=${encodeURIComponent(s.stage)}`)}
                      onPointerEnter={() => setHovered(s.stage)}
                      onPointerLeave={() => setHovered(null)}
                      onFocus={() => setHovered(s.stage)}
                      onBlur={() => setHovered(null)}
                      title={`Filter leads in "${s.stage}"`}
                      className={cn(
                        '-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors',
                        hovered === s.stage ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]',
                      )}
                    >
                      <span className={cn('size-2.5 shrink-0 rounded-full', stageTone(s.stage).solid)} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">{s.stage}</span>
                      <span className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-[var(--border-soft)] @lg:block" aria-hidden="true">
                        <span
                          className={cn('block h-full rounded-full transition-[width] duration-500', stageTone(s.stage).solid)}
                          style={{ width: `${top > 0 ? (metricOf(s) / top) * 100 : 0}%` }}
                        />
                      </span>
                      <span className="w-16 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                        {fmt(metricOf(s))}
                      </span>
                      <span className="w-10 text-right tabular-nums text-[var(--text-subtle)]">
                        {Math.round((metricOf(s) / total) * 100)}%
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Panel>
  );
}

/* ── Lead trend ─────────────────────────────────────────────────────────── */

type TrendMetric = 'leads' | 'value';
type TrendRange = 3 | 6 | 12;

export function TrendPanel({ leads, onRetry }: { leads: CRMLead[] | null; onRetry: () => void }) {
  const [metric, setMetric] = useState<TrendMetric>('leads');
  const [range, setRange] = useState<TrendRange>(6);
  const [hidden, setHidden] = useState<string[]>([]);

  const buckets = useMemo(() => (leads ? buildMonthly(leads, range) : []), [leads, range]);
  const hasActivity = buckets.some((b) => b.leads > 0 || b.converted > 0);

  const allSeries: TrendSeries[] = useMemo(
    () =>
      metric === 'leads'
        ? [
            { key: 'leads', label: 'Leads added', tone: 'sky', values: buckets.map((b) => b.leads), area: true, format: (v) => num.format(v) },
            { key: 'converted', label: 'Converted', tone: 'brand', values: buckets.map((b) => b.converted), format: (v) => num.format(v) },
          ]
        : [
            { key: 'value', label: 'Value added', tone: 'violet', values: buckets.map((b) => b.value), area: true, format: formatCompactInr },
          ],
    [metric, buckets],
  );
  const series = allSeries.filter((s) => !hidden.includes(s.key));

  const toggleSeries = (key: string) =>
    setHidden((h) => (h.includes(key) ? h.filter((k) => k !== key) : series.length > 1 ? [...h, key] : h));

  const sum = (pick: (b: (typeof buckets)[number]) => number) => buckets.reduce((s, b) => s + pick(b), 0);
  const added = sum((b) => b.leads);
  const converted = sum((b) => b.converted);
  const valueAdded = sum((b) => b.value);
  const best = buckets.reduce((a, b) => (b.value > a.value ? b : a), buckets[0]);

  return (
    <Panel title="Lead trend" style="trend" className="@4xl:col-span-2">
      {leads === null ? (
        <PanelError message="Couldn't load lead activity." onRetry={onRetry} />
      ) : !hasActivity ? (
        <PanelEmpty
          icon={TrendingUp}
          tone="brand"
          title="No lead activity yet"
          description="Leads you add will chart here month by month, with conversions and value."
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chart series">
              {metric === 'leads' ? (
                allSeries.map((s) => (
                  <ToggleChip
                    key={s.key}
                    pressed={!hidden.includes(s.key)}
                    swatch={CHART_TONES[s.tone].swatch}
                    onClick={() => toggleSeries(s.key)}
                  >
                    {s.label}
                  </ToggleChip>
                ))
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                  <span className={cn('size-2 rounded-full', CHART_TONES.violet.swatch)} aria-hidden="true" />
                  Estimated monthly value of leads added
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                label="Trend metric"
                value={metric}
                onChange={setMetric}
                options={[
                  { value: 'leads', label: 'Leads' },
                  { value: 'value', label: 'Value' },
                ]}
              />
              <Segmented
                label="Time range"
                value={range}
                onChange={setRange}
                options={[
                  { value: 3, label: '3M' },
                  { value: 6, label: '6M' },
                  { value: 12, label: '12M' },
                ]}
              />
            </div>
          </div>

          <TrendChart
            labels={buckets.map((b) => b.label)}
            series={series}
            integer={metric === 'leads'}
            yFormat={metric === 'leads' ? (v) => num.format(v) : formatCompactInr}
            ariaLabel={
              metric === 'leads'
                ? `Leads added and converted per month, last ${range} months`
                : `Estimated value of leads added per month, last ${range} months`
            }
            extra={
              metric === 'leads'
                ? (i) => (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[var(--text-subtle)]">Converted ÷ added</span>
                      <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                        {buckets[i].leads > 0 ? `${Math.round((buckets[i].converted / buckets[i].leads) * 100)}%` : '—'}
                      </span>
                    </div>
                  )
                : undefined
            }
          />

          <div className={cn('mt-3 grid grid-cols-3 gap-3 rounded-lg p-3', TONES.brand.tint)}>
            {metric === 'leads' ? (
              <>
                <Stat label={`Added · ${range}M`} value={num.format(added)} />
                <Stat label={`Converted · ${range}M`} value={num.format(converted)} />
                <Stat
                  label="Conversion"
                  value={added > 0 ? `${Math.round((converted / added) * 100)}%` : '—'}
                  hint="Converted ÷ added in this period"
                />
              </>
            ) : (
              <>
                <Stat label={`Value added · ${range}M`} value={formatCompactInr(valueAdded)} hint={formatInr(valueAdded)} />
                <Stat label="Best month" value={best && best.value > 0 ? best.label : '—'} />
                <Stat label="Avg per month" value={formatCompactInr(valueAdded / Math.max(buckets.length, 1))} />
              </>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

/* ── Lead sources ───────────────────────────────────────────────────────── */

const SOURCE_TONES: ChartTone[] = ['sky', 'violet', 'orange', 'amber', 'emerald', 'rose'];
const REST_KEY = '__rest';
const MAX_NAMED_SOURCES = SOURCE_TONES.length;

export function LeadSourcesPanel({
  stats,
  leads,
  onNavigate,
}: {
  stats: CRMDashboardStats;
  leads: CRMLead[] | null;
  onNavigate: (section: string) => void;
}) {
  const [active, setActive] = useState<string | null>(null);

  const { segments, total, top } = useMemo(() => {
    const sources = sourceStats(leads, stats);
    const sum = sources.reduce((s, x) => s + x.count, 0);
    const named = sources.length > MAX_NAMED_SOURCES + 1 ? sources.slice(0, MAX_NAMED_SOURCES) : sources;
    const rest = sources.slice(named.length);
    const segs: DonutSegment[] = named.map((s, i) => ({
      key: s.source,
      label: s.source,
      value: s.count,
      tone: SOURCE_TONES[i % SOURCE_TONES.length],
    }));
    if (rest.length > 0) {
      segs.push({
        key: REST_KEY,
        label: `${rest.length} others`,
        value: rest.reduce((s, x) => s + x.count, 0),
        tone: 'slate',
        disabled: true,
      });
    }
    return { segments: segs, total: sum, top: sources[0] ?? null };
  }, [leads, stats]);

  return (
    <Panel title="Lead sources" style="sources">
      {total === 0 ? (
        <PanelEmpty
          icon={PieChart}
          tone="violet"
          title="No source data yet"
          description="Lead source insights will appear as leads are added."
        />
      ) : (
        <>
          <DonutChart
            segments={segments}
            activeKey={active}
            onActiveChange={setActive}
            onSelect={(key) => onNavigate(`leads?source=${encodeURIComponent(key)}`)}
            centerValue={num.format(total)}
            centerLabel="total leads"
          />
          <div className={cn('mt-3 grid grid-cols-2 gap-3 rounded-lg p-3', TONES.violet.tint)}>
            <Stat label="Top source" value={top ? top.source : '—'} hint={top ? `${top.count} leads` : undefined} />
            <Stat label="Share of leads" value={top ? `${Math.round((top.count / total) * 100)}%` : '—'} />
          </div>
        </>
      )}
    </Panel>
  );
}
