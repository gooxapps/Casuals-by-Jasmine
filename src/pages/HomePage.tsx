import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Gem,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';
import { apiUrl } from '../lib/apiBase';

export function HomePage() {
  const { storefront, loadingStorefront, showToast } = useStore();
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterConsent, setNewsletterConsent] = useState(false);
  const [submittingNewsletter, setSubmittingNewsletter] = useState(false);

  const visibleSections = [...storefront.sections]
    .filter((s) => s.is_visible)
    .sort((a, b) => a.display_order - b.display_order);

  const getSection = (key: string) => visibleSections.find((s) => s.section_key === key);

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setSubmittingNewsletter(true);
    try {
      const res = await fetch(apiUrl('/api/newsletter'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail.trim(), consent: newsletterConsent }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Subscription failed', 'error');
      } else {
        showToast(data.message || 'Thank you for subscribing!', 'success');
        setNewsletterEmail('');
        setNewsletterConsent(false);
      }
    } catch {
      showToast('Unable to subscribe right now.', 'error');
    } finally {
      setSubmittingNewsletter(false);
    }
  };

  const renderBenefitIcon = (iconName: string, title?: string) => {
    if (iconName === 'sparkles' || title?.toLowerCase().includes('fashion')) {
      return (
        <svg viewBox="0 0 32 32" className="w-8 h-8 text-[#D4145A] shrink-0" fill="none">
          <path
            d="M12.5 5.5c.8 1.4 2 2 3.5 2s2.7-.6 3.5-2l2 1.2-1.8 4.8L24.5 25a1.5 1.5 0 0 1-1.4 2H8.9a1.5 1.5 0 0 1-1.4-2l4.8-13.5-1.8-4.8 2-1.2Z"
            fill="currentColor"
          />
          <path d="M12 11.5h8" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    }
    switch (iconName) {
      case 'gem':
        return <Gem className="w-7 h-7 text-[#D4145A] shrink-0" strokeWidth={1.75} />;
      case 'truck':
        return <Truck className="w-7 h-7 text-[#D4145A] shrink-0" strokeWidth={1.75} />;
      case 'shield':
        return <ShieldCheck className="w-7 h-7 text-[#D4145A] shrink-0" strokeWidth={1.75} />;
      default:
        return <Sparkles className="w-7 h-7 text-[#D4145A] shrink-0" strokeWidth={1.75} />;
    }
  };

  const renderSection = (key: string) => {
    const sec = getSection(key);
    if (!sec) return null;
    const cfg = sec.config || {};

    switch (key) {
      case 'hero':
        return (
          <section
            key={sec.id}
            className="relative overflow-hidden bg-[#FCECF3] border-b border-black/6"
          >
            {/* Desktop Center-Right Editorial Hero Image (leaves clean blush space on left & far-right) */}
            <div className="hidden lg:block absolute inset-y-0 left-[25%] right-[13%] pointer-events-none overflow-hidden z-[5]">
              <SafeImage
                src={cfg.desktopImage || '/src/assets/images/cbj_hero_editorial_1795807455832.jpg'}
                alt="Casuals by Jasmine African-Inspired Fashion Collection"
                loading="eager"
                decoding="sync"
                fetchPriority="high"
                className={`w-full h-[124%] -mt-[2%] object-cover ${cfg.imagePosition || 'object-[84%_6%]'}`}
              />
              {/* Seamless blush-pink fades only along empty outer edges so models stay rich and crisp */}
              <div className="absolute inset-0 bg-gradient-to-r from-[#FCECF3] via-[#FCECF3]/45 via-15% to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-l from-[#FCECF3] via-[#FCECF3]/45 via-8% to-transparent" />
              <div className="absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#FCECF3]/50 to-transparent" />
            </div>

            {/* Subtle Organic White-Pink Background Wave Ribbon */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1440 420"
              preserveAspectRatio="none"
              className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none z-[1] opacity-65"
            >
              <path
                d="M0,120 C260,30 420,260 720,160 C980,75 1180,220 1440,80 L1440,0 L0,0 Z"
                fill="#FFFFFF"
                fillOpacity="0.45"
              />
            </svg>

            {/* Bottom-Right Sweeping Magenta Corner Curve */}
            <svg
              aria-hidden="true"
              viewBox="0 0 260 150"
              className="hidden lg:block absolute bottom-0 right-0 w-52 xl:w-64 h-auto pointer-events-none z-20"
            >
              <path d="M40,150 C130,130 205,75 260,0 L260,150 Z" fill="#D4145A" />
            </svg>

            <div className="relative z-20 max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-0 lg:py-0 lg:h-[395px] xl:h-[420px] flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              {/* Left Hero Editorial Copy */}
              <div className="max-w-[440px] space-y-3 lg:space-y-3.5">
                <p className="font-script text-[26px] sm:text-[30px] text-[#111111] leading-none">
                  {cfg.eyebrow || 'Welcome to'}
                </p>
                <h1 className="font-editorial text-3xl sm:text-[46px] xl:text-[52px] font-bold leading-[1.04] tracking-tight text-[#111111] sm:whitespace-nowrap">
                  {cfg.headingPrefix || 'Casuals by'}{' '}
                  <span className="text-[#D4145A]">{cfg.headingAccent || 'Jasmine'}</span>
                </h1>
                <p className="font-editorial italic text-lg sm:text-[21px] font-bold text-[#111111] leading-snug">
                  {cfg.tagline || 'Elegance. Confidence. Comfort.'}
                </p>
                <p className="text-sm sm:text-[15px] text-[#111111]/85 leading-snug max-w-[340px]">
                  {cfg.description ||
                    'Stylish and versatile African-inspired outfits, from boubous to Ankara and more.'}
                </p>
                <div className="pt-2">
                  <Link
                    to={cfg.primaryCtaUrl || '/shop'}
                    className="inline-flex items-center gap-2.5 px-7 py-3 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
                  >
                    <span>{cfg.primaryCtaText || 'Shop the Collection'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              {/* Mobile Seamless Hero Image */}
              <div className="lg:hidden -mx-4 sm:-mx-6 mt-2 relative aspect-[16/10] overflow-hidden">
                <SafeImage
                  src={
                    cfg.mobileImage ||
                    cfg.desktopImage ||
                    '/src/assets/images/cbj_hero_editorial_1795807455832.jpg'
                  }
                  alt="Casuals by Jasmine African-Inspired Fashion Collection"
                  loading="eager"
                  decoding="sync"
                  fetchPriority="high"
                  className={`w-full h-full object-cover ${cfg.imagePosition || 'object-[78%_top]'}`}
                />
                <div className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-[#FCECF3] to-transparent" />
              </div>

              {/* Far-Right Decorative Stacked Script Text */}
              {cfg.accentScriptText && (
                <div className="hidden lg:flex flex-col items-center justify-center pr-1 xl:pr-4 -mt-4 select-none pointer-events-none shrink-0">
                  <div className="font-script font-bold text-[30px] xl:text-[35px] leading-[1.02] text-[#111111] -rotate-6 text-center">
                    <span className="block">African</span>
                    <span className="block">Fashion</span>
                    <span className="block">Redefined</span>
                  </div>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 180 22"
                    className="w-36 xl:w-44 h-auto -mt-0.5 -rotate-3"
                  >
                    <path
                      d="M6,16 C55,6 125,4 174,10"
                      stroke="#D4145A"
                      strokeWidth="5"
                      strokeLinecap="round"
                      fill="none"
                    />
                  </svg>
                </div>
              )}
            </div>
          </section>
        );

      case 'benefits':
        return (
          <section key={sec.id} className="bg-white border-b border-black/10">
            <div className="max-w-[1380px] mx-auto px-3 sm:px-6 lg:px-8 py-3.5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-0 lg:divide-x lg:divide-black/12">
                {(cfg.items || []).map((item: any, idx: number) => (
                  <div
                    key={idx}
                    className="flex items-center lg:justify-center gap-3.5 px-2 lg:px-5 py-1"
                  >
                    {renderBenefitIcon(item.icon, item.title)}
                    <div>
                      <h3 className="text-[13px] sm:text-sm font-bold text-[#111111] leading-tight">
                        {item.title}
                      </h3>
                      <p className="text-xs text-neutral-600 leading-tight mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );

      case 'collections':
        return (
          <section
            key={sec.id}
            className="bg-gradient-to-b from-white via-[#FFF8FB] to-white py-8 lg:py-10"
          >
            <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                <div>
                  <h2 className="font-editorial text-3xl sm:text-[34px] font-bold leading-none text-[#111111]">
                    {cfg.headingPrefix || 'Our'}{' '}
                    <span className="text-[#D4145A]">{cfg.headingAccent || 'Collections'}</span>
                  </h2>
                  <p className="text-sm text-neutral-700 mt-1.5">
                    {cfg.subtitle || 'Discover our latest styles and timeless classics'}
                  </p>
                </div>
                <Link
                  to="/collections"
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold transition-colors self-start sm:self-auto whitespace-nowrap shadow-xs"
                >
                  <span>View All Collections</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_1.85fr] gap-3.5">
                {storefront.collections.slice(0, 5).map((col) => (
                  <Link
                    key={col.id}
                    to={`/collections/${col.slug}`}
                    className="group relative rounded-xl overflow-hidden aspect-[4/4.1] bg-[#F8F8F8] border border-black/8 shadow-xs"
                  >
                    <SafeImage
                      src={col.image_url}
                      alt={col.name}
                      fallbackTitle={col.name}
                      className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-[#1B1615]/85 py-2 px-2">
                      <h3 className="text-[13px] font-medium text-white text-center truncate">
                        {col.name}
                      </h3>
                    </div>
                  </Link>
                ))}

                {/* Wide Gift Collection Promotional Card matching reference */}
                <Link
                  to={cfg.giftCardUrl || '/shop?gift=true'}
                  className="col-span-2 sm:col-span-3 lg:col-span-1 relative rounded-xl overflow-hidden bg-gradient-to-br from-[#FBE5EF] via-[#FFF4F8] to-[#FFFFFF] border border-[#D4145A]/15 shadow-xs p-5 flex items-center justify-between gap-3 group min-h-[190px]"
                >
                  <div className="relative z-10 flex flex-col justify-between h-full max-w-[62%]">
                    <div>
                      <div className="font-editorial italic text-lg sm:text-[19px] font-semibold text-[#111111] leading-tight">
                        Join Our
                      </div>
                      <h3 className="font-editorial italic text-xl sm:text-[22px] font-bold text-[#D4145A] leading-tight">
                        Gift Collection
                      </h3>
                      <p className="text-xs text-neutral-700 mt-2">
                        {cfg.giftCardSubtitle || 'Perfect for every occasion'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#D4145A] group-hover:bg-[#B0104A] text-white text-xs font-semibold self-start transition-colors mt-4 whitespace-nowrap">
                      <span>{cfg.giftCardCta || 'Shop Gifts'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  {/* Decorative Pink-Ribbon Gift Box Graphic */}
                  <div className="relative z-10 shrink-0 w-28 sm:w-32 lg:w-28 xl:w-32 flex items-center justify-center">
                    <svg viewBox="0 0 130 126" className="w-full h-auto drop-shadow-md" aria-hidden="true">
                      <ellipse cx="65" cy="112" rx="44" ry="7" fill="#D4145A" fillOpacity="0.12" />
                      <rect x="24" y="48" width="82" height="58" rx="6" fill="#FFFFFF" stroke="#F1C7D9" strokeWidth="2" />
                      <rect x="18" y="34" width="94" height="17" rx="4" fill="#FFF7FA" stroke="#F1C7D9" strokeWidth="2" />
                      <rect x="57" y="34" width="16" height="72" fill="#D4145A" />
                      <rect x="24" y="66" width="82" height="11" fill="#D4145A" opacity="0.92" />
                      <path d="M65 34 C47 10, 22 18, 36 34 Z" fill="#D4145A" />
                      <path d="M65 34 C83 10, 108 18, 94 34 Z" fill="#B0104A" />
                      <circle cx="65" cy="34" r="6" fill="#FF4D8D" />
                      <circle cx="22" cy="108" r="6" fill="#F6B8D0" />
                      <circle cx="34" cy="111" r="5" fill="#FCE1EC" stroke="#E89AB9" strokeWidth="1" />
                    </svg>
                  </div>
                </Link>
              </div>
            </div>
          </section>
        );

      case 'new_arrivals':
        return (
          <section key={sec.id} className="bg-[#F8F8F8] py-10 sm:py-12 border-y border-black/6">
            <div className="max-w-[1440px] mx-auto px-2.5 sm:px-5 lg:px-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4 mb-5 sm:mb-6">
                <div>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#111111]">
                    {cfg.heading || 'New Arrivals'}
                  </h2>
                  <p className="text-xs sm:text-sm text-neutral-600 mt-1">
                    {cfg.subtitle || 'Fresh ready-to-wear African-inspired pieces added to our studio.'}
                  </p>
                </div>
                <Link
                  to="/shop?sort=newest"
                  className="text-xs sm:text-sm font-semibold text-[#D4145A] hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
                >
                  <span>Shop All</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              {storefront.newArrivals.length === 0 ? (
                <div className="bg-white rounded-2xl border border-black/8 p-10 text-center max-w-2xl mx-auto">
                  <Sparkles className="w-8 h-8 text-[#D4145A] mx-auto mb-3" />
                  <h3 className="font-editorial text-xl font-semibold text-[#111111]">
                    New Studio Pieces Coming Soon
                  </h3>
                  <p className="text-sm text-neutral-600 mt-2 max-w-md mx-auto">
                    Published products added in the CBJ Admin Dashboard will appear here
                    automatically with live CAD pricing and variant stock.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    <Link
                      to="/collections"
                      className="px-5 py-2.5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold transition-colors"
                    >
                      Explore Collections
                    </Link>
                    <Link
                      to="/admin/products"
                      className="px-5 py-2.5 rounded-lg border border-black/15 hover:border-[#111111] text-xs font-semibold transition-colors"
                    >
                      Add Products in Admin
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3.5 lg:gap-4">
                  {storefront.newArrivals.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </div>
          </section>
        );

      case 'best_sellers':
        return (
          <section key={sec.id} className="max-w-[1440px] mx-auto px-2.5 sm:px-5 lg:px-8 py-10 sm:py-12">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4 mb-5 sm:mb-6">
              <div>
                <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#111111]">
                  {cfg.heading || 'Best Sellers'}
                </h2>
                <p className="text-xs sm:text-sm text-neutral-600 mt-1">
                  {cfg.subtitle || 'Signature CBJ favourites based on verified customer orders.'}
                </p>
              </div>
              <Link
                to="/shop?sort=popular"
                className="text-xs sm:text-sm font-semibold text-[#D4145A] hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
              >
                <span>View All</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {storefront.bestSellers.length === 0 ? (
              <div className="bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-8 text-center">
                <p className="text-sm text-neutral-700">
                  Best sellers appear automatically as verified orders are completed, or when
                  products are featured as Best Sellers in the Admin Dashboard.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3.5 lg:gap-4">
                {storefront.bestSellers.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}
          </section>
        );

      case 'brand_story':
        return (
          <section key={sec.id} className="bg-[#FFF1F6]/60 py-14 border-y border-[#D4145A]/10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-5">
                  <div className="rounded-2xl overflow-hidden aspect-[3/4] max-w-md mx-auto shadow-md border border-black/8">
                    <SafeImage
                      src={cfg.imageUrl || '/src/assets/images/cbj_col_boubous_1795807457131.jpg'}
                      alt="Casuals by Jasmine Brand Story"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="lg:col-span-7 space-y-5">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#D4145A]">
                    {cfg.eyebrow || 'Established 2020 · Canada'}
                  </p>
                  <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-[#111111]">
                    {cfg.heading || 'Making African Fashion Accessible Across North America'}
                  </h2>
                  <p className="text-base text-neutral-700 leading-relaxed max-w-2xl">
                    {cfg.body}
                  </p>
                  <div className="pt-2">
                    <Link
                      to={cfg.ctaUrl || '/about'}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#111111] hover:bg-[#D4145A] text-white text-sm font-semibold transition-colors"
                    >
                      <span>{cfg.ctaText || 'Discover Our Story'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      case 'reviews':
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-editorial text-3xl font-bold text-[#111111]">
                  {cfg.heading || 'Customer Reviews'}
                </h2>
                <p className="text-sm text-neutral-600 mt-1">
                  {cfg.subtitle || 'Authentic feedback from our community of CBJ shoppers.'}
                </p>
              </div>
              <Link
                to="/reviews"
                className="text-sm font-semibold text-[#D4145A] hover:underline inline-flex items-center gap-1"
              >
                <span>All Reviews</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {storefront.reviews.length === 0 ? (
              <div className="bg-white rounded-2xl border border-black/8 p-8 text-center">
                <Star className="w-7 h-7 text-[#D4145A] mx-auto mb-2.5" />
                <h3 className="font-editorial text-lg font-semibold">No Reviews Published Yet</h3>
                <p className="text-sm text-neutral-600 mt-1 max-w-md mx-auto">
                  Only approved customer reviews are shown here. Verified purchase labels appear
                  automatically when linked to confirmed orders.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {storefront.reviews.slice(0, 3).map((rev) => (
                  <article
                    key={rev.id}
                    className="bg-white rounded-xl border border-black/8 p-6 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-1 text-[#D4145A] mb-3">
                        {Array.from({ length: rev.rating }).map((_, idx) => (
                          <Star key={idx} className="w-4 h-4 fill-current" />
                        ))}
                      </div>
                      {rev.title && <h3 className="font-semibold text-sm mb-1.5">{rev.title}</h3>}
                      <p className="text-sm text-neutral-700 leading-relaxed">{rev.body}</p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-black/6 flex items-center justify-between text-xs text-neutral-500">
                      <span className="font-semibold text-[#111111]">{rev.author_name}</span>
                      {rev.is_verified_purchase && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified Buyer
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        );

      case 'events':
        return (
          <section key={sec.id} className="bg-[#F8F8F8] py-14 border-t border-black/6">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <h2 className="font-editorial text-3xl font-bold text-[#111111]">
                    {cfg.heading || 'Events & Pop-Up Showcases'}
                  </h2>
                  <p className="text-sm text-neutral-600 mt-1">
                    {cfg.subtitle || 'Upcoming fashion showcases and collection launches.'}
                  </p>
                </div>
                <Link
                  to="/events"
                  className="text-sm font-semibold text-[#D4145A] hover:underline inline-flex items-center gap-1"
                >
                  <span>View Events</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              {storefront.events.length === 0 ? (
                <div className="bg-white rounded-2xl border border-black/8 p-8 text-center">
                  <Calendar className="w-7 h-7 text-[#D4145A] mx-auto mb-2.5" />
                  <h3 className="font-editorial text-lg font-semibold">
                    No Upcoming Events Scheduled
                  </h3>
                  <p className="text-sm text-neutral-600 mt-1">
                    Pop-up showcases and collection launches published by CBJ will appear here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {storefront.events.slice(0, 3).map((ev) => (
                    <article
                      key={ev.id}
                      className="bg-white rounded-xl border border-black/8 overflow-hidden flex flex-col"
                    >
                      {ev.cover_image && (
                        <div className="aspect-[16/10] bg-[#FFF1F6]">
                          <SafeImage
                            src={ev.cover_image}
                            alt={ev.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="p-5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="text-xs text-[#D4145A] font-semibold mb-1">
                            {ev.event_date}
                          </div>
                          <h3 className="font-editorial text-lg font-bold text-[#111111]">
                            {ev.title}
                          </h3>
                          {ev.location && (
                            <p className="text-xs text-neutral-500 flex items-center gap-1 mt-1">
                              <MapPin className="w-3.5 h-3.5" />
                              {ev.location}
                            </p>
                          )}
                          <p className="text-sm text-neutral-600 mt-2 line-clamp-3">
                            {ev.description}
                          </p>
                        </div>
                        {ev.registration_url && (
                          <a
                            href={ev.registration_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4145A] hover:underline"
                          >
                            <span>Event Details</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        );

      case 'gallery':
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
            <div className="text-center max-w-xl mx-auto mb-8">
              <h2 className="font-editorial text-3xl font-bold text-[#111111]">
                {cfg.heading || 'Styled by Our Community'}
              </h2>
              <p className="text-sm text-neutral-600 mt-1.5">
                {cfg.subtitle || 'Curated lookbook moments from Casuals by Jasmine.'}
              </p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {(cfg.images || []).map((img: any, i: number) => (
                <div
                  key={i}
                  className="aspect-[3/4] rounded-xl overflow-hidden bg-[#F8F8F8] border border-black/8 group relative"
                >
                  <SafeImage
                    src={img.url}
                    alt={img.caption || 'CBJ Lookbook'}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
              ))}
            </div>
          </section>
        );

      case 'newsletter':
        return (
          <section key={sec.id} className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <div className="rounded-2xl bg-[#FFF1F6] border border-[#D4145A]/15 p-8 sm:p-10 text-center">
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#111111]">
                {cfg.heading || 'Stay in Touch with CBJ'}
              </h2>
              <p className="text-sm text-neutral-600 mt-2 max-w-lg mx-auto">
                {cfg.subtitle ||
                  'Receive updates on new collection drops, pop-up showcases, and seasonal lookbooks.'}
              </p>
              <form
                onSubmit={handleNewsletterSubmit}
                className="mt-6 max-w-md mx-auto space-y-3"
              >
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="Enter your email address"
                    className="flex-1 px-4 py-3 rounded-lg bg-white border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                  />
                  <button
                    type="submit"
                    disabled={submittingNewsletter}
                    className="px-6 py-3 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    {submittingNewsletter ? 'Saving...' : 'Subscribe'}
                  </button>
                </div>
                <label className="flex items-center justify-center gap-2 text-xs text-neutral-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newsletterConsent}
                    onChange={(e) => setNewsletterConsent(e.target.checked)}
                    className="rounded border-black/30 text-[#D4145A] focus:ring-[#D4145A]"
                  />
                  <span>I consent to receive updates from Casuals by Jasmine.</span>
                </label>
              </form>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  if (loadingStorefront && visibleSections.length === 0) {
    return (
      <div className="bg-gradient-to-br from-[#FFF1F6] via-[#FFF6F9] to-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-4">
              <div className="h-6 w-28 bg-pink-200/50 rounded animate-pulse" />
              <div className="h-12 w-72 bg-black/8 rounded-lg animate-pulse" />
              <div className="h-6 w-60 bg-black/6 rounded animate-pulse" />
              <div className="h-12 w-48 bg-[#D4145A]/20 rounded-full animate-pulse pt-2" />
            </div>
            <div className="lg:col-span-7">
              <div className="rounded-2xl overflow-hidden shadow-lg border border-black/8 aspect-[16/10] bg-[#FFF1F6]">
                <img
                  src="/src/assets/images/cbj_hero_editorial_1795807455832.jpg"
                  alt="Casuals by Jasmine African-Inspired Fashion Collection"
                  loading="eager"
                  decoding="sync"
                  fetchPriority="high"
                  className="w-full h-full object-cover object-top"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <div>{visibleSections.map((s) => renderSection(s.section_key))}</div>;
}
