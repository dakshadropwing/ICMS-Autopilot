import { Metadata } from 'next';
import ManifestSection from '../components/ManifestSection';

export const metadata: Metadata = {
  title: 'Dispatch Manifest | UniEx Operations Console',
  description: 'Generate, preview, print, and export official carrier dispatch manifests for air & surface handover.',
};

export default function ManifestPage() {
  return <ManifestSection />;
}
