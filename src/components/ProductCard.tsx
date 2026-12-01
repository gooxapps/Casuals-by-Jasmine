import React from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, ShoppingBag } from 'lucide-react';
import type { Product } from '../types/store';
import { centsToInputDollars, computeDiscountPercent, formatCAD } from '../utils/currency';
import { useStore } from '../context/StoreContext';
import { SafeImage } from './SafeImage';

export function ProductCard({ product }: { product: Product }) {
  const { wishlistIds, toggleWishlist, setQuickViewProduct, addToCart } = useStore();
  const isWishlisted = wishlistIds.includes(product.id);
  const mainImage = product.images[0]?.url;
  const discountPct = computeDiscountPercent(product.price_cents, product.compare_at_cents);
  const firstAvailableVariant =
    product.variants.find((v) => v.is_active && v.stock_quantity > 0) || product.variants[0];

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!firstAvailableVariant || product.total_stock <= 0) return;
    addToCart({
      productId: product.id,
      variantId: firstAvailableVariant.id,
      slug: product.slug,
      name: product.name,
      imageUrl: mainImage || '',
      size: firstAvailableVariant.size,
      color: firstAvailableVariant.color,
      sku: firstAvailableVariant.sku,
      unitPriceCents: firstAvailableVariant.price_override_cents ?? product.price_cents,
      quantity: 1,
      maxStock: firstAvailableVariant.stock_quantity,
    });
  };

  return (
    <article className="group flex flex-col bg-white rounded-lg sm:rounded-xl border border-black/8 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative aspect-[4/4.2] bg-[#F8F8F8] overflow-hidden">
        <Link to={`/products/${product.slug}`} className="block w-full h-full">
          <SafeImage
            src={mainImage}
            alt={product.name}
            fallbackTitle={product.name}
            className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </Link>

        <div className="absolute top-1.5 left-1.5 sm:top-2.5 sm:left-2.5 flex flex-col gap-1">
          {discountPct > 0 && (
            <span className="px-1.5 py-0.5 sm:px-2 sm:py-0.5 text-[10px] sm:text-[11px] font-semibold tracking-wide bg-[#D4145A] text-white rounded">
              -{discountPct}%
            </span>
          )}
          {product.total_stock <= 0 && (
            <span className="px-1.5 py-0.5 sm:px-2 sm:py-0.5 text-[10px] sm:text-[11px] font-semibold bg-[#111111]/85 text-white rounded">
              Sold Out
            </span>
          )}
        </div>

        <div className="absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shadow-sm transition-colors ${
              isWishlisted
                ? 'bg-[#D4145A] text-white'
                : 'bg-white/95 text-[#111111] hover:text-[#D4145A]'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isWishlisted ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            aria-label={`Quick view ${product.name}`}
            className="hidden sm:flex w-8 h-8 rounded-full bg-white/95 text-[#111111] hover:text-[#D4145A] items-center justify-center shadow-sm transition-colors"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>

        {product.total_stock > 0 && firstAvailableVariant && (
          <div className="hidden sm:block absolute inset-x-2.5 bottom-2.5 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
            <button
              type="button"
              onClick={handleQuickAdd}
              className="w-full py-2 px-2.5 bg-[#111111]/95 hover:bg-[#D4145A] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-sm"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Quick Add · {firstAvailableVariant.size}</span>
            </button>
          </div>
        )}
      </div>

      <div className="p-2 sm:p-3 flex flex-col flex-1 justify-between gap-1">
        <div>
          <div className="hidden sm:block text-[10px] uppercase tracking-wider text-neutral-500 mb-0.5 truncate">
            {product.collections[0]?.name || 'Casuals by Jasmine'}
          </div>
          <Link
            to={`/products/${product.slug}`}
            className="font-semibold text-[11px] sm:text-[13px] text-[#111111] hover:text-[#D4145A] transition-colors line-clamp-1 leading-snug block"
          >
            {product.name}
          </Link>
        </div>

        <div className="flex items-center justify-between gap-1 pt-0.5">
          <div className="flex items-baseline gap-1.5 tabular-nums min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-[#111111] truncate">
              <span className="sm:hidden">${centsToInputDollars(product.price_cents)}</span>
              <span className="hidden sm:inline">{formatCAD(product.price_cents)}</span>
            </span>
            {product.compare_at_cents && product.compare_at_cents > product.price_cents && (
              <span className="hidden md:inline text-[11px] text-neutral-400 line-through">
                {formatCAD(product.compare_at_cents)}
              </span>
            )}
          </div>
          {product.total_stock > 0 && firstAvailableVariant ? (
            <button
              type="button"
              onClick={handleQuickAdd}
              aria-label={`Add ${product.name} to bag`}
              className="sm:hidden w-7 h-7 rounded-md bg-[#111111] hover:bg-[#D4145A] text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
            </button>
          ) : null}
          <span className="hidden sm:inline text-[10px] text-neutral-500 shrink-0">
            {product.total_stock > 0 ? `${product.total_stock} left` : 'Out'}
          </span>
        </div>
      </div>
    </article>
  );
}
