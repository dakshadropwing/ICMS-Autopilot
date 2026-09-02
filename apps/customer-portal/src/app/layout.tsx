import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { AuthProvider } from '@/contexts/AuthContext';
import { TenantProvider } from '@/contexts/TenantContext';
import AppLayout from '@/components/AppLayout';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

import { getTenantConfig } from '@uniex/tenant-config';
import { headers } from 'next/headers';

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get('host') || undefined;
  const config = await getTenantConfig(host);
  return {
    title: config ? `${config.branding.name} | Customer Portal` : 'Customer Portal',
    description: 'Track and manage your logistics shipments',
    icons: {
      icon: config?.branding.favicon_url || '/favicon.ico'
    }
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans`}>
        <TenantProvider>
          <AuthProvider>
            <AppLayout>
              {children}
            </AppLayout>
          </AuthProvider>
        </TenantProvider>
      </body>
    </html>
  );
}
