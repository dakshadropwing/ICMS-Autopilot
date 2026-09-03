'use client';

import React from 'react';
import { Lock, AlertCircle } from 'lucide-react';

const ROLES = [
  { name: 'Platform Owner', description: 'Full access to all platform controls including destructive operations and financial settings.', color: 'text-red-400', bg: 'bg-red-500/10 border-red-500/20' },
  { name: 'Platform Administrator', description: 'Manage tenants, plans, integrations, and platform configuration. Cannot perform destructive platform operations.', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
  { name: 'Platform Operations', description: 'View and manage tenant lifecycle, subscriptions, and send reminders. Read-only access to financial data.', color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/20' },
  { name: 'Platform Support', description: 'Read tenant details, view audit logs, and use impersonation for troubleshooting. Cannot modify platform configuration.', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
  { name: 'Read Only / Auditor', description: 'View-only access to all platform data. Cannot make any modifications. Suitable for compliance auditors.', color: 'text-gray-400', bg: 'bg-gray-800 border-gray-700' },
];

export default function AccessControlPage() {
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-black text-white">Access Control</h1>
        <p className="text-xs text-gray-400 mt-1">Super Admin role definitions and operator access management</p>
      </div>

      <div className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-xl flex items-start gap-3">
        <AlertCircle size={16} className="text-amber-400 mt-0.5 shrink-0" />
        <div className="text-xs text-amber-400">
          <strong>Backend API Required:</strong> Super Admin role management requires a dedicated access control API.
          The role definitions below represent the intended authorization model. Connect the backend to enable operator management.
        </div>
      </div>

      {/* Role Definitions */}
      <div className="space-y-4">
        <h2 className="text-xs font-black uppercase tracking-wider text-gray-400">Platform Operator Roles</h2>
        {ROLES.map(role => (
          <div key={role.name} className={`${role.bg} border rounded-2xl p-5 flex items-start gap-4`}>
            <div className={`p-2 rounded-xl bg-[#111620] shrink-0`}>
              <Lock size={16} className={role.color} />
            </div>
            <div>
              <div className={`font-bold text-sm ${role.color}`}>{role.name}</div>
              <p className="text-xs text-gray-400 mt-1">{role.description}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Backend contract */}
      <div className="text-[10px] text-gray-600 border border-gray-800 rounded-xl p-4 font-mono space-y-1">
        <div className="text-gray-400 font-bold mb-2">REQUIRED BACKEND API CONTRACT:</div>
        <div>GET  /api/superadmin/access-control/operators — list super admin operators (id, email, role, is_active, last_login)</div>
        <div>POST /api/superadmin/access-control/operators/invite — invite new operator (email, role)</div>
        <div>PATCH /api/superadmin/access-control/operators/:id/role — change operator role (requires owner)</div>
        <div>PATCH /api/superadmin/access-control/operators/:id/status — activate/deactivate operator</div>
        <div>GET  /api/superadmin/access-control/roles — list available roles with permission matrices</div>
        <div className="pt-2 border-t border-gray-800">Note: Frontend must NOT be the sole security boundary. All role checks must be enforced server-side.</div>
      </div>
    </div>
  );
}
