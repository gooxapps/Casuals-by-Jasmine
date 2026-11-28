import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Home,
  LayoutGrid,
  Menu,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';

export function MobileBottomNav() {
  const { storefront, cartCount, setIsCartOpen, customer } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuSheetOpen, setMenuSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  if (location.pathname.startsWith('/admin') || location.pathname === '/checkout') {
    return null;
  }

  const isHome = location.pathname === '/';
  const isShop =
    location.pathname.startsWith('/shop') ||
    location.pathname.startsWith('/collections') ||
    location.pathname.startsWith('/products');
  const isAccount = location.pathname.startsWith('/account');

  const collections =
    storefront.collections.length > 0
      ? storefront.collections
      : [
          { slug: 'boubous', name: 'Boubous' },
          { slug: 'two-piece-sets', name: 'Two-Piece Sets' },
          { slug: 'ankara-dresses', name: 'Ankara Dresses' },
          { slug: 'adire', name: 'Adire' },
          { slug: 'aso-oke', name: 'Aso Oke' },
          { slug: 'occasion-wear', name: 'Occasion Wear' },
        ];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setMenuSheetOpen(false);
    navigate(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop');
  };

  return (
    <>
      {/* Slide-Up Mobile Menu Sheet */}
      {menuSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Store Menu"
        >
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMenuSheetOpen(false)}
          />
          <div className="relative bg-white rounded-t-3xl max-h-[82vh] flex flex-col shadow-2xl animate-cbj-fade pb-[env(safe-area-inset-bottom)]">
            <div className="pt-3 pb-2 px-5 border-b border-black/8">
              <div className="w-10 h-1.5 rounded-full bg-neutral-300 mx-auto mb-3" />
              <div className="flex items-center justify-between">
                <span className="font-editorial text-lg font-bold text-[#111111]">
                  Browse Casuals by Jasmine
                </span>
                <button
                  type="button"
                  onClick={() => setMenuSheetOpen(false)}
                  aria-label="Close menu"
                  className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-neutral-500 hover:text-[#111111]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-6">
              {/* Quick Search */}
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Boubous, Ankara, Adire..."
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-[#D4145A] text-white text-xs font-semibold shrink-0"
                >
                  Search
                </button>
              </form>

              {/* Collections */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    Collections
                  </span>
                  <Link
                    to="/collections"
                    onClick={() => setMenuSheetOpen(false)}
                    className="text-xs font-semibold text-[#D4145A]"
                  >
                    View All
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {collections.map((col) => (
                    <Link
                      key={col.slug}
                      to={`/collections/${col.slug}`}
                      onClick={() => setMenuSheetOpen(false)}
                      className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFF1F6]/70 border border-[#D4145A]/12 flex items-center justify-between text-xs font-semibold text-[#111111] hover:text-[#D4145A]"
                    >
                      <span className="truncate">{col.name}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#D4145A] shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>

              {/* Boutique Pages & Support */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
                  Boutique &amp; Support
                </div>
                <div className="divide-y divide-black/6 border-y border-black/6">
                  {[
                    { label: 'Gift Collection', url: '/shop?gift=true' },
                    { label: 'About Us', url: '/about' },
                    { label: 'Events & Pop-Ups', url: '/events' },
                    { label: 'Customer Reviews', url: '/reviews' },
                    { label: 'Contact Us', url: '/contact' },
                    { label: 'FAQ', url: '/faq' },
                  ].map((item) => (
                    <Link
                      key={item.url}
                      to={item.url}
                      onClick={() => setMenuSheetOpen(false)}
                      className="min-h-[46px] flex items-center justify-between text-sm font-medium text-[#111111] hover:text-[#D4145A]"
                    >
                      <span>{item.label}</span>
                      <ChevronRight className="w-4 h-4 text-neutral-400" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Menu Navigation Bar (Mobile Only) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-black/10 shadow-[0_-4px_18px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          <Link
            to="/"
            onClick={() => setMenuSheetOpen(false)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              isHome && !menuSheetOpen ? 'text-[#D4145A]' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            <Home className="w-5 h-5" strokeWidth={isHome && !menuSheetOpen ? 2.25 : 1.75} />
            <span className="text-[10px] font-semibold tracking-tight leading-none">Home</span>
          </Link>

          <Link
            to="/shop"
            onClick={() => setMenuSheetOpen(false)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              isShop && !menuSheetOpen ? 'text-[#D4145A]' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            <LayoutGrid className="w-5 h-5" strokeWidth={isShop && !menuSheetOpen ? 2.25 : 1.75} />
            <span className="text-[10px] font-semibold tracking-tight leading-none">Shop</span>
          </Link>

          <button
            type="button"
            onClick={() => setMenuSheetOpen((v) => !v)}
            aria-expanded={menuSheetOpen}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              menuSheetOpen ? 'text-[#D4145A]' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            <Menu className="w-5 h-5" strokeWidth={menuSheetOpen ? 2.25 : 1.75} />
            <span className="text-[10px] font-semibold tracking-tight leading-none">Menu</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuSheetOpen(false);
              setIsCartOpen(true);
            }}
            aria-label={`Shopping bag with ${cartCount} items`}
            className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-neutral-600 hover:text-[#D4145A] transition-colors relative"
          >
            <div className="relative">
              <ShoppingBag className="w-5 h-5" strokeWidth={1.75} />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D4145A] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </div>
            <span className="text-[10px] font-semibold tracking-tight leading-none">Bag</span>
          </button>

          <Link
            to="/account"
            onClick={() => setMenuSheetOpen(false)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              isAccount && !menuSheetOpen ? 'text-[#D4145A]' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            <User className="w-5 h-5" strokeWidth={isAccount && !menuSheetOpen ? 2.25 : 1.75} />
            <span className="text-[10px] font-semibold tracking-tight leading-none">
              {customer ? 'Profile' : 'Account'}
            </span>
          </Link>
        </div>
      </nav>
    </>
  );
}
