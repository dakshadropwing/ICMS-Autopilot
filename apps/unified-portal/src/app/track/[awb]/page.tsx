import { redirect } from 'next/navigation';

interface Props {
  params: Promise<{
    awb: string;
  }>;
}

export default async function TrackAwbPage({ params }: Props) {
  const { awb } = await params;
  redirect(`/track?q=${encodeURIComponent(awb || '')}`);
}
