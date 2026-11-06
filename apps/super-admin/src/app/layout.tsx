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
  title: "ICMS Super Admin — ShippySoft Technologies",
  description: "ICMS (International Courier Management System) Super Admin Console by ShippySoft Technologies Pvt Ltd",
};

const THEME_BOOT = `try{var t=localStorage.getItem('sa_theme');if(t==='light'||t==='dark'||t==='glass')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${plusJakarta.variable}`} suppressHydrationWarning>
      <head>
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

