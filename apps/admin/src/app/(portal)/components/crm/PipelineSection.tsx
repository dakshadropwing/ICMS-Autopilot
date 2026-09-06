'use client';

import { useEffect, useState, useCallback } from 'react';
import { crmApi } from '@/lib/api';
import {
  TrendingUp, RefreshCw, ChevronRight, ChevronLeft, Building,
  DollarSign, User, Phone, CheckCircle2, AlertCircle
} from 'lucide-react';
import PageIntro from '../PageIntro';

interface StageBoard {
  stage: string;
  count: number;
  total_value: number;
  leads: any[];
}

const STAGES = [
  'New', 'Contacted', 'Qualified', 'Requirement Identified',
  'Quotation Sent', 'Negotiation', 'Won', 'Lost'
];

export default function PipelineSection() {
  const [board, setBoard] = useState<Record<string, StageBoard>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPipeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await crmApi.getPipeline();
      setBoard(data || {});
    } catch (e: any) {
      setError(e?.message || 'Unable to load pipeline. Please check your connection.');
      setBoard({});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await crmApi.getPipeline();
        if (isMounted) {
          setBoard(data || {});
        }
      } catch (e: any) {
        if (isMounted) {
          setError(e?.message || 'Unable to load pipeline. Please check your connection.');
          setBoard({});
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, []);

  const moveStage = async (leadId: number, currentStage: string, direction: 'next' | 'prev') => {
    const currentIndex = STAGES.indexOf(currentStage);
    if (currentIndex === -1) return;
    const newIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
    if (newIndex < 0 || newIndex >= STAGES.length) return;

    const newStage = STAGES[newIndex];
    try {
      await crmApi.updateLeadStage(leadId, { pipeline_stage: newStage });
      loadPipeline();
    } catch (err: any) {
      alert(err.message || 'Failed to move lead stage');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <RefreshCw className="animate-spin text-[#1d4ed8]" size={32} />
        <span className="ml-3 text-gray-600 font-medium">Loading Kanban Pipeline...</span>
      </div>
    );
  }

  const totalDeals = Object.values(board).reduce((sum, col) => sum + (col?.count || 0), 0);

  return (
    <div className="space-y-6">
      <PageIntro
        icon={TrendingUp}
        title="Sales Pipeline"
        description="Visualize every deal on a Kanban board and move leads forward or backward through the sales qualification stages."
        stat={`${totalDeals} deals in pipeline`}
      />
      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#171A17]">Sales Pipeline (Kanban)</h2>
          <p className="text-xs text-gray-500 mt-0.5">Track deal momentum across 8 sales qualification stages.</p>
        </div>
        <button
          onClick={loadPipeline}
          className="flex items-center space-x-2 px-4 py-2 bg-gray-50 hover:bg-gray-100 rounded-xl text-xs font-bold text-gray-700 transition-colors border border-gray-200"
        >
          <RefreshCw size={14} />
          <span>Refresh Board</span>
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center justify-between">
          <span className="text-sm">{error}</span>
          <button onClick={loadPipeline} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold">
            Retry
          </button>
        </div>
      )}

      {/* Kanban Board Container */}
      <div className="flex gap-4 overflow-x-auto pb-6 scrollbar-thin">
        {STAGES.map((stageName) => {
          const col = board[stageName] || { stage: stageName, count: 0, total_value: 0, leads: [] };
          const isWon = stageName === 'Won';
          const isLost = stageName === 'Lost';

          return (
            <div
              key={stageName}
              className={`min-w-[280px] max-w-[280px] flex-shrink-0 flex flex-col rounded-xl border p-4 shadow-sm ${
                isWon ? 'bg-emerald-50/40 border-emerald-200' :
                isLost ? 'bg-red-50/40 border-red-200' :
                'bg-gray-50/80 border-gray-200/80'
              }`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-200/60">
                <div>
                  <h3 className="text-xs font-bold text-[#171A17] uppercase tracking-wider">{stageName}</h3>
                  <span className="text-[11px] font-bold text-[#1d4ed8]">₹{col.total_value.toLocaleString()}</span>
                </div>
                <span className="w-6 h-6 rounded-full bg-white text-gray-700 flex items-center justify-center text-xs font-bold shadow-xs border border-gray-200">
                  {col.count}
                </span>
              </div>

              {/* Lead Cards List */}
              <div className="space-y-3 flex-1 overflow-y-auto max-h-[650px] pr-1">
                {col.leads && col.leads.length > 0 ? (
                  col.leads.map((lead) => (
                    <div
                      key={lead.id}
                      className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm hover:shadow-md transition-all space-y-2.5"
                    >
                      <div className="flex justify-between items-start">
                        <div className="font-bold text-sm text-[#171A17] line-clamp-1">{lead.full_name}</div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          lead.score_category === 'Hot' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          {lead.lead_score} pts
                        </span>
                      </div>

                      {lead.company_name && (
                        <div className="text-xs text-gray-500 flex items-center">
                          <Building size={12} className="mr-1 text-gray-400" />
                          <span className="truncate">{lead.company_name}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-50">
                        <span className="font-bold text-gray-900">₹{(lead.estimated_monthly_value || 0).toLocaleString()}</span>
                        <span className="text-gray-400 text-[11px]">{lead.phone}</span>
                      </div>

                      {/* Stage Movement Controls */}
                      <div className="flex items-center justify-between pt-2">
                        <button
                          disabled={stageName === STAGES[0]}
                          onClick={() => moveStage(lead.id, stageName, 'prev')}
                          className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-20"
                          title="Previous stage"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          disabled={stageName === STAGES[STAGES.length - 1]}
                          onClick={() => moveStage(lead.id, stageName, 'next')}
                          className="p-1 rounded-lg text-gray-400 hover:text-[#1d4ed8] hover:bg-[#1d4ed8]/10 disabled:opacity-20"
                          title="Next stage"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-8 text-xs text-gray-400 italic">No deals in this stage</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
