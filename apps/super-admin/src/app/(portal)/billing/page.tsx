'use client';

import React from 'react';
import { CreditCard, AlertCircle } from 'lucide-react';

export default function BillingPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-black text-white">Billing</h1>
        <p className="text-xs text-gray-400 mt-1">Platform billing records, invoices, and payment history</p>
      </div>

      <div className="bg-[#111620] border border-amber-500/20 rounded-2xl p-8 flex flex-col items-center text-center gap-4">
        <div className="p-4 bg-amber-500/10 rounded-2xl text-amber-400">
          <CreditCard size={32} />
        </div>
        <div>
          <h2 className="text-base font-black text-white">Billing Module — Backend API Required</h2>
          <p className="text-sm text-gray-400 mt-2 max-w-xl">
            The billing module requires dedicated backend APIs for invoice generation, payment records, and settlement data.
            This screen will surface those records once the APIs are available.
          </p>
        </div>

        <div className="w-full max-w-2xl text-left bg-[#18202C] rounded-xl p-5 border border-gray-800 font-mono text-[10px] text-gray-500 space-y-1.5 mt-2">
          <div className="text-gray-300 font-bold mb-3">REQUIRED BACKEND API CONTRACT:</div>
          <div>GET  /api/superadmin/billing/invoices — paginated invoice list (tenant_id, amount, status, due_date, paid_at)</div>
          <div>GET  /api/superadmin/billing/invoices/:id — invoice detail with line items</div>
          <div>GET  /api/superadmin/billing/payments — payment records (tenant_id, amount, method, gateway_ref, created_at)</div>
          <div>GET  /api/superadmin/billing/summary — platform ARR, MRR, overdue amount, outstanding invoices count</div>
          <div>POST /api/superadmin/billing/invoices/:id/mark-paid — mark invoice paid (with amount, method, reference)</div>
          <div>POST /api/superadmin/billing/invoices/generate — generate invoice for tenant subscription period</div>
          <div className="pt-2 border-t border-gray-800">Note: All financial records must be immutable. Mark-paid actions require confirmation and produce audit events.</div>
        </div>
      </div>
    </div>
  );
}
