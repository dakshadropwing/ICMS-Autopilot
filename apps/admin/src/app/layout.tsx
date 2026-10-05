import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";
import { FeatureFlagsProvider } from "@/contexts/FeatureFlagsContext";
import ScrollToTop from "@/components/ScrollToTop";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});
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
  title: "Admin Panel — UniEx",
  description: "UniEx Operations Admin",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="bg-[#F4F6F8] text-[#171A17] antialiased">
        <TenantConfigProvider>
          <FeatureFlagsProvider>
            <AuthProvider>
              <ScrollToTop />
              {children}
            </AuthProvider>
          </FeatureFlagsProvider>
        </TenantConfigProvider>
      </body>
    </html>
  );
}
