import { headers } from 'next/headers';
import HomeClient from '@/components/website/HomeClient';
import { getApiBaseUrl } from '@/lib/api';

export default async function HomePage(props: { searchParams: Promise<{ preview?: string }> }) {
  const headersList = await headers();
  const domain = headersList.get('host') || 'uniex.santhoshv.xyz';
  
  const searchParams = await props.searchParams;
  const isPreview = searchParams.preview === 'true';
  let cmsData = null;
  
  try {
    // If preview=true, fetch all pages via admin route? No, we can just use public but we need a preview bypass.
    // Assuming backend will be updated to handle ?preview=true on the public route if the token exists, or we just rely on client-side fetching for preview.
    // For now, we pass preview flag to the backend.
    const res = await fetch(`${getApiBaseUrl()}/api/cms/pages/public/home?domain=${encodeURIComponent(domain)}&preview=${isPreview}`, { 
      next: { revalidate: isPreview ? 0 : 60 } 
    });
    
    if (res.ok) {
      cmsData = await res.json();
    }
  } catch (error) {
    console.error('Failed to fetch CMS data:', error);
  }

  return <HomeClient cmsData={cmsData} />;
}
