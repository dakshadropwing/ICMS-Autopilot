import type { Metadata } from 'next';
import TrackPage from '../track/page';

export const metadata: Metadata = {
  title: 'Tracking — Live Satellite Air Telemetry | Shippy Soft',
  description: 'Track your international courier shipment in real-time with Shippy Soft. Live milestone updates, transit telemetry, and automated customs status.',
};

export default function TrackingPage() {
  return <TrackPage />;
}
