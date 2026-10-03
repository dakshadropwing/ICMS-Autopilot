import type { Metadata } from "next";
import { Manrope, Sora } from "next/font/google";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import ScrollToTop from "@/components/ScrollToTop";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";
import { FeatureFlagsProvider } from "@/contexts/FeatureFlagsContext";

// Body copy: Manrope — a crisp, modern grotesk with excellent readability at
// small sizes (rate tables, form labels).
const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-body",
  display: "swap",
});

// Headings: Sora — a bold geometric display face for hero statements and
// section titles, the "premium travel-site" register this pass is going for.
const sora = Sora({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

import { getApiBaseUrl } from "@/lib/api";
import { Suspense } from "react";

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

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${manrope.variable} ${sora.variable}`}>
      <head>
        <meta name="theme-color" content="#1F7A3D" />
      </head>
      <body
        className="bg-white text-[#171A17] antialiased"
        style={{ fontFamily: "var(--font-body), 'Manrope', system-ui, sans-serif" }}
      >
        <TenantConfigProvider>
          <FeatureFlagsProvider>
            <AuthProvider>
              <ScrollToTop />
              <NavbarClient />
              <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
                {children}
              </Suspense>
            </AuthProvider>
          </FeatureFlagsProvider>
        </TenantConfigProvider>
      </body>
    </html>
  );
}
