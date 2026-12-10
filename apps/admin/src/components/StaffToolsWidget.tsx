'use client';

/**
 * Compact Command Center launcher.
 *
 * The legacy floating Staff Tools chatbot has been retired as the primary
 * experience and migrated into the dedicated `/ai-assistant` AI Command Center
 * workspace. This launcher navigates administrators directly to `/ai-assistant`
 * instead of spawning a competing floating chat window.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { Sparkles, ArrowUpRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';

const ADMIN_AI_ROLES = ['superadmin', 'admin', 'operations', 'hub_manager', 'finance', 'marketing', 'crm'];

const LEGACY_SESSION_KEY = 'uniex_staff_tools_widget_session_id';
const LEGACY_HISTORY_KEY = 'uniex_staff_tools_widget_history';
const LEGACY_OWNER_KEY = 'uniex_staff_tools_widget_owner_id';

export default function StaffToolsWidget({ variant = 'header' }: { variant?: 'header' | 'floating' }) {
  const { user } = useAuth();
  const { flags, loading: flagsLoading, hasFeature } = useFeatureFlags();
  const pathname = usePathname();

  useEffect(() => {
    if (!user) {
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
      sessionStorage.removeItem(LEGACY_HISTORY_KEY);
      sessionStorage.removeItem(LEGACY_OWNER_KEY);
    }
  }, [user]);

  const commandCenterEnabled = !('ai_command_center' in flags) || flags.ai_command_center === true;
  if (flagsLoading || !hasFeature('ai_agent') || !commandCenterEnabled) {
    return null;
  }

  if (!user || !ADMIN_AI_ROLES.includes(user.role)) {
    return null;
  }

  // Hide completely when already on the dedicated Command Center or Queue page.
  if (pathname?.startsWith('/ai-assistant')) {
    return null;
  }

  if (variant === 'floating') {
    return (
      <div className="fixed bottom-5 right-5 z-40">
        <Link
          href="/ai-assistant"
          aria-label="Open ICMS-AUTOPILOT Command Center"
          className="inline-flex items-center gap-2 rounded-full bg-[#1F7A3D] px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-[#175e2f]"
        >
          <Sparkles className="h-4 w-4" />
          <span>ICMS-AUTOPILOT</span>
          <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
        </Link>
      </div>
    );
  }

  return (
    <Link
      href="/ai-assistant"
      aria-label="Open ICMS-AUTOPILOT Command Center"
      title="Open AI Command Center"
      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[var(--brand-hover)] shrink-0"
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0" />
      <span className="hidden sm:inline">AI Copilot</span>
    </Link>
  );
}
