'use client';

import LeadsSection from '../../components/crm/LeadsSection';
import { useRouter } from 'next/navigation';

export default function Page() { const router = useRouter(); return <LeadsSection onOpenCreateQuote={() => router.push('/admin/crm/quotes')} onOpenCreateFollowup={() => router.push('/admin/crm/followups')} />; }