import React from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, ShoppingBag } from 'lucide-react';
import type { Product } from '../types/store';
import { computeDiscountPercent, formatCAD } from '../utils/currency';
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
    <article className="group flex flex-col bg-white rounded-xl border border-black/8 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative aspect-[3/4] bg-[#F8F8F8] overflow-hidden">
        <Link to={`/products/${product.slug}`} className="block w-full h-full">
          <SafeImage
            src={mainImage}
            alt={product.name}
            fallbackTitle={product.name}
            className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </Link>

        <div className="absolute top-3 left-3 flex flex-col gap-1.5">
          {discountPct > 0 && (
            <span className="px-2.5 py-1 text-[11px] font-semibold tracking-wide bg-[#D4145A] text-white rounded-md">
              -{discountPct}%
            </span>
          )}
          {product.total_stock <= 0 && (
            <span className="px-2.5 py-1 text-[11px] font-semibold bg-[#111111]/85 text-white rounded-md">
              Sold Out
            </span>
          )}
        </div>

        <div className="absolute top-3 right-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm transition-colors ${
              isWishlisted
                ? 'bg-[#D4145A] text-white'
                : 'bg-white/95 text-[#111111] hover:text-[#D4145A]'
            }`}
          >
            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            aria-label={`Quick view ${product.name}`}
            className="w-9 h-9 rounded-full bg-white/95 text-[#111111] hover:text-[#D4145A] flex items-center justify-center shadow-sm transition-colors"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>

        {product.total_stock > 0 && firstAvailableVariant && (
          <div className="absolute inset-x-3 bottom-3 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
            <button
              type="button"
              onClick={handleQuickAdd}
              className="w-full py-2.5 px-3 bg-[#111111]/95 hover:bg-[#D4145A] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Quick Add · {firstAvailableVariant.size}</span>
            </button>
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1 justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-neutral-500 mb-1 truncate">
            {product.collections[0]?.name || 'Casuals by Jasmine'}
          </div>
          <Link
            to={`/products/${product.slug}`}
            className="font-semibold text-[15px] text-[#111111] hover:text-[#D4145A] transition-colors line-clamp-1"
          >
            {product.name}
          </Link>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-sm font-bold text-[#111111]">
              {formatCAD(product.price_cents)}
            </span>
            {product.compare_at_cents && product.compare_at_cents > product.price_cents && (
              <span className="text-xs text-neutral-400 line-through">
                {formatCAD(product.compare_at_cents)}
              </span>
            )}
          </div>
          <span className="text-[11px] text-neutral-500">
            {product.total_stock > 0 ? `${product.total_stock} in stock` : 'Out of stock'}
          </span>
        </div>
      </div>
    </article>
  );
}
