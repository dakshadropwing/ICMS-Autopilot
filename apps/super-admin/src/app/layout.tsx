import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Super Admin — UNiEx Platform",
  description: "UNiEx Super Admin Console",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {/* Note: TenantConfigProvider is intentionally absent here.
            The super-admin app operates in a platform-wide context
            and has no tenant domain to resolve. */}
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
