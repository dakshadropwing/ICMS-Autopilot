import type { Metadata } from "next";
import "./globals.css";
import { plusJakarta, inter, spaceGrotesk, jetbrainsMono } from "./fonts";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";
import { FeatureFlagsProvider } from "@/contexts/FeatureFlagsContext";
import ScrollToTop from "@/components/ScrollToTop";
import MaintenanceGate from "@/components/MaintenanceGate";

export const metadata: Metadata = {
  title: "Operations Console — ICMS-AUTOPILOT",
  description: "ICMS-AUTOPILOT Operations & Dispatch Console",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400;1,600&family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans bg-[#F4F6F8] text-[#171A17] antialiased">
        <TenantConfigProvider>
          <FeatureFlagsProvider>
            <AuthProvider>
              <ScrollToTop />
              <MaintenanceGate />
              {children}
            </AuthProvider>
          </FeatureFlagsProvider>
        </TenantConfigProvider>
      </body>
    </html>
  );
}

