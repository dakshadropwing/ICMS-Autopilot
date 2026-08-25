import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Outfit } from "next/font/google";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import { AuthProvider } from "@/contexts/AuthContext";

const jakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UniEx Express — International Courier & Freight",
  description: "Ship worldwide from India with real-time rates, live tracking, and door-to-door pickup. DHL, FedEx, Aramex & UPS in 30 seconds.",
  keywords: "international courier, shipping from India, DHL, FedEx, Aramex, UPS, parcel tracking",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${jakartaSans.variable} ${outfit.variable}`}>
      <body
        className="bg-white text-[#171A17] antialiased"
        style={{ fontFamily: "var(--font-jakarta), 'Plus Jakarta Sans', 'Outfit', 'Inter', system-ui, sans-serif" }}
      >
        <AuthProvider>
          <NavbarClient />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
