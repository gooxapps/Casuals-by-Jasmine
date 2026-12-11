import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import type { Product, Review } from '../types/store';
import { computeDiscountPercent, formatCAD } from '../utils/currency';
import { useStore } from '../context/StoreContext';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';
import { apiUrl } from '../lib/apiBase';

export function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const {
    addToCart,
    wishlistIds,
    toggleWishlist,
    customer,
    customerToken,
    showToast,
  } = useStore();

  const [product, setProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [qty, setQty] = useState(1);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  // Review form state
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [submittingRev, setSubmittingRev] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    fetch(apiUrl(`/api/products/${encodeURIComponent(slug)}`))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (cancelled) return;
        const p: Product = data.product;
        setProduct(p);
        setReviews(data.reviews || []);
        setRelated(data.related || []);
        setSelectedImageIdx(0);
        const firstAvail =
          p.variants.find((v) => v.is_active && v.stock_quantity > 0) || p.variants[0];
        setSelectedVariantId(firstAvail?.id || '');
        setQty(1);
      })
      .catch(() => {
        if (!cancelled) setProduct(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (product) {
      document.title = product.seo_title || `${product.name} — Casuals by Jasmine (CBJ)`;
    }
  }, [product]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 animate-pulse">
          <div className="aspect-[3/4] rounded-2xl bg-neutral-100" />
          <div className="space-y-4">
            <div className="h-4 w-32 bg-neutral-200 rounded" />
            <div className="h-8 w-72 bg-neutral-200 rounded" />
            <div className="h-6 w-28 bg-neutral-200 rounded" />
            <div className="h-24 w-full bg-neutral-200 rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <h1 className="font-editorial text-3xl font-bold mb-3">Outfit Not Found</h1>
        <p className="text-sm text-neutral-600 mb-6">
          This piece may have been unpublished or moved. Browse our active collections below.
        </p>
        <Link
          to="/shop"
          className="px-6 py-3 rounded-lg bg-[#D4145A] text-white text-sm font-semibold"
        >
          Back to Shop
        </Link>
      </div>
    );
  }

  const activeVariants = product.variants.filter((v) => v.is_active);
  const selectedVariant =
    activeVariants.find((v) => v.id === selectedVariantId) || activeVariants[0];
  const unitPriceCents = selectedVariant?.price_override_cents ?? product.price_cents;
  const discountPct = computeDiscountPercent(unitPriceCents, product.compare_at_cents);
  const isWishlisted = wishlistIds.includes(product.id);
  const mainImg = product.images[selectedImageIdx]?.url || product.images[0]?.url;

  const buildCartPayload = () => {
    if (!selectedVariant || selectedVariant.stock_quantity <= 0) return null;
    return {
      productId: product.id,
      variantId: selectedVariant.id,
      slug: product.slug,
      name: product.name,
      imageUrl: product.images[0]?.url || '',
      size: selectedVariant.size,
      color: selectedVariant.color,
      sku: selectedVariant.sku,
      unitPriceCents,
      quantity: Math.min(qty, selectedVariant.stock_quantity),
      maxStock: selectedVariant.stock_quantity,
    };
  };

  const handleAddToCart = () => {
    const item = buildCartPayload();
    if (item) addToCart(item);
  };

  const handleBuyNow = () => {
    const item = buildCartPayload();
    if (!item) return;
    addToCart(item);
    navigate('/checkout');
  };

  const handleWhatsAppOrder = () => {
    const item = buildCartPayload();
    if (!item) return;
    addToCart(item);
    navigate('/checkout?method=whatsapp');
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) {
      showToast('Please sign in to your customer account to submit a review.', 'info');
      return;
    }
    setSubmittingRev(true);
    try {
      const res = await fetch(apiUrl('/api/customer/reviews'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({
          productId: product.id,
          rating: revRating,
          title: revTitle,
          body: revBody,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not submit review', 'error');
      } else {
        showToast(data.message, 'success');
        setRevTitle('');
        setRevBody('');
      }
    } catch {
      showToast('Unable to submit review.', 'error');
    } finally {
      setSubmittingRev(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <nav className="text-xs text-neutral-500 mb-6 flex items-center gap-2">
        <Link to="/" className="hover:text-[#D4145A]">
          Home
        </Link>
        <span>/</span>
        <Link to="/shop" className="hover:text-[#D4145A]">
          Shop
        </Link>
        {product.collections[0] && (
          <>
            <span>/</span>
            <Link
              to={`/collections/${product.collections[0].slug}`}
              className="hover:text-[#D4145A]"
            >
              {product.collections[0].name}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="text-[#111111] font-medium truncate">{product.name}</span>
      </nav>

      {/* Main Split: Gallery Left + Purchase Module Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Gallery */}
        <div className="lg:col-span-7 space-y-4">
          <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-[#F8F8F8] border border-black/8">
            <SafeImage
              src={mainImg}
              alt={product.name}
              fallbackTitle={product.name}
              className="w-full h-full object-cover"
            />
          </div>
          {product.images.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
              {product.images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImageIdx(idx)}
                  className={`aspect-[3/4] rounded-lg overflow-hidden border-2 transition-all ${
                    selectedImageIdx === idx
                      ? 'border-[#D4145A]'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={img.url}
                    alt={img.alt_text || product.name}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Purchase Module */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-6 bg-white rounded-2xl border border-black/8 p-6 sm:p-8">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-neutral-500 mb-1.5">
              <span className="uppercase tracking-wider">
                {product.collections.map((c) => c.name).join(' · ') || 'Casuals by Jasmine'}
              </span>
              <span className="font-mono">SKU: {selectedVariant?.sku || product.sku}</span>
            </div>
            <h1 className="font-editorial text-3xl font-bold text-[#111111]">{product.name}</h1>

            <div className="flex items-baseline gap-3 mt-3 tabular-nums">
              <span className="text-2xl font-bold text-[#D4145A]">
                {formatCAD(unitPriceCents)}
              </span>
              {product.compare_at_cents && product.compare_at_cents > unitPriceCents && (
                <>
                  <span className="text-base text-neutral-400 line-through">
                    {formatCAD(product.compare_at_cents)}
                  </span>
                  <span className="text-xs font-bold text-[#D4145A]">Save {discountPct}%</span>
                </>
              )}
            </div>
          </div>

          <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
            {product.description}
          </p>

          {/* Variant Selector */}
          {activeVariants.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-black/8">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Size & Colour
                </span>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4145A] hover:underline"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>Size Guide</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {activeVariants.map((v) => {
                  const out = v.stock_quantity <= 0;
                  const active = selectedVariant?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setQty(1);
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center gap-2 transition-colors ${
                        active
                          ? 'border-[#D4145A] bg-[#FFF1F6] text-[#D4145A]'
                          : out
                          ? 'border-neutral-200 text-neutral-400 line-through'
                          : 'border-black/15 text-[#111111] hover:border-[#D4145A]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: v.color_hex || '#111111' }}
                      />
                      <span>
                        {v.size} · {v.color}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedVariant && (
                <p className="text-xs font-medium">
                  {selectedVariant.stock_quantity > 0 ? (
                    <span className="text-emerald-700">
                      In Stock ({selectedVariant.stock_quantity} available)
                    </span>
                  ) : (
                    <span className="text-red-600">Selected variant is out of stock</span>
                  )}
                </p>
              )}
            </div>
          )}

          {/* Quantity & Actions */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-black/15 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="p-3 hover:bg-neutral-100"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-bold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) => Math.min(selectedVariant?.stock_quantity || 1, q + 1))
                  }
                  className="p-3 hover:bg-neutral-100"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={!selectedVariant || selectedVariant.stock_quantity <= 0}
                onClick={handleAddToCart}
                className="flex-1 py-3 px-5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] disabled:bg-neutral-300 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {selectedVariant && selectedVariant.stock_quantity > 0
                    ? 'Add to Cart'
                    : 'Out of Stock'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                aria-label="Toggle wishlist"
                className={`p-3 rounded-lg border transition-colors ${
                  isWishlisted
                    ? 'border-[#D4145A] bg-[#FFF1F6] text-[#D4145A]'
                    : 'border-black/15 text-[#111111] hover:border-[#D4145A]'
                }`}
              >
                <Heart className={`w-5 h-5 ${isWishlisted ? 'fill-current' : ''}`} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!selectedVariant || selectedVariant.stock_quantity <= 0}
                onClick={handleBuyNow}
                className="py-2.5 px-4 rounded-lg bg-[#111111] hover:bg-neutral-800 disabled:bg-neutral-300 text-white text-xs font-semibold transition-colors"
              >
                Buy Now
              </button>
              <button
                type="button"
                disabled={!selectedVariant || selectedVariant.stock_quantity <= 0}
                onClick={handleWhatsAppOrder}
                className="py-2.5 px-4 rounded-lg border border-[#111111] hover:bg-[#FFF1F6] disabled:opacity-40 text-[#111111] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#D4145A]" />
                <span>Order via WhatsApp</span>
              </button>
            </div>
          </div>

          {/* Shipping & Return Accordions */}
          <div className="pt-4 border-t border-black/8 space-y-3 text-xs text-neutral-600">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-[#D4145A] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#111111]">Shipping Across Canada & USA:</strong> Exact
                shipping methods and CAD rates are calculated at checkout by destination.
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#D4145A] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#111111]">Returns Policy:</strong>{' '}
                <Link to="/pages/returns-policy" className="text-[#D4145A] underline">
                  View return & exchange guidelines
                </Link>
                .
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Reviews Section */}
      <section className="mt-16 pt-12 border-t border-black/8 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-editorial text-2xl font-bold text-[#111111]">
            Customer Reviews ({reviews.length})
          </h2>
          {reviews.length === 0 ? (
            <div className="bg-[#F8F8F8] rounded-xl p-6 text-sm text-neutral-600">
              No approved reviews for this outfit yet.
            </div>
          ) : (
            <div className="space-y-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="bg-white rounded-xl border border-black/8 p-5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1 text-[#D4145A]">
                      {Array.from({ length: rev.rating }).map((_, i) => (
                        <Star key={i} className="w-4 h-4 fill-current" />
                      ))}
                    </div>
                    {rev.is_verified_purchase && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified Purchase
                      </span>
                    )}
                  </div>
                  {rev.title && <h3 className="font-semibold text-sm mb-1">{rev.title}</h3>}
                  <p className="text-sm text-neutral-700">{rev.body}</p>
                  <p className="text-xs text-neutral-400 mt-2">{rev.author_name}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-6">
            <h3 className="font-editorial text-xl font-bold mb-2">Write a Review</h3>
            {!customer ? (
              <p className="text-sm text-neutral-600">
                <Link to="/account" className="text-[#D4145A] font-semibold underline">
                  Sign in to your customer account
                </Link>{' '}
                to share your feedback. Verified-buyer labels are linked automatically to real orders.
              </p>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-3 mt-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Rating</label>
                  <select
                    value={revRating}
                    onChange={(e) => setRevRating(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-black/15 bg-white text-sm"
                  >
                    <option value={5}>5 Stars — Loved it</option>
                    <option value={4}>4 Stars — Very good</option>
                    <option value={3}>3 Stars — Good</option>
                    <option value={2}>2 Stars — Fair</option>
                    <option value={1}>1 Star — Needs improvement</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Headline (optional)</label>
                  <input
                    type="text"
                    value={revTitle}
                    onChange={(e) => setRevTitle(e.target.value)}
                    placeholder="Beautiful fit and fabric"
                    className="w-full px-3 py-2 rounded-lg border border-black/15 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Your Review</label>
                  <textarea
                    rows={3}
                    required
                    value={revBody}
                    onChange={(e) => setRevBody(e.target.value)}
                    placeholder="Share how the outfit fits and feels..."
                    className="w-full px-3 py-2 rounded-lg border border-black/15 bg-white text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingRev}
                  className="w-full py-2.5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold transition-colors"
                >
                  {submittingRev ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="mt-16 pt-12 border-t border-black/8">
          <h2 className="font-editorial text-2xl font-bold mb-6">You May Also Love</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Size Guide Modal */}
      {sizeGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setSizeGuideOpen(false)}
          />
          <div className="relative bg-white rounded-2xl max-w-lg w-full p-6 z-10 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-editorial text-xl font-bold">CBJ General Size Guide</h3>
              <button
                type="button"
                onClick={() => setSizeGuideOpen(false)}
                className="p-1.5 rounded-full hover:bg-neutral-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-neutral-600 mb-4">
              Measurements below are general North American ready-to-wear guidelines in inches.
              Relaxed Boubous and kaftans offer generous drape.
            </p>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-black/10 text-neutral-500">
                  <th className="py-2">Size</th>
                  <th className="py-2">Bust</th>
                  <th className="py-2">Waist</th>
                  <th className="py-2">Hips</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6">
                <tr>
                  <td className="py-2 font-semibold">Small (S)</td>
                  <td className="py-2">34–35"</td>
                  <td className="py-2">27–28"</td>
                  <td className="py-2">37–38"</td>
                </tr>
                <tr>
                  <td className="py-2 font-semibold">Medium (M)</td>
                  <td className="py-2">36–37"</td>
                  <td className="py-2">29–30"</td>
                  <td className="py-2">39–40"</td>
                </tr>
                <tr>
                  <td className="py-2 font-semibold">Large (L)</td>
                  <td className="py-2">38–40"</td>
                  <td className="py-2">31–33"</td>
                  <td className="py-2">41–43"</td>
                </tr>
                <tr>
                  <td className="py-2 font-semibold">XL</td>
                  <td className="py-2">41–43"</td>
                  <td className="py-2">34–36"</td>
                  <td className="py-2">44–46"</td>
                </tr>
                <tr>
                  <td className="py-2 font-semibold">XXL</td>
                  <td className="py-2">44–47"</td>
                  <td className="py-2">37–40"</td>
                  <td className="py-2">47–50"</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
