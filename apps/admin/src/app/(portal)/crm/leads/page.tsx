'use client';

import LeadsSection from '../../components/crm/LeadsSection';
import { useRouter } from 'next/navigation';

export default function Page() {
  const router = useRouter();
  return (
    <LeadsSection
      onOpenCreateQuote={(lead) => router.push(lead ? `/crm/quotes?action=new&leadId=${lead.id}` : '/crm/quotes?action=new')}
      onOpenCreateFollowup={(lead) => router.push(lead ? `/crm/followups?action=new&leadId=${lead.id}` : '/crm/followups?action=new')}
    />
  );
}