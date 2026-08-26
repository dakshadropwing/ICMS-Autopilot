import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import { AuthProvider } from "@/contexts/AuthContext";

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

export const metadata: Metadata = {
  title: "UniEx Express — International Courier & Freight",
  description: "Ship worldwide from India with real-time rates, live tracking, and door-to-door pickup. DHL, FedEx, Aramex & UPS in 30 seconds.",
  keywords: "international courier, shipping from India, DHL, FedEx, Aramex, UPS, parcel tracking",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "UniEx",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <head>
        <meta name="theme-color" content="#2C6E35" />
        <link rel="apple-touch-icon" href="/images/icon-192.png" />
      </head>
      <body
        className="bg-white text-[#171A17] antialiased"
        style={{ fontFamily: "var(--font-inter), 'Inter', system-ui, sans-serif" }}
      >
        <AuthProvider>
          <NavbarClient />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
