'use client';

import { useState, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Calendar, Clock, User, ArrowRight, Tag,
  BookOpen, Sparkles, CheckCircle2, ChevronRight,
  Share2, X, ArrowUpRight, ShieldCheck, Truck, HelpCircle
} from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fadeUp, staggerContainer, staggerItem, VIEW_ONCE } from '@/lib/motion';

interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  readTime: string;
  date: string;
  author: {
    name: string;
    role: string;
    avatar?: string;
  };
  image: string;
  featured?: boolean;
  tags: string[];
  content: {
    intro: string;
    sections: {
      heading: string;
      body: string;
      bulletPoints?: string[];
    }[];
    takeaways: string[];
  };
}

const CATEGORIES = [
  'All Articles',
  'University Express',
  'Customs & Compliance',
  'Packaging & Care',
  'Courier Insights',
  'E-Commerce & Cargo',
];

const BLOG_POSTS: BlogPost[] = [
  {
    id: '1',
    slug: 'university-transcript-shipping-guide-2026',
    title: 'Complete 2026 Guide: Sending University Transcripts & Documents to USA, UK & Canada',
    excerpt: 'Everything Indian students need to know about courier deadlines, sealed envelope requirements, university-specific addresses, and discounted student air tariffs.',
    category: 'University Express',
    readTime: '5 min read',
    date: 'Sep 08, 2026',
    featured: true,
    author: {
      name: 'Rohan Sharma',
      role: 'Head of Student Logistics',
    },
    image: '/images/express_air_cargo.jpg',
    tags: ['University Express', 'Study Abroad', 'WES Evaluation', 'Document Courier'],
    content: {
      intro: 'When applying for Fall or Spring admissions in US, UK, Canadian, or European universities, courier delays or damaged transcripts can jeopardize your application. Here is our field-tested checklist for flawless university document dispatch.',
      sections: [
        {
          heading: '1. Official Sealed Envelopes & Registrar Stamp',
          body: 'Most international universities and credential evaluators like WES (World Education Services) strictly mandate that academic transcripts must arrive in an officially sealed envelope with the university registrar’s signature or stamp across the flap seal.',
          bulletPoints: [
            'Do not break or tamper with the registrar’s flap seal after collection.',
            'Ensure the transcript envelope is placed inside a waterproof rigid courier document pouch.',
            'Write your University Application Reference Number / WES Reference on the outer package.',
          ],
        },
        {
          heading: '2. Choosing Between Express Priority vs Standard Economy',
          body: 'For critical application deadlines, always select priority air express options (2–4 business days) with end-to-end milestone signature proof. UniEx provides special student rates that match express speeds at up to 40% discount.',
        },
        {
          heading: '3. Real-Time Tracking & University Receipt Verification',
          body: 'Always confirm the delivery time against the university admissions office local working hours. Once delivered, international carriers provide digital proof of delivery including the exact recipient staff name.',
        },
      ],
      takeaways: [
        'Always obtain transcripts in sealed, stamped envelopes from your college registrar.',
        'Clearly mention your Student Application ID / WES Reference number.',
        'Book at least 7 to 10 days before your final university admission cutoff date.',
      ],
    },
  },
  {
    id: '2',
    slug: 'volumetric-weight-vs-actual-weight-explained',
    title: 'Volumetric vs Actual Weight: How International Couriers Calculate Freight Rates',
    excerpt: 'Demystifying the dimensional weight formula (L × W × H ÷ 5000) and practical packing strategies to avoid unexpected courier billing surcharges.',
    category: 'Packaging & Care',
    readTime: '4 min read',
    date: 'Aug 28, 2026',
    author: {
      name: 'Priya Sundaram',
      role: 'Operations Lead',
    },
    image: '/images/travel_baggage_packing.jpg',
    tags: ['Freight Rates', 'Volumetric Weight', 'Packing Tips', 'Cost Savings'],
    content: {
      intro: 'Have you ever shipped a lightweight box filled with clothes or snacks and received a higher courier quote than expected? The difference lies in chargeable volumetric weight.',
      sections: [
        {
          heading: 'The Universal Volumetric Formula',
          body: 'Airlines have limited cargo hold volume. A large, light box takes up valuable air freight space. The standard courier formula is:\n\nChargeable Weight = Max(Actual Gross Weight, (Length × Width × Height in cm) / 5000)',
          bulletPoints: [
            'Length, width, and height are measured in centimeters at outer box extremes.',
            'The quotient yields volumetric weight in kilograms.',
            'Couriers always bill the higher value between actual physical weight and volumetric weight.',
          ],
        },
        {
          heading: 'How to Minimise Volumetric Billing',
          body: 'Use snug, custom-fit 5-ply corrugated cartons. Avoid oversized empty boxes filled with excessive void fill. For garments, bedding, and plush items, vacuum-seal compression bags can reduce box size by over 50%.',
        },
      ],
      takeaways: [
        'Measure your package dimensions in centimeters before booking.',
        'Use vacuum compression bags for fabrics, winter wear, and soft goods.',
        'Cut down carton corner heights to fit the exact contents snugly.',
      ],
    },
  },
  {
    id: '3',
    slug: 'csb-v-customs-clearance-indian-exports',
    title: 'Understanding CSB-V Customs Clearance for Indian E-Commerce & Commercial Shipments',
    excerpt: 'A comprehensive guide to Courier Shipping Bill V (CSB-V), GST input tax credit (ITC) eligibility, and required KYC documentation for hassle-free exports.',
    category: 'Customs & Compliance',
    readTime: '6 min read',
    date: 'Aug 19, 2026',
    author: {
      name: 'Karthik Subramanian',
      role: 'Customs Compliance Officer',
    },
    image: '/images/customs_documentation.jpg',
    tags: ['CSB-V', 'Export Compliance', 'GST Refund', 'Customs Clearance'],
    content: {
      intro: 'Commercial exports valued up to INR 10,00,000 per consignment can be cleared through express courier mode under CSB-V regulations. Here is how Indian exporters leverage this simplified mechanism.',
      sections: [
        {
          heading: 'What is CSB-V?',
          body: 'Courier Shipping Bill V (CSB-V) is an electronic shipping bill filed by authorized express operators on behalf of exporters on the Indian Customs EDI system. It enables exporters to claim RoDTEP, RoSCTL, and GST refunds.',
          bulletPoints: [
            'Mandatory requirements: Valid IEC (Import Export Code) and GSTIN.',
            'Itemized commercial invoice with 8-digit HSN codes.',
            'AD Code (Authorized Dealer Code) registration at port of dispatch.',
          ],
        },
        {
          heading: 'Essential Document Checklist for Export',
          body: 'Ensure every item description is explicit. Avoid vague terms like "samples" or "merchandise". Provide exact material composition, quantity, and unit invoice value in foreign currency.',
        },
      ],
      takeaways: [
        'CSB-V is ideal for direct-to-consumer (D2C) brands and small business exporters.',
        'Ensure AD Code is linked to your bank account for automated drawback processing.',
        'Always provide exact HSN codes and commercial invoice declarations.',
      ],
    },
  },
  {
    id: '4',
    slug: 'dhl-vs-fedex-vs-ups-aramex-comparison',
    title: 'DHL vs FedEx vs UPS vs Aramex: Which Courier is Best for Your Destination?',
    excerpt: 'An unbiased comparison of carrier networks across North America, Europe, Middle East, and Asia Pacific to help you pick speed, reliability, or economy.',
    category: 'Courier Insights',
    readTime: '5 min read',
    date: 'Aug 10, 2026',
    author: {
      name: 'Aravind Menon',
      role: 'Senior Logistics Analyst',
    },
    image: '/images/services_cargo_fleet.jpg',
    tags: ['Courier Comparison', 'DHL', 'FedEx', 'UPS', 'Aramex'],
    content: {
      intro: 'Each global courier has regional strongholds where its hub infrastructure and ground fleets outperform competitors. Here is how to select the right partner carrier for your route.',
      sections: [
        {
          heading: 'Regional Carrier Strengths',
          body: 'Depending on the recipient country, different networks offer distinct advantages:',
          bulletPoints: [
            'Europe & UK: DHL Express leads with extensive Leipzig & East Midlands air hubs.',
            'USA & Americas: FedEx & UPS offer deepest domestic zip-code reach and rapid customs hubs.',
            'Middle East & GCC (UAE, Saudi Arabia, Qatar): Aramex provides unbeatable domestic last-mile coverage.',
            'Australia & New Zealand: DHL Express and FedEx offer daily direct flights from Southeast Asian gateways.',
          ],
        },
        {
          heading: 'Multi-Courier Tariff Engine Advantage',
          body: 'Rather than binding your business to a single provider, UniEx aggregates live tariff cards across all 4 giants so you always pick the fastest or most economical option on any given day.',
        },
      ],
      takeaways: [
        'Pick DHL for European and Southeast Asian express deliveries.',
        'Pick FedEx or UPS for USA priority and B2B commercial loads.',
        'Pick Aramex for cost-effective Middle East and GCC deliveries.',
      ],
    },
  },
  {
    id: '5',
    slug: 'shipping-homemade-food-snacks-abroad-checklist',
    title: 'How to Ship Homemade Food, Sweets & Snacks to USA, UK & Europe Without Delays',
    excerpt: 'Rules on packaging, vacuum sealing, shelf-life declaration, and FDA regulations when sending festival treats and homemade foods to family overseas.',
    category: 'Packaging & Care',
    readTime: '4 min read',
    date: 'Jul 26, 2026',
    author: {
      name: 'Meera Nambiar',
      role: 'Customer Care Specialist',
    },
    image: '/images/doorstep_delivery.jpg',
    tags: ['Food Shipping', 'Diwali Snacks', 'FDA Compliance', 'Vacuum Packing'],
    content: {
      intro: 'Sending traditional sweets, pickles, and homemade snacks to family living abroad is a cherished tradition. However, international food customs are strict. Follow these essential packaging rules.',
      sections: [
        {
          heading: 'Acceptable vs Prohibited Food Items',
          body: 'Non-perishable, cooked, dry items are generally permitted:',
          bulletPoints: [
            'Permitted: Dry sweets (ladoo, mysore pak), savory snacks (murukku, mixture), homemade spice powders, vacuum-sealed pickles in leak-proof jars.',
            'Strictly Prohibited: Fresh meat/poultry products, fresh dairy items (milk, paneer), unsealed fresh fruits/vegetables, liquids in unapproved plastic pouches.',
          ],
        },
        {
          heading: 'Vacuum Sealing & Commercial Grade Cartons',
          body: 'All food parcels must be double-bagged with commercial vacuum sealers to prevent aroma leakage and air moisture ingress during flight altitude pressure shifts.',
        },
      ],
      takeaways: [
        'Only send dry, cooked, non-perishable food products with at least 30-day shelf life.',
        'Use double vacuum sealing for pickles and spice powders.',
        'UniEx provides complimentary food packaging assistance at our Chennai hub.',
      ],
    },
  },
  {
    id: '6',
    slug: 'international-cargo-freight-optimization-d2c',
    title: '5 Ways D2C Brands Can Cut International Shipping Costs by 35%',
    excerpt: 'Proven logistics tactics for Indian direct-to-consumer brands: batch consolidations, smart tariff zoning, automated AWB generation, and returns management.',
    category: 'E-Commerce & Cargo',
    readTime: '7 min read',
    date: 'Jul 14, 2026',
    author: {
      name: 'Rohan Sharma',
      role: 'Head of Student Logistics',
    },
    image: '/images/about_logistics_hub.jpg',
    tags: ['D2C Shipping', 'E-Commerce', 'Freight Optimization', 'Global Sales'],
    content: {
      intro: 'Cross-border e-commerce is the fastest growing segment for Indian apparel, handicraft, and Ayurvedic wellness brands. Here is how leading exporters protect their gross margins.',
      sections: [
        {
          heading: '1. Zone-Based Carrier Routing',
          body: 'Instead of shipping all orders through one carrier, dynamic tariff routing assigns each parcel to the lowest-cost tier for that specific destination zip code and weight bracket.',
        },
        {
          heading: '2. Standardized Packaging Box Dimensions',
          body: 'Custom-tailored lightweight corrugated boxes eliminate dead weight and volumetric rounding surcharges.',
        },
        {
          heading: '3. Automated Digital Waybills & CSB-V Filing',
          body: 'Eliminate manual paperwork errors that cause customs holds at gateway airports like Chennai (MAA), Mumbai (BOM), and Delhi (DEL).',
        },
      ],
      takeaways: [
        'Implement automated dynamic courier routing for every order.',
        'Right-size your shipping carton dimensions to avoid volumetric penalties.',
        'Leverage CSB-V electronic filing for rapid export clearance.',
      ],
    },
  },
];

