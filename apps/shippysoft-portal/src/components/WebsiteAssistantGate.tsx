'use client';

import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import WebsiteAssistantWidget from '@/components/WebsiteAssistantWidget';

export default function WebsiteAssistantGate() {
  const { loading, hasFeature } = useFeatureFlags();

  if (loading || !hasFeature('ai_agent')) {
    return null;
  }

  return <WebsiteAssistantWidget />;
}
