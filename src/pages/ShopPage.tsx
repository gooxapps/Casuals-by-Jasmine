import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Filter, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { Collection, Product } from '../types/store';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';
import { apiUrl } from '../lib/apiBase';

export function ShopPage({ mode = 'shop' }: { mode?: 'shop' | 'collections' }) {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { storefront } = useStore();

  const [products, setProducts] = useState<Product[]>([]);
  const [activeCollection, setActiveCollection] = useState<Collection | null>(null);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [facets, setFacets] = useState<{ sizes: string[]; colors: string[] }>({
    sizes: [],
    colors: [],
  });
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q = searchParams.get('q') || '';
  const sort = searchParams.get('sort') || 'newest';
  const size = searchParams.get('size') || '';
  const color = searchParams.get('color') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const inStock = searchParams.get('inStock') === 'true';
  const gift = searchParams.get('gift') === 'true';
  const page = parseInt(searchParams.get('page') || '1', 10) || 1;

  const activeFilterCount =
    (q ? 1 : 0) +
    (size ? 1 : 0) +
    (color ? 1 : 0) +
    (minPrice || maxPrice ? 1 : 0) +
    (inStock ? 1 : 0) +
    (gift ? 1 : 0);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (!value) next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setSearchParams(next);
  };

  useEffect(() => {
    if (slug) {
      const matched = storefront.collections.find((c) => c.slug === slug) || null;
      setActiveCollection(matched);
      if (matched) {
        document.title = matched.seo_title || `${matched.name} — Casuals by Jasmine (CBJ)`;
      }
    } else {
      setActiveCollection(null);
      document.title =
        mode === 'collections'
          ? 'Collections — Casuals by Jasmine (CBJ)'
          : gift
          ? 'Gift Collection — Casuals by Jasmine (CBJ)'
          : 'Shop All Outfits — Casuals by Jasmine (CBJ)';
    }
  }, [slug, mode, gift, storefront.collections]);

  useEffect(() => {
    if (mode === 'collections' && !slug) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const params = new URLSearchParams();
    if (slug) params.set('collection', slug);
    if (q) params.set('q', q);
    if (sort) params.set('sort', sort);
    if (size) params.set('size', size);
    if (color) params.set('color', color);
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (inStock) params.set('inStock', 'true');
    if (gift) params.set('gift', 'true');
    params.set('page', String(page));
    params.set('limit', '20');

    fetch(apiUrl(`/api/products?${params.toString()}`))
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setProducts(data.items || []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
        setFacets(data.facets || { sizes: [], colors: [] });
      })
      .catch(() => {
        if (!cancelled) setProducts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, slug, q, sort, size, color, minPrice, maxPrice, inStock, gift, page]);

  if (mode === 'collections' && !slug) {
    return (
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#D4145A] mb-1.5">
            Casuals by Jasmine
          </p>
          <h1 className="font-editorial text-2xl sm:text-4xl font-bold text-[#111111]">
            Our Collections
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 mt-1.5">
            Explore authentic African-inspired silhouettes crafted for elegance, confidence, and
            comfort.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {storefront.collections.map((col) => (
            <Link
              key={col.id}
              to={`/collections/${col.slug}`}
              className="group rounded-xl overflow-hidden border border-black/8 bg-white hover:shadow-md transition-all flex flex-col"
            >
              <div className="aspect-[4/4.3] bg-[#F8F8F8] overflow-hidden">
                <SafeImage
                  src={col.image_url}
                  alt={col.name}
                  fallbackTitle={col.name}
                  className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h2 className="font-editorial text-sm sm:text-lg font-bold text-[#111111] group-hover:text-[#D4145A] transition-colors line-clamp-1">
                    {col.name}
                  </h2>
                  <p className="hidden sm:line-clamp-2 text-xs text-neutral-600 mt-1">
                    {col.description}
                  </p>
                </div>
                <div className="mt-2 text-[11px] sm:text-xs font-semibold text-[#D4145A]">
                  Shop · {col.product_count ?? 0} styles
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-2.5 sm:px-5 lg:px-8 py-4 sm:py-6">
      {/* Compact Header & Search/Filter/Sort Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-black/8">
        <div className="min-w-0">
          <div className="flex items-baseline flex-wrap gap-x-2.5 gap-y-0.5">
            <h1 className="font-editorial text-xl sm:text-2xl lg:text-[28px] font-bold text-[#111111] leading-tight">
              {activeCollection
                ? activeCollection.name
                : gift
                ? 'Gift Collection'
                : 'Shop All Outfits'}
            </h1>
            {!loading && (
              <span className="text-xs text-neutral-500 tabular-nums">
                {products.length} of {total} {total === 1 ? 'outfit' : 'outfits'} · CAD
              </span>
            )}
          </div>
          {activeCollection?.description && (
            <p className="text-xs text-neutral-600 mt-0.5 line-clamp-1">
              {activeCollection.description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[130px] sm:w-52 sm:flex-none">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => updateParam('q', e.target.value || null)}
              placeholder="Search outfits..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-black/15 text-xs sm:text-sm focus:outline-none focus:border-[#D4145A]"
            />
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
              filtersOpen || activeFilterCount > 0
                ? 'border-[#D4145A] bg-[#FFF1F6] text-[#D4145A]'
                : 'border-black/15 text-[#111111] hover:border-[#D4145A]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>

          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            aria-label="Sort products"
            className="px-2.5 py-1.5 rounded-lg border border-black/15 bg-white text-xs sm:text-sm font-medium focus:outline-none focus:border-[#D4145A]"
          >
            <option value="newest">Newest</option>
            <option value="popular">Best Sellers</option>
            <option value="price_asc">Price: Low–High</option>
            <option value="price_desc">Price: High–Low</option>
          </select>
        </div>
      </div>

      {/* Horizontal Scrollable Collection Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto py-2.5 mb-2 sm:mb-3 border-b border-black/6">
        <Link
          to="/shop"
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            !slug && !gift
              ? 'bg-[#D4145A] text-white'
              : 'bg-[#F5F5F5] text-[#111111] hover:bg-[#FFF1F6]'
          }`}
        >
          All Outfits
        </Link>
        {storefront.collections.map((col) => (
          <Link
            key={col.id}
            to={`/collections/${col.slug}`}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              slug === col.slug
                ? 'bg-[#D4145A] text-white'
                : 'bg-[#F5F5F5] text-[#111111] hover:bg-[#FFF1F6]'
            }`}
          >
            {col.name}
          </Link>
        ))}
        <Link
          to="/shop?gift=true"
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            gift && !slug
              ? 'bg-[#D4145A] text-white'
              : 'bg-[#F5F5F5] text-[#111111] hover:bg-[#FFF1F6]'
          }`}
        >
          Gift Collection
        </Link>
      </div>

      {/* Collapsible Filter Drawer */}
      {filtersOpen && (
        <div className="mb-4 rounded-xl border border-black/10 bg-[#FAFAFA] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold uppercase tracking-wider text-[#111111] flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#D4145A]" />
              <span>Refine Selection</span>
            </div>
            <div className="flex items-center gap-3">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchParams(new URLSearchParams())}
                  className="text-xs font-semibold text-[#D4145A] hover:underline flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear All
                </button>
              )}
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="text-xs font-semibold text-neutral-600 hover:text-[#111111]"
              >
                Done
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Price Range */}
            <div>
              <p className="text-xs font-semibold text-neutral-600 mb-1.5">Price Range (CAD)</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => updateParam('minPrice', e.target.value || null)}
                  placeholder="Min $"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-black/15 bg-white text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => updateParam('maxPrice', e.target.value || null)}
                  placeholder="Max $"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-black/15 bg-white text-xs tabular-nums"
                />
              </div>
            </div>

            {/* Size Facet */}
            {facets.sizes.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-neutral-600 mb-1.5">Size</p>
                <div className="flex flex-wrap gap-1.5">
                  {facets.sizes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => updateParam('size', size === s ? null : s)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                        size === s
                          ? 'bg-[#D4145A] text-white border-[#D4145A]'
                          : 'bg-white border-black/15 text-[#111111] hover:border-[#D4145A]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Colour Facet */}
            {facets.colors.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-neutral-600 mb-1.5">Colour</p>
                <div className="flex flex-wrap gap-1.5">
                  {facets.colors.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateParam('color', color === c ? null : c)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                        color === c
                          ? 'bg-[#D4145A] text-white border-[#D4145A]'
                          : 'bg-white border-black/15 text-[#111111] hover:border-[#D4145A]'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Availability & Gift */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-neutral-600 mb-1.5">Availability</p>
              <label className="flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStock}
                  onChange={(e) => updateParam('inStock', e.target.checked ? 'true' : null)}
                  className="rounded border-black/30 text-[#D4145A]"
                />
                <span>In stock only</span>
              </label>
              <label className="flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={gift}
                  onChange={(e) => updateParam('gift', e.target.checked ? 'true' : null)}
                  className="rounded border-black/30 text-[#D4145A]"
                />
                <span>Gift Collection items</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Full-Width Product Grid: 3-col on mobile, 4-col tablet, 5-col desktop (10 visible before scroll) */}
      <div>
        {loading ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3.5 lg:gap-4">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <div
                key={n}
                className="rounded-lg sm:rounded-xl border border-black/8 bg-white overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/4.2] bg-neutral-100" />
                <div className="p-2 sm:p-3 space-y-1.5">
                  <div className="h-3 w-3/4 bg-neutral-200 rounded" />
                  <div className="h-3 w-1/2 bg-neutral-200 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-10 text-center">
            <Sparkles className="w-8 h-8 text-[#D4145A] mx-auto mb-3" />
            <h2 className="font-editorial text-2xl font-semibold text-[#111111]">
              No Outfits Found
            </h2>
            <p className="text-sm text-neutral-600 mt-2 max-w-md mx-auto">
              No published products match your current filter selection yet. Clear your filters or
              publish new outfits from the CBJ Admin Dashboard.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setSearchParams(new URLSearchParams())}
                className="px-5 py-2.5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold"
              >
                Reset Filters
              </button>
              <Link
                to="/collections"
                className="px-5 py-2.5 rounded-lg border border-black/15 text-xs font-semibold"
              >
                Browse Collections
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3.5 lg:gap-4">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-2">
                {Array.from({ length: totalPages }).map((_, idx) => {
                  const pNum = idx + 1;
                  return (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => updateParam('page', String(pNum))}
                      className={`w-9 h-9 rounded-lg text-xs font-semibold tabular-nums border ${
                        page === pNum
                          ? 'bg-[#D4145A] text-white border-[#D4145A]'
                          : 'border-black/15 hover:border-[#D4145A]'
                      }`}
                    >
                      {pNum}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
