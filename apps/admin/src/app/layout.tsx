import type { Metadata } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import { AuthProvider } from '@/contexts/AuthContext';
import { TenantProvider } from '@/contexts/TenantContext';
import AppLayout from '@/components/AppLayout';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' });

import { getTenantConfig } from '@uniex/tenant-config';
import { headers } from 'next/headers';

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get('host') || undefined;
  const config = await getTenantConfig(host);
  return {
    title: config ? `Admin | ${config.branding.name}` : 'Admin Portal',
    description: 'Tenant administration dashboard for logistics operations',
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
      <body className={`${inter.variable} ${spaceGrotesk.variable} font-sans`}>
        <AuthProvider>
          <TenantProvider>
            <AppLayout>
              {children}
            </AppLayout>
          </TenantProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
