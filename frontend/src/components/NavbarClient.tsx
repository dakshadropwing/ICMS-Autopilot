'use client';

import Link from "next/link";
import { Phone, Mail, LogOut, Menu, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, usePathname } from "next/navigation";
import { useState } from "react";

const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About' },
  { href: '/services', label: 'Services' },
  { href: '/track', label: 'Track Shipment' },
  { href: '/contact', label: 'Contact' },
];

export default function NavbarClient() {
  const { isLoggedIn, user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    router.push('/');
    setMobileOpen(false);
  };

  const isActive = (href: string) => href === '/' ? pathname === '/' : pathname.startsWith(href);

  return (
    <>
      {/* ── Topbar ── */}
      <div className="bg-[#125A33] text-white text-xs py-2 px-6 flex justify-between items-center">
        <div className="flex space-x-5 items-center">
          <a href="mailto:uniexam@gmail.com" className="flex items-center space-x-1.5 hover:opacity-80 transition-opacity">
            <Mail size={12} />
            <span>uniexam@gmail.com</span>
          </a>
          <a href="tel:+919600879666" className="flex items-center space-x-1.5 hover:opacity-80 transition-opacity">
            <Phone size={12} />
            <span>+91 96008 79666</span>
          </a>
        </div>
        <div className="flex items-center space-x-4">
          <Link href="/#rate-calculator" className="hover:opacity-80 transition-opacity font-semibold hidden sm:block">Get a Quote</Link>
          <span className="opacity-40 hidden sm:block">|</span>
          <Link href="/contact" className="hover:opacity-80 transition-opacity hidden sm:block">Contact Us</Link>
        </div>
      </div>

      {/* ── Main Navbar ── */}
      <nav className="bg-white border-b border-gray-100 shadow-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-[68px]">

            {/* Logo */}
            <Link href="/" className="flex-shrink-0" onClick={() => setMobileOpen(false)}>
              <svg width="150" height="50" viewBox="0 0 160 54" fill="none" xmlns="http://www.w3.org/2000/svg">
                <text x="2" y="26" fontFamily="Georgia, serif" fontSize="21" fontWeight="900" fill="#1a1a1a" letterSpacing="-0.5">UniEx</text>
                <text x="2" y="41" fontFamily="Georgia, serif" fontSize="15" fontWeight="700" fill="#1a1a1a" letterSpacing="1">Courier</text>
                <text x="2" y="50" fontFamily="Arial, sans-serif" fontSize="5.5" fill="#cc2200" letterSpacing="0.3">USA  UK  AUSTRALIA  CANADA  EUROPE</text>
                <line x1="2" y1="52" x2="138" y2="52" stroke="#125A33" strokeWidth="1.5"/>
              </svg>
            </Link>

            {/* Desktop Nav links */}
            <div className="hidden md:flex items-center space-x-7 font-medium text-sm text-gray-600">
              {NAV_LINKS.map(link => (
                <Link key={link.href} href={link.href}
                  className={`transition-colors ${isActive(link.href) ? 'text-[#125A33] font-semibold' : 'hover:text-[#125A33]'}`}>
                  {link.label}
                </Link>
              ))}
              {isLoggedIn && (
                <Link href="/dashboard" className={`transition-colors ${isActive('/dashboard') ? 'text-[#125A33] font-semibold' : 'hover:text-[#125A33]'}`}>
                  Dashboard
                </Link>
              )}
              {(['superadmin', 'admin', 'operations', 'finance', 'crm'].includes(user?.role ?? '')) && (
                <Link href="/admin" className={`transition-colors ${isActive('/admin') ? 'text-[#125A33] font-semibold' : 'hover:text-[#125A33]'}`}>
                  Admin Panel
                </Link>
              )}
            </div>

            {/* Right: user avatar + mobile menu toggle */}
            <div className="flex items-center gap-3">
              {/* Desktop: user controls */}
              <div className="hidden md:flex items-center gap-2">
                {isLoggedIn ? (
                  <>
                    <Link href="/profile" className="flex items-center space-x-2 bg-gray-100 hover:bg-gray-200 px-3 py-2 rounded-full transition-colors" title="My Profile">
                      <div className="w-7 h-7 bg-[#125A33] rounded-full flex items-center justify-center text-white text-sm font-bold">
                        {user?.full_name?.charAt(0)?.toUpperCase() ?? user?.email?.charAt(0)?.toUpperCase() ?? 'U'}
                      </div>
                      <span className="text-sm font-medium text-gray-700 max-w-[90px] truncate">{user?.email?.split('@')[0]}</span>
                    </Link>
                    <button onClick={handleLogout} className="text-gray-400 hover:text-red-500 p-1.5 rounded transition-colors" title="Logout">
                      <LogOut size={16} />
                    </button>
                  </>
                ) : (
                  <Link href="/login" className="flex items-center space-x-2 bg-gray-100 hover:bg-gray-200 px-3 py-2 rounded-full transition-colors text-sm font-medium text-gray-700">
                    <div className="w-7 h-7 bg-[#125A33] rounded-full flex items-center justify-center text-white">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg>
                    </div>
                    <span>Login</span>
                  </Link>
                )}
              </div>

              {/* Mobile: hamburger */}
              <button onClick={() => setMobileOpen(!mobileOpen)} className="md:hidden p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors">
                {mobileOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="md:hidden bg-white border-t border-gray-100 shadow-lg">
            <div className="max-w-7xl mx-auto px-4 py-4 space-y-1">
              {NAV_LINKS.map(link => (
                <Link key={link.href} href={link.href} onClick={() => setMobileOpen(false)}
                  className={`flex items-center px-4 py-3 rounded-lg text-sm font-medium transition-colors ${isActive(link.href) ? 'bg-green-50 text-[#125A33] font-semibold' : 'text-gray-700 hover:bg-gray-50'}`}>
                  {link.label}
                </Link>
              ))}
              {isLoggedIn && (
                <Link href="/dashboard" onClick={() => setMobileOpen(false)}
                  className={`flex items-center px-4 py-3 rounded-lg text-sm font-medium transition-colors ${isActive('/dashboard') ? 'bg-green-50 text-[#125A33] font-semibold' : 'text-gray-700 hover:bg-gray-50'}`}>
                  Dashboard
                </Link>
              )}
              {(['superadmin', 'admin', 'operations', 'finance', 'crm'].includes(user?.role ?? '')) && (
                <Link href="/admin" onClick={() => setMobileOpen(false)}
                  className={`flex items-center px-4 py-3 rounded-lg text-sm font-medium transition-colors ${isActive('/admin') ? 'bg-green-50 text-[#125A33] font-semibold' : 'text-gray-700 hover:bg-gray-50'}`}>
                  Admin Panel
                </Link>
              )}
              <div className="border-t border-gray-100 pt-3 mt-3">
                {isLoggedIn ? (
                  <div className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 bg-[#125A33] rounded-full flex items-center justify-center text-white text-sm font-bold">
                        {user?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
                      </div>
                      <span className="text-sm font-medium text-gray-700">{user?.email}</span>
                    </div>
                    <button onClick={handleLogout} className="text-red-500 text-sm font-semibold flex items-center gap-1">
                      <LogOut size={14} /> Logout
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-3 px-4">
                    <Link href="/login" onClick={() => setMobileOpen(false)} className="flex-1 bg-[#125A33] text-white text-center py-3 rounded-lg font-semibold text-sm">Login</Link>
                    <Link href="/register" onClick={() => setMobileOpen(false)} className="flex-1 border border-gray-200 text-gray-700 text-center py-3 rounded-lg font-semibold text-sm hover:bg-gray-50">Register</Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </nav>
    </>
  );
}
