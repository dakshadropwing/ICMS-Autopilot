'use client';

import CrmDashboardSection from '../components/crm/CrmDashboardSection';
import { useRouter } from 'next/navigation';

export default function Page() { const router = useRouter(); return <CrmDashboardSection onNavigate={(sec) => router.push(sec === 'pipeline' ? '/admin/crm/pipeline' : '/admin/crm/leads')} onOpenNewLead={() => router.push('/admin/crm/leads')} onOpenNewFollowup={() => router.push('/admin/crm/followups')} onOpenNewQuote={() => router.push('/admin/crm/quotes')} />; }