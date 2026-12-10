'use client';

import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import WebsiteAssistantWidget from '@/components/WebsiteAssistantWidget';

export default function WebsiteAssistantGate() {
  const { flags, loading, hasFeature } = useFeatureFlags();
  const conciergeEnabled = !('ai_customer_concierge' in flags) || flags.ai_customer_concierge === true;

  if (loading || !hasFeature('ai_agent') || !conciergeEnabled) {
    return null;
  }

  return <WebsiteAssistantWidget />;
}
