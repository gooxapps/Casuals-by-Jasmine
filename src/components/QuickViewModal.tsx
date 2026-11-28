import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { SafeImage } from './SafeImage';

export function QuickViewModal() {
  const { quickViewProduct, setQuickViewProduct, addToCart } = useStore();
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (quickViewProduct) {
      const firstAvail =
        quickViewProduct.variants.find((v) => v.is_active && v.stock_quantity > 0) ||
        quickViewProduct.variants[0];
      setSelectedVariantId(firstAvail?.id || '');
      setQty(1);
    }
  }, [quickViewProduct]);

  if (!quickViewProduct) return null;

  const activeVariants = quickViewProduct.variants.filter((v) => v.is_active);
  const selectedVariant =
    activeVariants.find((v) => v.id === selectedVariantId) || activeVariants[0];
  const priceCents = selectedVariant?.price_override_cents ?? quickViewProduct.price_cents;

  const handleAdd = () => {
    if (!selectedVariant || selectedVariant.stock_quantity <= 0) return;
    addToCart({
      productId: quickViewProduct.id,
      variantId: selectedVariant.id,
      slug: quickViewProduct.slug,
      name: quickViewProduct.name,
      imageUrl: quickViewProduct.images[0]?.url || '',
      size: selectedVariant.size,
      color: selectedVariant.color,
      sku: selectedVariant.sku,
      unitPriceCents: priceCents,
      quantity: qty,
      maxStock: selectedVariant.stock_quantity,
    });
    setQuickViewProduct(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={() => setQuickViewProduct(null)}
      />
      <div className="relative bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl z-10 grid grid-cols-1 md:grid-cols-2 animate-cbj-fade">
        <button
          type="button"
          onClick={() => setQuickViewProduct(null)}
          aria-label="Close quick view"
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-white/95 text-[#111111] hover:text-[#D4145A] flex items-center justify-center shadow"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="aspect-[3/4] bg-[#F8F8F8]">
          <SafeImage
            src={quickViewProduct.images[0]?.url}
            alt={quickViewProduct.name}
            fallbackTitle={quickViewProduct.name}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-neutral-500 mb-1">
              {quickViewProduct.collections[0]?.name || 'Casuals by Jasmine'}
            </p>
            <h3 className="font-editorial text-2xl font-semibold text-[#111111]">
              {quickViewProduct.name}
            </h3>
            <div className="flex items-baseline gap-2.5 mt-2 tabular-nums">
              <span className="text-xl font-bold text-[#D4145A]">{formatCAD(priceCents)}</span>
              {quickViewProduct.compare_at_cents &&
                quickViewProduct.compare_at_cents > priceCents && (
                  <span className="text-sm text-neutral-400 line-through">
                    {formatCAD(quickViewProduct.compare_at_cents)}
                  </span>
                )}
            </div>
            <p className="text-sm text-neutral-600 mt-3 line-clamp-3 leading-relaxed">
              {quickViewProduct.description}
            </p>

            {activeVariants.length > 0 && (
              <div className="mt-5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 mb-2">
                  Select Size & Colour
                </label>
                <div className="flex flex-wrap gap-2">
                  {activeVariants.map((v) => {
                    const out = v.stock_quantity <= 0;
                    const active = selectedVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={out}
                        onClick={() => setSelectedVariantId(v.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'border-[#D4145A] bg-[#FFF1F6] text-[#D4145A]'
                            : out
                            ? 'border-neutral-200 text-neutral-400 line-through cursor-not-allowed'
                            : 'border-black/15 text-[#111111] hover:border-[#D4145A]'
                        }`}
                      >
                        {v.size} · {v.color}
                      </button>
                    );
                  })}
                </div>
                {selectedVariant && (
                  <p className="text-xs text-neutral-500 mt-2">
                    {selectedVariant.stock_quantity > 0
                      ? `${selectedVariant.stock_quantity} available in stock`
                      : 'Out of stock for this variant'}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={!selectedVariant || selectedVariant.stock_quantity <= 0}
              onClick={handleAdd}
              className="w-full py-3 px-4 bg-[#D4145A] hover:bg-[#B0104A] disabled:bg-neutral-300 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>
                {selectedVariant && selectedVariant.stock_quantity > 0 ? 'Add to Bag' : 'Sold Out'}
              </span>
            </button>
            <Link
              to={`/products/${quickViewProduct.slug}`}
              onClick={() => setQuickViewProduct(null)}
              className="block w-full py-2.5 px-4 border border-black/15 hover:border-[#111111] text-center text-sm font-medium rounded-lg transition-colors"
            >
              View Full Product Details
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
