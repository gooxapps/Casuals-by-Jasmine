import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  Truck,
  User,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SafeImage } from './SafeImage';

export function StoreHeader() {
  const { storefront, cartCount, wishlistIds, setIsCartOpen, customer } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const settings = storefront.settings;
  const rawLogoUrl = settings?.logo_url;
  const logoUrl =
    !rawLogoUrl || rawLogoUrl === '/assets/aistudio/image_55b8d6d3.png'
      ? '/assets/cbj-crest.png'
      : rawLogoUrl;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    setMobileMenuOpen(false);
    navigate(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop');
  };

  const navLinks =
    storefront.navigation.filter((n) => n.location === 'header' && n.is_visible).length > 0
      ? storefront.navigation.filter((n) => n.location === 'header' && n.is_visible)
      : [
          { id: '1', label: 'Home', url: '/' },
          { id: '2', label: 'Collections', url: '/collections' },
          { id: '3', label: 'Gift Collection', url: '/shop?gift=true' },
          { id: '4', label: 'About Us', url: '/about' },
          { id: '5', label: 'Events', url: '/events' },
          { id: '6', label: 'Reviews', url: '/reviews' },
          { id: '7', label: 'Contact', url: '/contact' },
        ];

  const socialItems = [
    {
      name: 'Instagram',
      url: settings?.social_instagram,
      icon: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-none stroke-current" strokeWidth="2">
          <rect x="2" y="2" width="20" height="20" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
        </svg>
      ),
    },
    {
      name: 'Facebook',
      url: settings?.social_facebook,
      icon: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
          <path d="M13.5 21v-7.5H16l.5-3h-3V8.8c0-.9.3-1.5 1.6-1.5h1.5V4.6c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 4v2H8v3h2.5V21h3z" />
        </svg>
      ),
    },
    {
      name: 'TikTok',
      url: settings?.social_tiktok,
      icon: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
          <path d="M16.6 5.8A4.2 4.2 0 0 0 19.5 7v2.7a6.8 6.8 0 0 1-3-.8v5.4a5.2 5.2 0 1 1-4.5-5.1v2.7a2.5 2.5 0 1 0 1.8 2.4V3h2.7c0 1 .1 2 .1 2.8z" />
        </svg>
      ),
    },
    {
      name: 'YouTube',
      url: settings?.social_youtube,
      icon: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
          <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28.4 28.4 0 0 0 2 12a28.4 28.4 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28.4 28.4 0 0 0 22 12a28.4 28.4 0 0 0-.4-4.8zM10 15V9l5.2 3-5.2 3z" />
        </svg>
      ),
    },
  ];

  const isAnnouncementScheduled = (() => {
    if (settings?.announcement_enabled === false) return false;
    const now = Date.now();
    if (settings?.announcement_starts_at) {
      const start = Date.parse(settings.announcement_starts_at);
      if (!Number.isNaN(start) && now < start) return false;
    }
    if (settings?.announcement_ends_at) {
      const end = Date.parse(settings.announcement_ends_at);
      if (!Number.isNaN(end) && now > end) return false;
    }
    return true;
  })();

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-black/8 shadow-[0_1px_12px_rgba(0,0,0,0.04)]">
      {/* Top Announcement Bar */}
      {isAnnouncementScheduled && (
        <div
          className="text-[11px] sm:text-xs px-4 sm:px-6 lg:px-8 h-8 sm:h-9 flex items-center"
          style={{
            backgroundColor: settings?.announcement_bg || '#D4145A',
            color: settings?.announcement_text_color || '#FFFFFF',
          }}
        >
          <div className="max-w-[1380px] w-full mx-auto flex items-center justify-between gap-4">
            <div className="hidden md:block w-24 shrink-0" />
            <div className="flex-1 flex items-center justify-center gap-2 font-medium truncate">
              <Truck className="w-3.5 h-3.5 shrink-0" />
              {settings?.announcement_link ? (
                <Link to={settings.announcement_link} className="hover:underline truncate text-[11px] sm:text-xs">
                  <span className="sm:hidden">
                    {(
                      settings?.announcement_text ||
                      'Free Shipping Across Canada & USA  |  Elegant African Fashion. Timeless Style.'
                    )
                      .split('|')[0]
                      .trim()}
                  </span>
                  <span className="hidden sm:inline">
                    {settings?.announcement_text ||
                      'Free Shipping Across Canada & USA  |  Elegant African Fashion. Timeless Style.'}
                  </span>
                </Link>
              ) : (
                <span className="truncate text-[11px] sm:text-xs">
                  <span className="sm:hidden">
                    {(
                      settings?.announcement_text ||
                      'Free Shipping Across Canada & USA  |  Elegant African Fashion. Timeless Style.'
                    )
                      .split('|')[0]
                      .trim()}
                  </span>
                  <span className="hidden sm:inline">
                    {settings?.announcement_text ||
                      'Free Shipping Across Canada & USA  |  Elegant African Fashion. Timeless Style.'}
                  </span>
                </span>
              )}
            </div>
            <div className="hidden md:flex items-center justify-end gap-3 w-24 shrink-0">
              {socialItems.map((s) =>
                s.url ? (
                  <a
                    key={s.name}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.name}
                    className="opacity-90 hover:opacity-100 transition-opacity"
                  >
                    {s.icon}
                  </a>
                ) : (
                  <Link
                    key={s.name}
                    to="/contact"
                    aria-label={s.name}
                    className="opacity-90 hover:opacity-100 transition-opacity"
                  >
                    {s.icon}
                  </Link>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Header */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 h-14 lg:h-[72px] flex items-center justify-between gap-4">
        {/* Left: Mobile Menu Button + Official CBJ Logo Lockup */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-[#111111] hover:text-[#D4145A]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <SafeImage
              src={logoUrl}
              alt="Casuals by Jasmine (CBJ) Logo"
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="w-9 h-9 lg:w-12 lg:h-12 rounded-full object-contain border border-black/10 bg-white"
            />
            <div className="leading-none">
              <div className="font-editorial text-lg lg:text-[22px] font-bold tracking-tight text-[#111111]">
                <span className="text-[#D4145A]">C</span>B<span className="text-[#D4145A]">J</span>
              </div>
              <div className="font-editorial italic text-[11px] lg:text-xs text-[#111111]/80 whitespace-nowrap">
                {settings?.store_name || 'Casuals by Jasmine'}
              </div>
            </div>
          </Link>
        </div>

        {/* Center: Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#111111]">
          {navLinks.map((item) => {
            const isCollections =
              item.label.toLowerCase() === 'collections' || item.url === '/collections';
            const isActive =
              item.url === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.url.split('?')[0]);

            if (isCollections) {
              return (
                <div
                  key={item.id}
                  className="relative"
                  onMouseEnter={() => setCollectionsOpen(true)}
                  onMouseLeave={() => setCollectionsOpen(false)}
                >
                  <button
                    type="button"
                    onClick={() => setCollectionsOpen((v) => !v)}
                    className={`flex items-center gap-1 py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                      isActive
                        ? 'text-[#D4145A] border-[#D4145A]'
                        : 'border-transparent hover:text-[#D4145A]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {collectionsOpen && (
                    <div className="absolute left-0 top-full pt-1 w-60 z-50">
                      <div className="bg-white rounded-xl shadow-xl border border-black/8 py-2">
                        {(storefront.collections.length > 0
                          ? storefront.collections
                          : [
                              { slug: 'boubous', name: 'Boubous' },
                              { slug: 'two-piece-sets', name: 'Two-Piece Sets' },
                              { slug: 'ankara-dresses', name: 'Ankara Dresses' },
                              { slug: 'adire', name: 'Adire' },
                              { slug: 'aso-oke', name: 'Aso Oke' },
                              { slug: 'occasion-wear', name: 'Occasion Wear' },
                            ]
                        ).map((col) => (
                          <Link
                            key={col.slug}
                            to={`/collections/${col.slug}`}
                            onClick={() => setCollectionsOpen(false)}
                            className="block px-4 py-2 text-sm text-[#111111] hover:bg-[#FFF1F6] hover:text-[#D4145A] transition-colors"
                          >
                            {col.name}
                          </Link>
                        ))}
                        <div className="my-1 border-t border-black/8" />
                        <Link
                          to="/shop?sort=newest"
                          onClick={() => setCollectionsOpen(false)}
                          className="block px-4 py-2 text-sm font-medium text-[#111111] hover:bg-[#FFF1F6] hover:text-[#D4145A]"
                        >
                          New Arrivals
                        </Link>
                        <Link
                          to="/shop?sort=popular"
                          onClick={() => setCollectionsOpen(false)}
                          className="block px-4 py-2 text-sm font-medium text-[#111111] hover:bg-[#FFF1F6] hover:text-[#D4145A]"
                        >
                          Best Sellers
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.id}
                to={item.url}
                className={`py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  isActive
                    ? 'text-[#D4145A] border-[#D4145A]'
                    : 'border-transparent hover:text-[#D4145A]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Search, Account, Wishlist, Cart */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search products"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#111111] hover:bg-[#FFF1F6] hover:text-[#D4145A] transition-colors"
          >
            <Search className="w-5 h-5" />
          </button>

          <Link
            to="/account"
            aria-label={customer ? 'Customer Account' : 'Sign In'}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#111111] hover:bg-[#FFF1F6] hover:text-[#D4145A] transition-colors relative"
          >
            <User className="w-5 h-5" />
            {customer && (
              <span className="sr-only">Signed in as {customer.full_name}</span>
            )}
          </Link>

          <Link
            to="/account?tab=wishlist"
            aria-label="Wishlist"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#111111] hover:bg-[#FFF1F6] hover:text-[#D4145A] transition-colors relative"
          >
            <Heart className="w-5 h-5" />
            <span className="absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4145A] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
              {wishlistIds.length}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            aria-label="Shopping Bag"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#111111] hover:bg-[#FFF1F6] hover:text-[#D4145A] transition-colors relative"
          >
            <ShoppingBag className="w-5 h-5" />
            <span className="absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4145A] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
              {cartCount}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <div className="border-t border-black/8 bg-[#FFF1F6]/60 px-4 py-3 animate-cbj-fade">
          <form onSubmit={handleSearchSubmit} className="max-w-2xl mx-auto flex gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Boubous, Ankara Dresses, Adire, Aso Oke..."
              autoFocus
              className="flex-1 px-4 py-2.5 rounded-lg bg-white border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
            />
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              Search
            </button>
          </form>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-black/8 bg-white px-4 py-4 space-y-3 animate-cbj-fade">
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search outfits..."
              className="flex-1 px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-[#D4145A] text-white text-sm font-semibold rounded-lg"
            >
              Go
            </button>
          </form>
          <div className="divide-y divide-black/6">
            {navLinks.map((item) => (
              <Link
                key={item.id}
                to={item.url}
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2.5 text-sm font-medium text-[#111111] hover:text-[#D4145A]"
              >
                {item.label}
              </Link>
            ))}
          </div>
          <div className="pt-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
              Collections
            </p>
            <div className="grid grid-cols-2 gap-2">
              {storefront.collections.map((col) => (
                <Link
                  key={col.slug}
                  to={`/collections/${col.slug}`}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2 rounded-lg bg-[#FFF1F6] text-xs font-medium text-[#111111] hover:text-[#D4145A]"
                >
                  {col.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
