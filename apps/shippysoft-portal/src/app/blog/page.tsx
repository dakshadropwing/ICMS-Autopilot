'use client';

import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Calendar, Clock, ArrowRight,
  BookOpen, Sparkles, CheckCircle2, HelpCircle,
  X, ArrowUpRight, Truck,
} from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fadeUp, staggerContainer, staggerItem, VIEW_ONCE } from '@/lib/motion';
import { blogApi } from '@uniex/api-client';
import type { BlogPost as ApiBlogPost } from '@uniex/api-client';

const FALLBACK_IMAGE = '/images/services_cargo_fleet.jpg';
const isRemoteUrl = (src?: string | null) => !!src && /^https?:\/\//.test(src);

function estimateReadTime(content: string): string {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.round(words / 200))} min read`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}

export default function BlogPage() {
  const [posts, setPosts] = useState<ApiBlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All Articles');
  const [searchQuery, setSearchQuery] = useState('');
  const [activePost, setActivePost] = useState<ApiBlogPost | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  useEffect(() => {
    blogApi.list()
      .then(setPosts)
      .catch(() => setLoadError('Could not load articles right now. Please try again shortly.'))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(posts.map((p) => p.category).filter(Boolean))) as string[];
    return ['All Articles', ...unique];
  }, [posts]);

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      const matchesCategory = selectedCategory === 'All Articles' || post.category === selectedCategory;
      const q = searchQuery.toLowerCase();
      const tagList = (post.tags || '').split(',').map((t) => t.trim().toLowerCase());
      const matchesSearch =
        !q ||
        post.title.toLowerCase().includes(q) ||
        (post.excerpt || '').toLowerCase().includes(q) ||
        tagList.some((t) => t.includes(q));
      return matchesCategory && matchesSearch;
    });
  }, [posts, selectedCategory, searchQuery]);

  const featuredPost = posts[0];

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (newsletterEmail.trim()) {
      setNewsletterSubscribed(true);
      setNewsletterEmail('');
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FBF9] font-sans selection:bg-brand selection:text-white">
      {/* ── HERO SECTION ───────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-[#0A1D0D] py-16 text-white lg:py-24 fx fx-dark-mesh fx-grain fx-drift">
        <div className="absolute inset-0 z-0">
          <Image
            src="/images/services_cargo_fleet.jpg"
            alt="International Logistics & Shipping Blog"
            fill
            sizes="100vw"
            className="object-cover opacity-20"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#071709]/95 via-[#0C2510]/85 to-transparent" />
        </div>

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div variants={staggerContainer} initial="hidden" animate="show" className="max-w-3xl">
            <motion.div variants={staggerItem}>
              <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-medium uppercase tracking-widest text-emerald-300">
                <BookOpen size={13} className="text-emerald-300" />
                UniEx Shipping Intelligence & Guides
              </span>
            </motion.div>

            <motion.h1 variants={staggerItem} className="mb-5 text-4xl font-medium tracking-tight text-white sm:text-5xl lg:text-6xl">
              Insights, Guides & <br />
              <span className="text-[var(--accent-gold)]">Global Shipping Advice.</span>
            </motion.h1>

            <motion.p variants={staggerItem} className="mb-8 text-base leading-relaxed text-emerald-100/80 sm:text-lg">
              Expert guides on university documents, customs clearance, export compliance, packaging tips, and cross-border freight savings.
            </motion.p>

            <motion.div variants={staggerItem} className="relative max-w-xl">
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-300/70" />
              <input
                type="text"
                placeholder="Search articles, customs rules, university guides, packaging..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-2xl border border-white/20 bg-white/10 py-3.5 pl-12 pr-4 text-sm text-white placeholder-emerald-100/50 backdrop-blur-md transition-all focus:border-emerald-400 focus:bg-white/15 focus:outline-hidden"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-emerald-300 hover:text-white">
                  Clear
                </button>
              )}
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ── CATEGORY PILLS BAR ─────────────────────────────────────── */}
      {categories.length > 1 && (
        <section className="sticky top-16 z-30 border-b border-hairline bg-white/90 backdrop-blur-md">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-3.5">
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`shrink-0 rounded-xl px-4 py-2 text-xs font-medium transition-all ${
                      active ? 'bg-brand text-white shadow-xs' : 'border border-hairline bg-[#F9FBF9] text-ink-soft hover:border-brand/30 hover:text-ink'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ── MAIN CONTENT ───────────────────────────────────────────── */}
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        {loading ? (
          <div className="py-24 text-center text-ink-soft text-sm">Loading articles…</div>
        ) : loadError ? (
          <div className="rounded-3xl border border-dashed border-hairline bg-white p-12 text-center">
            <HelpCircle size={40} className="mx-auto mb-3 text-ink-soft" />
            <h3 className="text-lg font-medium text-ink">{loadError}</h3>
          </div>
        ) : (
          <>
            {/* Featured Post */}
            {selectedCategory === 'All Articles' && !searchQuery && featuredPost && (
              <motion.div
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={VIEW_ONCE}
                className="mb-14 overflow-hidden rounded-3xl border border-hairline bg-white shadow-lg transition-all hover:shadow-xl"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  <div className="relative min-h-[280px] lg:col-span-6 lg:min-h-[380px]">
                    <Image
                      src={featuredPost.cover_image_url || FALLBACK_IMAGE}
                        unoptimized={isRemoteUrl(featuredPost.cover_image_url)}
                      alt={featuredPost.title}
                      fill
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="object-cover"
                      priority
                    />
                    <div className="absolute left-4 top-4 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-medium uppercase tracking-wider text-white shadow-md">
                      ⭐ Featured Story
                    </div>
                  </div>

                  <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6 lg:p-10">
                    <div>
                      <div className="mb-4 flex flex-wrap items-center gap-3 text-xs font-medium text-ink-soft">
                        {featuredPost.category && (
                          <span className="rounded-lg bg-brand-light px-2.5 py-1 font-medium text-brand">{featuredPost.category}</span>
                        )}
                        <span className="flex items-center gap-1.5">
                          <Calendar size={13} />
                          {formatDate(featuredPost.published_at || featuredPost.created_at)}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock size={13} />
                          {estimateReadTime(featuredPost.content)}
                        </span>
                      </div>

                      <h2 className="mb-4 text-2xl font-medium tracking-tight text-ink sm:text-3xl">{featuredPost.title}</h2>
                      <p className="mb-6 text-sm leading-relaxed text-ink-soft">{featuredPost.excerpt}</p>
                    </div>

                    <div>
                      <div className="mb-6 flex items-center justify-between border-t border-hairline pt-6">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light text-xs font-medium text-brand">
                            {(featuredPost.author_name || 'U').charAt(0)}
                          </div>
                          <div>
                            <p className="text-xs font-medium text-ink">{featuredPost.author_name || 'UniEx Team'}</p>
                          </div>
                        </div>

                        <button
                          onClick={() => setActivePost(featuredPost)}
                          className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-medium text-white shadow-xs transition-all hover:bg-brand-dark"
                        >
                          <span>Read Guide</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Section Header */}
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-2xl font-medium tracking-tight text-ink">
                  {searchQuery
                    ? `Search Results for "${searchQuery}" (${filteredPosts.length})`
                    : selectedCategory === 'All Articles'
                    ? 'Latest Articles & Guides'
                    : `${selectedCategory} (${filteredPosts.length})`}
                </h2>
                <p className="text-xs font-normal text-ink-soft">Up-to-date shipping knowledge curated by logistics and customs experts.</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-normal text-ink-soft">
                <span>Showing {filteredPosts.length} {filteredPosts.length === 1 ? 'post' : 'posts'}</span>
              </div>
            </div>

            {/* Posts Grid */}
            {filteredPosts.length > 0 ? (
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
                {filteredPosts.map((post) => (
                  <motion.article
                    key={post.id}
                    variants={fadeUp}
                    initial="hidden"
                    whileInView="show"
                    viewport={VIEW_ONCE}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-hairline bg-white shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-lg"
                  >
                    <div className="relative h-48 w-full overflow-hidden bg-gray-100">
                      <Image
                        src={post.cover_image_url || FALLBACK_IMAGE}
                        unoptimized={isRemoteUrl(post.cover_image_url)}
                        alt={post.title}
                        fill
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      {post.category && (
                        <div className="absolute left-3 top-3">
                          <span className="rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-medium text-brand shadow-xs backdrop-blur-xs">
                            {post.category}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-6">
                      <div>
                        <div className="mb-3 flex items-center gap-3 text-[11px] font-normal text-ink-soft">
                          <span className="flex items-center gap-1">
                            <Calendar size={12} />
                            {formatDate(post.published_at || post.created_at)}
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1">
                            <Clock size={12} />
                            {estimateReadTime(post.content)}
                          </span>
                        </div>

                        <h3 className="mb-2 text-lg font-medium leading-snug text-ink transition-colors group-hover:text-brand">{post.title}</h3>
                        <p className="mb-4 text-xs font-normal leading-relaxed text-ink-soft line-clamp-3">{post.excerpt}</p>
                      </div>

                      <div>
                        {post.tags && (
                          <div className="mb-4 flex flex-wrap gap-1.5">
                            {post.tags.split(',').slice(0, 2).map((t) => (
                              <span key={t} className="rounded-md bg-[#F4F6F4] px-2 py-0.5 text-[10px] font-normal text-ink-soft">
                                #{t.trim()}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between border-t border-hairline pt-4">
                          <div className="flex items-center gap-2">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-light text-[10px] font-medium text-brand">
                              {(post.author_name || 'U').charAt(0)}
                            </div>
                            <span className="text-xs font-normal text-ink">{post.author_name || 'UniEx Team'}</span>
                          </div>

                          <button
                            onClick={() => setActivePost(post)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-brand transition-colors hover:text-brand-dark"
                          >
                            <span>Read</span>
                            <ArrowUpRight size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.article>
                ))}
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-hairline bg-white p-12 text-center">
                <HelpCircle size={40} className="mx-auto mb-3 text-ink-soft" />
                <h3 className="text-lg font-medium text-ink">{posts.length === 0 ? 'No articles published yet' : 'No matching articles found'}</h3>
                <p className="mt-1 text-xs text-ink-soft">
                  {posts.length === 0 ? 'Check back soon for shipping guides and updates.' : 'Try adjusting your search keywords or explore another category.'}
                </p>
                {posts.length > 0 && (
                  <button
                    onClick={() => { setSearchQuery(''); setSelectedCategory('All Articles'); }}
                    className="mt-4 rounded-xl bg-brand px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-brand-dark"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {/* ── RATE CALCULATOR CALLOUT BANNER ───────────────────────── */}
        <section className="mt-16 overflow-hidden rounded-3xl border border-brand/20 bg-gradient-to-r from-[#0C2510] to-[#17451E] p-8 text-white shadow-lg lg:p-12">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8">
              <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-medium text-emerald-300">
                <Truck size={14} />
                Ready to Ship?
              </span>
              <h3 className="mb-3 text-2xl font-medium tracking-tight text-white sm:text-3xl">Get Instant Live Rates for 220+ Countries</h3>
              <p className="max-w-2xl text-xs leading-relaxed text-emerald-100/80 sm:text-sm">
                Compare official DHL, FedEx, UPS & Aramex pricing in under 30 seconds. Includes free doorstep pickup across India and zero hidden fees.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:col-span-4 lg:justify-end">
              <Link href="/#rate-calculator" className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-xs font-medium text-[#0A1D0D] shadow-md transition-all hover:bg-emerald-50">
                <span>Calculate Rates</span>
                <ArrowRight size={14} />
              </Link>
              <Link href="/book" className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-6 py-3.5 text-xs font-medium text-white backdrop-blur-xs transition-all hover:bg-white/20">
                <span>Book Pickup</span>
              </Link>
            </div>
          </div>
        </section>

        {/* ── NEWSLETTER SUBSCRIPTION ──────────────────────────────── */}
        <section className="mt-12 rounded-3xl border border-hairline bg-white p-8 text-center sm:p-12">
          <div className="mx-auto max-w-xl">
            <span className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-brand">
              <Sparkles size={13} />
              Stay Ahead of Customs & Tariffs
            </span>
            <h3 className="mb-3 text-xl font-medium tracking-tight text-ink sm:text-2xl">Subscribe to UniEx Logistics Dispatch</h3>
            <p className="mb-6 text-xs leading-relaxed text-ink-soft">
              Monthly digests of customs regulation updates, carrier fuel surcharge shifts, student discounts, and international shipping tips.
            </p>

            {newsletterSubscribed ? (
              <div className="inline-flex items-center gap-2 rounded-2xl border border-brand/20 bg-brand-light px-5 py-3 text-xs font-medium text-brand">
                <CheckCircle2 size={16} />
                Thank you! You are subscribed to our monthly updates.
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="email"
                  required
                  placeholder="Enter your email address"
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  className="flex-1 rounded-2xl border border-hairline bg-[#F9FBF9] px-4 py-3 text-xs text-ink placeholder-ink-soft focus:border-brand focus:bg-white focus:outline-hidden"
                />
                <button type="submit" className="rounded-2xl bg-brand px-6 py-3 text-xs font-medium text-white shadow-xs transition-all hover:bg-brand-dark">
                  Subscribe
                </button>
              </form>
            )}
          </div>
        </section>
      </main>

      {/* ── ARTICLE MODAL / FULL READER ────────────────────────────── */}
      <AnimatePresence>
        {activePost && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 lg:p-10">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActivePost(null)}
              className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-hairline bg-white shadow-2xl"
            >
              <div className="relative h-56 w-full sm:h-72">
                <Image src={activePost.cover_image_url || FALLBACK_IMAGE} unoptimized={isRemoteUrl(activePost.cover_image_url)} alt={activePost.title} fill className="object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

                <button
                  onClick={() => setActivePost(null)}
                  className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition-transform hover:scale-110"
                >
                  <X size={18} />
                </button>

                <div className="absolute bottom-4 left-6 right-6">
                  {activePost.category && (
                    <span className="mb-2 inline-block rounded-md bg-brand px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-white">
                      {activePost.category}
                    </span>
                  )}
                  <h2 className="text-xl font-medium leading-tight text-white sm:text-2xl">{activePost.title}</h2>
                </div>
              </div>

              <div className="p-6 sm:p-8">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4 text-xs font-normal text-ink-soft">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-light text-xs font-medium text-brand">
                      {(activePost.author_name || 'U').charAt(0)}
                    </div>
                    <div>
                      <p className="font-medium text-ink">{activePost.author_name || 'UniEx Team'}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1">
                      <Calendar size={13} />
                      {formatDate(activePost.published_at || activePost.created_at)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={13} />
                      {estimateReadTime(activePost.content)}
                    </span>
                  </div>
                </div>

                {activePost.excerpt && <p className="mb-6 text-sm font-normal leading-relaxed text-ink">{activePost.excerpt}</p>}

                <div className="space-y-4 text-xs leading-relaxed text-ink-soft whitespace-pre-line">{activePost.content}</div>

                {activePost.tags && (
                  <div className="mt-8 flex flex-col gap-4 border-t border-hairline pt-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-1.5">
                      {activePost.tags.split(',').map((t) => (
                        <span key={t} className="rounded-lg bg-[#F4F6F4] px-2.5 py-1 text-[11px] font-normal text-ink-soft">
                          #{t.trim()}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-3">
                      <Link
                        href="/#rate-calculator"
                        onClick={() => setActivePost(null)}
                        className="rounded-xl bg-brand px-4 py-2 text-xs font-medium text-white shadow-xs transition-all hover:bg-brand-dark"
                      >
                        Check Live Rates
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Footer />
      <WhatsAppButton />
    </div>
  );
}
