import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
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
  const [bannerDismissed, setBannerDismissed] = useState(false);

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

  const socialLinks = [
    { name: 'Instagram', url: settings?.social_instagram },
    { name: 'Facebook', url: settings?.social_facebook },
    { name: 'TikTok', url: settings?.social_tiktok },
    { name: 'YouTube', url: settings?.social_youtube },
  ].filter((s) => Boolean(s.url));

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
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-black/8">
      {/* Editable Announcement Bar */}
      {isAnnouncementScheduled && !bannerDismissed && (
        <div
          className="text-[11px] sm:text-xs px-4 py-1.5 sm:py-2 flex items-center justify-between gap-4"
          style={{
            backgroundColor: settings?.announcement_bg || '#D4145A',
            color: settings?.announcement_text_color || '#FFFFFF',
          }}
        >
          <div className="hidden sm:flex items-center gap-3 min-w-[80px]" />
          <div className="flex-1 text-center font-medium truncate">
            {settings?.announcement_link ? (
              <Link to={settings.announcement_link} className="hover:underline">
                {settings?.announcement_text ||
                  'Free Shipping Across Canada & USA | Elegant African Fashion. Timeless Style.'}
              </Link>
            ) : (
              <span>
                {settings?.announcement_text ||
                  'Free Shipping Across Canada & USA | Elegant African Fashion. Timeless Style.'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {socialLinks.map((s) => (
              <a
                key={s.name}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:inline text-[11px] opacity-90 hover:opacity-100 underline-offset-2 hover:underline"
              >
                {s.name}
              </a>
            ))}
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss announcement"
              className="opacity-80 hover:opacity-100 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Header */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 lg:h-18 flex items-center justify-between gap-4">
        {/* Left: Mobile Menu Button + Official CBJ Logo */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-[#111111] hover:text-[#D4145A]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <SafeImage
              src={logoUrl}
              alt="Casuals by Jasmine (CBJ) Logo"
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="w-9 h-9 lg:w-12 lg:h-12 rounded-full object-contain border border-black/10 bg-white"
            />
            <span className="font-editorial text-base sm:text-lg lg:text-xl font-semibold tracking-tight text-[#111111] whitespace-nowrap">
              {settings?.store_name || 'Casuals by Jasmine'}
            </span>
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
