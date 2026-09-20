'use client';

import CrmDashboardSection from '../components/crm/CrmDashboardSection';
import { useRouter } from 'next/navigation';

export default function Page() {
  const router = useRouter();
  return (
    <CrmDashboardSection
      onNavigate={(sec) => {
        if (sec.startsWith('/')) {
          router.push(sec);
        } else if (sec.startsWith('leads')) {
          router.push(`/crm/${sec}`);
        } else if (sec === 'pipeline') {
          router.push('/crm/pipeline');
        } else if (sec === 'followups') {
          router.push('/crm/followups');
        } else {
          router.push(`/crm/${sec}`);
        }
      }}
      onOpenNewLead={() => router.push('/crm/leads?action=new')}
      onOpenNewFollowup={() => router.push('/crm/followups?action=new')}
      onOpenNewQuote={() => router.push('/crm/quotes?action=new')}
    />
  );
}