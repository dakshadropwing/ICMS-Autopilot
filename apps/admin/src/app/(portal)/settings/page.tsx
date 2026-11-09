'use client';

import { Suspense } from 'react';
import SettingsSection from '../components/SettingsSection';

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SettingsSection />
    </Suspense>
  );
}