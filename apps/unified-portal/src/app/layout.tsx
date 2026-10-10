import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import ScrollToTop from "@/components/ScrollToTop";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";
import { FeatureFlagsProvider } from "@/contexts/FeatureFlagsContext";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});



import { getApiBaseUrl } from "@/lib/api";
import { Suspense } from "react";
import ParticleBackground from '@/components/ParticleBackground';


export async function generateMetadata(): Promise<Metadata> {
  const domain = process.env.NEXT_PUBLIC_TENANT_DOMAIN || '';
  
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/public/tenant/config?domain=${encodeURIComponent(domain)}`, { next: { revalidate: 60 } });
    if (res.ok) {
      const config = await res.json();
      if (config && config.branding) {
        return {
          title: config.branding.company_name || config.branding.white_label_portal_name || "International Courier & Freight",
          description: config.branding.tagline || "Ship worldwide with real-time rates, live tracking, and door-to-door pickup.",
          manifest: "/manifest.json",
          appleWebApp: {
            capable: true,
            statusBarStyle: "default",
            title: config.branding.white_label_portal_name || "CourierApp",
          },
          other: {
            "mobile-web-app-capable": "yes",
          },
        };
      }
    }
  } catch (error) {}

  return {
    title: "Express — International Courier & Freight",
    description: "Ship worldwide from India with real-time rates, live tracking, and door-to-door pickup.",
    keywords: "international courier, shipping from India, parcel tracking",
    manifest: "/manifest.json",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "Courier",
    },
    other: {
      "mobile-web-app-capable": "yes",
    },
  };
}

import { ThemeProvider } from "@/contexts/ThemeContext";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${outfit.variable}`} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#1F7A3D" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var saved = localStorage.getItem('uniex_portal_theme');
                  var theme = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
                  document.documentElement.setAttribute('data-theme', theme);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body
        className="bg-[var(--bg-page)] text-[var(--text-primary)] antialiased transition-colors duration-200"
        style={{ fontFamily: "var(--font-inter), 'Inter', system-ui, sans-serif" }}
      >
        <ThemeProvider>
          <TenantConfigProvider>
            <FeatureFlagsProvider>
              <AuthProvider>
                <ParticleBackground />
                <ScrollToTop />
                <NavbarClient />
                <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
                  {children}
                </Suspense>
              </AuthProvider>
            </FeatureFlagsProvider>
          </TenantConfigProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
