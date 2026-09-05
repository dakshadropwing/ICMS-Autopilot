'use client';

import CrmDashboardSection from '../components/crm/CrmDashboardSection';
import { useRouter } from 'next/navigation';

export default function Page() {
  const router = useRouter();
  return (
    <CrmDashboardSection
      onNavigate={(sec) => router.push(sec === 'pipeline' ? '/crm/pipeline' : '/crm/leads')}
      onOpenNewLead={() => router.push('/crm/leads?action=new')}
      onOpenNewFollowup={() => router.push('/crm/followups?action=new')}
      onOpenNewQuote={() => router.push('/crm/quotes?action=new')}
    />
  );
}