'use client';

import LeadsSection from '../../components/crm/LeadsSection';
import { useRouter } from 'next/navigation';

export default function Page() {
  const router = useRouter();
  return (
    <LeadsSection
      onOpenCreateQuote={() => router.push('/crm/quotes?action=new')}
      onOpenCreateFollowup={() => router.push('/crm/followups?action=new')}
    />
  );
}