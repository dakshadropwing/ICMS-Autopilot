'use client';

import React from 'react';
import { Monitor, AlertCircle } from 'lucide-react';

export default function SessionsPage() {
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-black text-white">Sessions</h1>
        <p className="text-xs text-gray-400 mt-1">Active super admin sessions and security events</p>
      </div>

      <div className="bg-[#111620] border border-amber-500/20 rounded-2xl p-8 flex flex-col items-center text-center gap-4">
        <div className="p-4 bg-amber-500/10 rounded-2xl text-amber-400">
          <Monitor size={32} />
        </div>
        <div>
          <h2 className="text-base font-black text-white">Session Management — Backend API Required</h2>
          <p className="text-sm text-gray-400 mt-2 max-w-xl">
            Platform session visibility requires a backend API that tracks active super admin sessions, their devices, IP addresses, and last activity timestamps.
          </p>
        </div>

        <div className="w-full max-w-2xl text-left bg-[#18202C] rounded-xl p-5 border border-gray-800 font-mono text-[10px] text-gray-500 space-y-1.5 mt-2">
          <div className="text-gray-300 font-bold mb-3">REQUIRED BACKEND API CONTRACT:</div>
          <div>GET  /api/superadmin/sessions — list active sessions (id, user_email, ip_address, user_agent, created_at, last_activity_at)</div>
          <div>DELETE /api/superadmin/sessions/:id — revoke a specific session (force logout)</div>
          <div>DELETE /api/superadmin/sessions — revoke all sessions except current (forced logout all)</div>
          <div>GET  /api/superadmin/sessions/security-events — recent security events (failed logins, unusual IPs)</div>
          <div className="pt-2 border-t border-gray-800">Note: Session tokens must never be returned to the frontend. Only non-sensitive metadata (IP, device, timestamps) is displayed.</div>
        </div>
      </div>
    </div>
  );
}
