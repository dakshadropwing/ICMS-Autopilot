import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Super Admin — UNiEx Platform",
  description: "UNiEx Super Admin Console",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <TenantConfigProvider>
          <AuthProvider>
            {children}
          </AuthProvider>
        </TenantConfigProvider>
      </body>
    </html>
  );
}
