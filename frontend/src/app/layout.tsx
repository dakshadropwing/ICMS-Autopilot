import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space",
  display: "swap",
});

import { headers } from "next/headers";
import { getApiBaseUrl } from "@/lib/api";

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const domain = headersList.get('host') || 'uniex.santhoshv.xyz';
  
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
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <head>
        <meta name="theme-color" content="#2C6E35" />
      </head>
      <body
        className="bg-white text-[#171A17] antialiased"
        style={{ fontFamily: "var(--font-inter), 'Inter', system-ui, sans-serif" }}
      >
        <TenantConfigProvider>
          <AuthProvider>
            <NavbarClient />
            {children}
          </AuthProvider>
        </TenantConfigProvider>
      </body>
    </html>
  );
}
