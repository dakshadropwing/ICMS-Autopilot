import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Super Admin — UniEx Platform",
  description: "UniEx Super Admin Console",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="bg-[#090C10] text-white antialiased">
        <TenantConfigProvider>
          <AuthProvider>
            {children}
          </AuthProvider>
        </TenantConfigProvider>
      </body>
    </html>
  );
}
