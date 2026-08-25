import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import { AuthProvider } from "@/contexts/AuthContext";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "UniEx Express International Courier",
  description: "Ship Worldwide from India with Fast, Reliable Rates",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={inter.className + " bg-white text-gray-900"}>
        <AuthProvider>
          <NavbarClient />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
