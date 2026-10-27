import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { MaintenanceNotice } from "@uniex/shared-ui";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Super Admin — UNIEX Platform",
  description: "UNIEX Super Admin Console",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${plusJakarta.variable}`}>
      <body>
        {/* Note: TenantConfigProvider is intentionally absent here.
            The super-admin app operates in a platform-wide context
            and has no tenant domain to resolve. */}
        <AuthProvider>
          <MaintenanceNotice recoveryHref="/maintenance" recoveryLabel="Open maintenance controls" />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}

