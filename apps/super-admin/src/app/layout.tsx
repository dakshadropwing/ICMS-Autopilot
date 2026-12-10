import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { MaintenanceNotice } from "@uniex/shared-ui";

export const metadata: Metadata = {
  title: "ICMS-AUTOPILOT Super Admin — ShippySoft Technologies",
  description: "ICMS-AUTOPILOT (International Courier Management System) Super Admin Console by ShippySoft Technologies Pvt Ltd",
};

const THEME_BOOT = `try{var t=localStorage.getItem('sa_theme');if(t==='light'||t==='dark'||t==='glass')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        {/* Apply the stored theme (light | dark | glass) before first paint, on every page incl. /login */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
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

