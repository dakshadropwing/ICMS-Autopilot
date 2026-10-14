import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Mail, Phone } from 'lucide-react';
import Footer from '@/components/Footer';

export default async function GenericPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (slug === 'privacy' || slug === 'privacy-policy') {
    redirect('/privacy');
  }

  if (slug === 'terms' || slug === 'terms-and-conditions' || slug === 'terms-of-service') {
    redirect('/terms');
  }

  if (slug === 'about') {
    redirect('/about');
  }

  if (slug === 'contact') {
    redirect('/contact');
  }

  const title = slug.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col justify-between">
      <div>
        <section className="bg-gradient-to-b from-[#0F2B13] to-[#1D4F24] text-white py-16 px-4">
          <div className="max-w-4xl mx-auto">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-white/60 hover:text-white text-sm mb-6 transition-colors"
            >
              <ArrowLeft size={14} /> Home
            </Link>
            <h1 className="text-4xl font-medium">{title}</h1>
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-4 py-16">
          <div className="bg-gray-50 border border-gray-100 rounded-2xl p-8 lg:p-12">
            <p className="text-gray-600 leading-relaxed mb-6">
              This page is under construction. Our team is working on bringing you the best content for{' '}
              <strong>{title}</strong>. Please check back soon or reach out to us directly.
            </p>

            <div className="flex flex-wrap gap-4">
              <a
                href="mailto:uniexam@gmail.com"
                className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors"
              >
                <Mail size={14} /> Email Us
              </a>
              <a
                href="tel:+919600879666"
                className="inline-flex items-center gap-2 border border-[#2C6E35] text-[#2C6E35] hover:bg-[#2C6E35] hover:text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors"
              >
                <Phone size={14} /> Call Us
              </a>
            </div>
          </div>
        </section>
      </div>
      <Footer />
    </div>
  );
}

export function generateStaticParams() {
  return [
    { slug: 'about' },
    { slug: 'contact' },
    { slug: 'privacy' },
    { slug: 'terms' }
  ];
}
