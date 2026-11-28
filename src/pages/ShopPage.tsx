import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Filter, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { Collection, Product } from '../types/store';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';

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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const q = searchParams.get('q') || '';
  const sort = searchParams.get('sort') || 'newest';
  const size = searchParams.get('size') || '';
  const color = searchParams.get('color') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const inStock = searchParams.get('inStock') === 'true';
  const gift = searchParams.get('gift') === 'true';
  const page = parseInt(searchParams.get('page') || '1', 10) || 1;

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
    params.set('limit', '12');

    fetch(`/api/products?${params.toString()}`)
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#D4145A] mb-2">
            Casuals by Jasmine
          </p>
          <h1 className="font-editorial text-4xl font-bold text-[#111111]">Our Collections</h1>
          <p className="text-sm text-neutral-600 mt-2">
            Explore authentic African-inspired silhouettes crafted for elegance, confidence, and
            comfort.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {storefront.collections.map((col) => (
            <Link
              key={col.id}
              to={`/collections/${col.slug}`}
              className="group rounded-2xl overflow-hidden border border-black/8 bg-white hover:shadow-md transition-all flex flex-col"
            >
              <div className="aspect-[4/5] bg-[#F8F8F8] overflow-hidden">
                <SafeImage
                  src={col.image_url}
                  alt={col.name}
                  fallbackTitle={col.name}
                  className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#111111] group-hover:text-[#D4145A] transition-colors">
                    {col.name}
                  </h2>
                  <p className="text-sm text-neutral-600 mt-1.5 line-clamp-2">{col.description}</p>
                </div>
                <div className="mt-4 text-xs font-semibold text-[#D4145A]">
                  Shop Collection · {col.product_count ?? 0} styles
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="border-b border-black/8 pb-6 mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <nav className="text-xs text-neutral-500 mb-2 flex items-center gap-2">
            <Link to="/" className="hover:text-[#D4145A]">
              Home
            </Link>
            <span>/</span>
            <Link to="/shop" className="hover:text-[#D4145A]">
              Shop
            </Link>
            {activeCollection && (
              <>
                <span>/</span>
                <span className="text-[#111111] font-medium">{activeCollection.name}</span>
              </>
            )}
          </nav>
          <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#111111]">
            {activeCollection
              ? activeCollection.name
              : gift
              ? 'Gift Collection'
              : 'Shop All Outfits'}
          </h1>
          {activeCollection?.description && (
            <p className="text-sm text-neutral-600 mt-1.5 max-w-2xl">
              {activeCollection.description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className="lg:hidden inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-black/15 text-sm font-medium"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
          </button>

          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            aria-label="Sort products"
            className="px-3.5 py-2 rounded-lg border border-black/15 bg-white text-sm font-medium focus:outline-none focus:border-[#D4145A]"
          >
            <option value="newest">Newest Arrivals</option>
            <option value="popular">Best Sellers</option>
            <option value="price_asc">Price: Low to High (CAD)</option>
            <option value="price_desc">Price: High to Low (CAD)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar Filters */}
        <aside
          className={`lg:col-span-3 space-y-6 ${
            mobileFiltersOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="bg-white rounded-xl border border-black/8 p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#111111] flex items-center gap-2">
                <Filter className="w-4 h-4 text-[#D4145A]" />
                <span>Filter</span>
              </h2>
              {(q || size || color || minPrice || maxPrice || inStock || gift) && (
                <button
                  type="button"
                  onClick={() => setSearchParams(new URLSearchParams())}
                  className="text-xs text-[#D4145A] hover:underline flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>

            {/* Search */}
            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1.5">
                Search
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => updateParam('q', e.target.value || null)}
                  placeholder="Product name or SKU..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                />
              </div>
            </div>

            {/* Collections */}
            <div>
              <p className="text-xs font-semibold text-neutral-600 mb-2">Collections</p>
              <div className="space-y-1.5">
                <Link
                  to="/shop"
                  className={`block text-sm py-1 ${
                    !slug ? 'font-semibold text-[#D4145A]' : 'text-neutral-700 hover:text-[#D4145A]'
                  }`}
                >
                  All Collections
                </Link>
                {storefront.collections.map((col) => (
                  <Link
                    key={col.id}
                    to={`/collections/${col.slug}`}
                    className={`block text-sm py-1 ${
                      slug === col.slug
                        ? 'font-semibold text-[#D4145A]'
                        : 'text-neutral-700 hover:text-[#D4145A]'
                    }`}
                  >
                    {col.name}
                  </Link>
                ))}
              </div>
            </div>

            {/* Price Range (CAD) */}
            <div>
              <p className="text-xs font-semibold text-neutral-600 mb-2">Price Range (CAD)</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => updateParam('minPrice', e.target.value || null)}
                  placeholder="Min $"
                  className="w-full px-3 py-1.5 rounded-lg border border-black/15 text-sm tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => updateParam('maxPrice', e.target.value || null)}
                  placeholder="Max $"
                  className="w-full px-3 py-1.5 rounded-lg border border-black/15 text-sm tabular-nums"
                />
              </div>
            </div>

            {/* Size Facet */}
            {facets.sizes.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-neutral-600 mb-2">Size</p>
                <div className="flex flex-wrap gap-1.5">
                  {facets.sizes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => updateParam('size', size === s ? null : s)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                        size === s
                          ? 'bg-[#D4145A] text-white border-[#D4145A]'
                          : 'border-black/15 text-[#111111] hover:border-[#D4145A]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Color Facet */}
            {facets.colors.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-neutral-600 mb-2">Colour</p>
                <div className="flex flex-wrap gap-1.5">
                  {facets.colors.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateParam('color', color === c ? null : c)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                        color === c
                          ? 'bg-[#D4145A] text-white border-[#D4145A]'
                          : 'border-black/15 text-[#111111] hover:border-[#D4145A]'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Availability & Gift */}
            <div className="space-y-2 pt-2 border-t border-black/8">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStock}
                  onChange={(e) => updateParam('inStock', e.target.checked ? 'true' : null)}
                  className="rounded border-black/30 text-[#D4145A]"
                />
                <span>In stock only</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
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
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="rounded-xl border border-black/8 bg-white overflow-hidden animate-pulse"
                >
                  <div className="aspect-[3/4] bg-neutral-100" />
                  <div className="p-4 space-y-2">
                    <div className="h-3 w-20 bg-neutral-200 rounded" />
                    <div className="h-4 w-40 bg-neutral-200 rounded" />
                    <div className="h-4 w-24 bg-neutral-200 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-12 text-center">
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
              <div className="text-xs text-neutral-500 mb-4 tabular-nums">
                Showing {products.length} of {total} published {total === 1 ? 'outfit' : 'outfits'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-2">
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
    </div>
  );
}
