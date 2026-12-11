import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageCircle, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { SafeImage } from '../components/SafeImage';
import { apiUrl } from '../lib/apiBase';

export function CartPage() {
  const { cart, updateCartQty, removeFromCart, cartSubtotalCents } = useStore();
  const [country, setCountry] = useState<'CA' | 'US'>('CA');
  const [provinceState, setProvinceState] = useState('ON');
  const [quote, setQuote] = useState<{
    shippingCents: number;
    taxCents: number;
    totalCents: number;
    shippingMethodName: string;
    chosenZone: any;
    taxRule: any;
  } | null>(null);

  useEffect(() => {
    if (cart.length === 0) {
      setQuote(null);
      return;
    }
    fetch(apiUrl('/api/shipping-tax-quote'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        country,
        provinceState,
        items: cart.map((c) => ({
          productId: c.productId,
          variantId: c.variantId,
          quantity: c.quantity,
        })),
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setQuote(data))
      .catch(() => setQuote(null));
  }, [cart, country, provinceState]);

  if (cart.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <div className="w-16 h-16 rounded-full bg-[#FFF1F6] flex items-center justify-center mx-auto mb-4">
          <ShoppingBag className="w-8 h-8 text-[#D4145A]" />
        </div>
        <h1 className="font-editorial text-3xl font-bold mb-2">Your Shopping Bag is Empty</h1>
        <p className="text-sm text-neutral-600 mb-6">
          Discover ready-to-wear Boubous, Ankara Dresses, Two-Piece Sets, Adire, and Aso Oke.
        </p>
        <Link
          to="/shop"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold"
        >
          <span>Continue Shopping</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-black/8 pb-5">
        <h1 className="font-editorial text-3xl font-bold text-[#111111]">Shopping Bag</h1>
        <Link to="/shop" className="text-sm font-semibold text-[#D4145A] hover:underline">
          Continue Shopping
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-black/8 divide-y divide-black/8">
          {cart.map((item) => (
            <div key={item.variantId} className="p-5 flex flex-col sm:flex-row gap-4 sm:items-center">
              <Link
                to={`/products/${item.slug}`}
                className="w-24 h-32 rounded-lg overflow-hidden bg-[#F8F8F8] shrink-0"
              >
                <SafeImage src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
              </Link>
              <div className="flex-1 min-w-0">
                <Link
                  to={`/products/${item.slug}`}
                  className="font-semibold text-base text-[#111111] hover:text-[#D4145A]"
                >
                  {item.name}
                </Link>
                <p className="text-xs text-neutral-500 mt-1">
                  Size: {item.size} · Colour: {item.color} · SKU: {item.sku}
                </p>
                <p className="text-sm font-semibold text-neutral-700 mt-1 tabular-nums">
                  {formatCAD(item.unitPriceCents)} each
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4">
                <div className="inline-flex items-center border border-black/15 rounded-lg">
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.variantId, item.quantity - 1)}
                    className="p-2 hover:bg-neutral-100"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-3 text-sm font-semibold tabular-nums">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.variantId, item.quantity + 1)}
                    className="p-2 hover:bg-neutral-100"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-right min-w-[100px] tabular-nums">
                  <div className="font-bold text-sm text-[#111111]">
                    {formatCAD(item.unitPriceCents * item.quantity)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removeFromCart(item.variantId)}
                  className="p-2 text-neutral-400 hover:text-red-600"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Summary & Estimator */}
        <div className="lg:col-span-4 bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-6 space-y-5">
          <h2 className="font-editorial text-xl font-bold text-[#111111]">Order Summary</h2>

          <div className="space-y-2.5 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1">
                  Country
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value === 'US' ? 'US' : 'CA')}
                  className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-xs"
                >
                  <option value="CA">Canada</option>
                  <option value="US">United States</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1">
                  Province / State
                </label>
                <input
                  type="text"
                  value={provinceState}
                  onChange={(e) => setProvinceState(e.target.value)}
                  placeholder="e.g. ON, QC, NY"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-xs"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-black/10 space-y-2 tabular-nums">
              <div className="flex justify-between">
                <span className="text-neutral-600">Subtotal</span>
                <span className="font-semibold">{formatCAD(cartSubtotalCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-600">Estimated Shipping</span>
                <span className="font-medium">
                  {quote?.chosenZone ? formatCAD(quote.shippingCents) : 'Calculated at checkout'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-600">Estimated Taxes</span>
                <span className="font-medium">
                  {quote?.taxRule ? formatCAD(quote.taxCents) : 'Calculated at checkout'}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-black/10 text-base font-bold">
                <span>Estimated Total</span>
                <span className="text-[#D4145A]">
                  {formatCAD(quote ? quote.totalCents : cartSubtotalCents)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <Link
              to="/checkout"
              className="block w-full py-3 px-4 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold text-center transition-colors"
            >
              Proceed to Checkout
            </Link>
            <Link
              to="/checkout?method=whatsapp"
              className="w-full py-2.5 px-4 rounded-lg bg-[#111111] hover:bg-neutral-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Order via WhatsApp</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