export default function BlogPage() {
  const [selectedCategory, setSelectedCategory] = useState('All Articles');
  const [searchQuery, setSearchQuery] = useState('');
  const [activePost, setActivePost] = useState<BlogPost | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  // Filter posts
  const filteredPosts = useMemo(() => {
    return BLOG_POSTS.filter((post) => {
      const matchesCategory =
        selectedCategory === 'All Articles' || post.category === selectedCategory;
      const matchesSearch =
        post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        post.excerpt.toLowerCase().includes(searchQuery.toLowerCase()) ||
        post.tags.some((tag) => tag.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesCategory && matchesSearch;
    });
  }, [selectedCategory, searchQuery]);

  const featuredPost = BLOG_POSTS.find((p) => p.featured) || BLOG_POSTS[0];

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
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="show"
            className="max-w-3xl"
          >
            <motion.div variants={staggerItem}>
              <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-300">
                <BookOpen size={13} className="text-emerald-300" />
                UniEx Shipping Intelligence & Guides
              </span>
            </motion.div>

            <motion.h1
              variants={staggerItem}
              className="mb-5 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl"
            >
              Insights, Guides & <br />
              <span className="text-emerald-300">Global Shipping Advice.</span>
            </motion.h1>

            <motion.p
              variants={staggerItem}
              className="mb-8 text-base leading-relaxed text-emerald-100/80 sm:text-lg"
            >
              Expert guides on university documents, customs clearance, export compliance, packaging tips, and cross-border freight savings.
            </motion.p>

            {/* Search Bar */}
            <motion.div variants={staggerItem} className="relative max-w-xl">
              <Search
                size={18}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-300/70"
              />
              <input
                type="text"
                placeholder="Search articles, customs rules, university guides, packaging..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-2xl border border-white/20 bg-white/10 py-3.5 pl-12 pr-4 text-sm text-white placeholder-emerald-100/50 backdrop-blur-md transition-all focus:border-emerald-400 focus:bg-white/15 focus:outline-hidden"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-300 hover:text-white"
                >
                  Clear
                </button>
              )}
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ── CATEGORY PILLS BAR ─────────────────────────────────────── */}
      <section className="sticky top-16 z-30 border-b border-hairline bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-3.5">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                    active
                      ? 'bg-brand text-white shadow-xs'
                      : 'border border-hairline bg-[#F9FBF9] text-ink-soft hover:border-brand/30 hover:text-ink'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── MAIN CONTENT ───────────────────────────────────────────── */}
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        {/* Featured Post (Only show on 'All Articles' when not searching) */}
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
                  src={featuredPost.image}
                  alt={featuredPost.title}
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                  priority
                />
                <div className="absolute left-4 top-4 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-white shadow-md">
                  ⭐ Featured Story
                </div>
              </div>

              <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6 lg:p-10">
                <div>
                  <div className="mb-4 flex flex-wrap items-center gap-3 text-xs font-semibold text-ink-soft">
                    <span className="rounded-lg bg-brand-light px-2.5 py-1 font-bold text-brand">
                      {featuredPost.category}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Calendar size={13} />
                      {featuredPost.date}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock size={13} />
                      {featuredPost.readTime}
                    </span>
                  </div>

                  <h2 className="mb-4 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                    {featuredPost.title}
                  </h2>

                  <p className="mb-6 text-sm leading-relaxed text-ink-soft">
                    {featuredPost.excerpt}
                  </p>
                </div>

                <div>
                  <div className="mb-6 flex items-center justify-between border-t border-hairline pt-6">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light text-xs font-bold text-brand">
                        {featuredPost.author.name.charAt(0)}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-ink">{featuredPost.author.name}</p>
                        <p className="text-[11px] text-ink-soft">{featuredPost.author.role}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => setActivePost(featuredPost)}
                      className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-dark"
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
            <h2 className="text-2xl font-bold tracking-tight text-ink">
              {searchQuery
                ? `Search Results for "${searchQuery}" (${filteredPosts.length})`
                : selectedCategory === 'All Articles'
                ? 'Latest Articles & Guides'
                : `${selectedCategory} (${filteredPosts.length})`}
            </h2>
            <p className="text-xs font-medium text-ink-soft">
              Up-to-date shipping knowledge curated by logistics and customs experts.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-ink-soft">
            <span>Showing {filteredPosts.length} {filteredPosts.length === 1 ? 'post' : 'posts'}</span>
          </div>
        </div>

        {/* Posts Grid */}
        {filteredPosts.length > 0 ? (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {filteredPosts.map((post, idx) => (
              <motion.article
                key={post.id}
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={VIEW_ONCE}
                className="group flex flex-col overflow-hidden rounded-2xl border border-hairline bg-white shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-lg"
              >
                {/* Image */}
                <div className="relative h-48 w-full overflow-hidden bg-gray-100">
                  <Image
                    src={post.image}
                    alt={post.title}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute left-3 top-3">
                    <span className="rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-bold text-brand shadow-xs backdrop-blur-xs">
                      {post.category}
                    </span>
                  </div>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <div className="mb-3 flex items-center gap-3 text-[11px] font-medium text-ink-soft">
                      <span className="flex items-center gap-1">
                        <Calendar size={12} />
                        {post.date}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Clock size={12} />
                        {post.readTime}
                      </span>
                    </div>

                    <h3 className="mb-2 text-lg font-bold leading-snug text-ink transition-colors group-hover:text-brand">
                      {post.title}
                    </h3>

                    <p className="mb-4 text-xs font-normal leading-relaxed text-ink-soft line-clamp-3">
                      {post.excerpt}
                    </p>
                  </div>

                  <div>
                    {/* Tags */}
                    <div className="mb-4 flex flex-wrap gap-1.5">
                      {post.tags.slice(0, 2).map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-[#F4F6F4] px-2 py-0.5 text-[10px] font-medium text-ink-soft"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between border-t border-hairline pt-4">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-light text-[10px] font-bold text-brand">
                          {post.author.name.charAt(0)}
                        </div>
                        <span className="text-xs font-medium text-ink">{post.author.name}</span>
                      </div>

                      <button
                        onClick={() => setActivePost(post)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand transition-colors hover:text-brand-dark"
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
            <h3 className="text-lg font-bold text-ink">No matching articles found</h3>
            <p className="mt-1 text-xs text-ink-soft">
              Try adjusting your search keywords or explore another category.
            </p>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All Articles');
              }}
              className="mt-4 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-brand-dark"
            >
              Reset Filters
            </button>
          </div>
        )}

        {/* ── RATE CALCULATOR CALLOUT BANNER ───────────────────────── */}
        <section className="mt-16 overflow-hidden rounded-3xl border border-brand/20 bg-gradient-to-r from-[#0C2510] to-[#17451E] p-8 text-white shadow-lg lg:p-12">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8">
              <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
                <Truck size={14} />
                Ready to Ship?
              </span>
              <h3 className="mb-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Get Instant Live Rates for 220+ Countries
              </h3>
              <p className="max-w-2xl text-xs leading-relaxed text-emerald-100/80 sm:text-sm">
                Compare official DHL, FedEx, UPS & Aramex pricing in under 30 seconds. Includes free doorstep pickup across India and zero hidden fees.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:col-span-4 lg:justify-end">
              <Link
                href="/#rate-calculator"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-xs font-bold text-[#0A1D0D] shadow-md transition-all hover:bg-emerald-50"
              >
                <span>Calculate Rates</span>
                <ArrowRight size={14} />
              </Link>
              <Link
                href="/book"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-6 py-3.5 text-xs font-bold text-white backdrop-blur-xs transition-all hover:bg-white/20"
              >
                <span>Book Pickup</span>
              </Link>
            </div>
          </div>
        </section>

        {/* ── NEWSLETTER SUBSCRIPTION ──────────────────────────────── */}
        <section className="mt-12 rounded-3xl border border-hairline bg-white p-8 text-center sm:p-12">
          <div className="mx-auto max-w-xl">
            <span className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
              <Sparkles size={13} />
              Stay Ahead of Customs & Tariffs
            </span>
            <h3 className="mb-3 text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Subscribe to UniEx Logistics Dispatch
            </h3>
            <p className="mb-6 text-xs leading-relaxed text-ink-soft">
              Monthly digests of customs regulation updates, carrier fuel surcharge shifts, student discounts, and international shipping tips.
            </p>

            {newsletterSubscribed ? (
              <div className="inline-flex items-center gap-2 rounded-2xl border border-brand/20 bg-brand-light px-5 py-3 text-xs font-bold text-brand">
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
                <button
                  type="submit"
                  className="rounded-2xl bg-brand px-6 py-3 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-dark"
                >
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
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActivePost(null)}
              className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            />

            {/* Modal Body */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-hairline bg-white shadow-2xl"
            >
              {/* Top Banner Image */}
              <div className="relative h-56 w-full sm:h-72">
                <Image
                  src={activePost.image}
                  alt={activePost.title}
                  fill
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

                <button
                  onClick={() => setActivePost(null)}
                  className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition-transform hover:scale-110"
                >
                  <X size={18} />
                </button>

                <div className="absolute bottom-4 left-6 right-6">
                  <span className="mb-2 inline-block rounded-md bg-brand px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                    {activePost.category}
                  </span>
                  <h2 className="text-xl font-bold leading-tight text-white sm:text-2xl">
                    {activePost.title}
                  </h2>
                </div>
              </div>

              {/* Article Content */}
              <div className="p-6 sm:p-8">
                {/* Meta */}
                <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4 text-xs font-medium text-ink-soft">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-light text-xs font-bold text-brand">
                      {activePost.author.name.charAt(0)}
                    </div>
                    <div>
                      <p className="font-bold text-ink">{activePost.author.name}</p>
                      <p className="text-[10px] text-ink-soft">{activePost.author.role}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1">
                      <Calendar size={13} />
                      {activePost.date}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={13} />
                      {activePost.readTime}
                    </span>
                  </div>
                </div>

                {/* Intro */}
                <p className="mb-6 text-sm font-medium leading-relaxed text-ink">
                  {activePost.content.intro}
                </p>

                {/* Key Takeaways Box */}
                {activePost.content.takeaways && (
                  <div className="mb-8 rounded-2xl border border-brand/20 bg-brand-light p-5">
                    <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-dark">
                      <ShieldCheck size={16} />
                      Key Takeaways & Quick Action Items
                    </div>
                    <ul className="space-y-2 text-xs text-ink">
                      {activePost.content.takeaways.map((item, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">
                            ✓
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Sections */}
                <div className="space-y-6 text-xs leading-relaxed text-ink-soft">
                  {activePost.content.sections.map((sec, idx) => (
                    <div key={idx} className="space-y-2">
                      <h4 className="text-sm font-bold text-ink">{sec.heading}</h4>
                      <p className="whitespace-pre-line text-xs font-normal text-ink-soft">
                        {sec.body}
                      </p>
                      {sec.bulletPoints && (
                        <ul className="list-disc space-y-1.5 pl-5 pt-1 text-xs text-ink">
                          {sec.bulletPoints.map((bp, bidx) => (
                            <li key={bidx}>{bp}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>

                {/* Tags & Action CTA */}
                <div className="mt-8 flex flex-col gap-4 border-t border-hairline pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap gap-1.5">
                    {activePost.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-lg bg-[#F4F6F4] px-2.5 py-1 text-[11px] font-medium text-ink-soft"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-3">
                    <Link
                      href="/#rate-calculator"
                      onClick={() => setActivePost(null)}
                      className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-dark"
                    >
                      Check Live Rates
                    </Link>
                  </div>
                </div>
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
