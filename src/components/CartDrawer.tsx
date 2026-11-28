import React from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { SafeImage } from './SafeImage';

export function CartDrawer() {
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    updateCartQty,
    removeFromCart,
    cartSubtotalCents,
  } = useStore();

  if (!isCartOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={() => setIsCartOpen(false)}
      />

      <aside className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10 animate-cbj-fade">
        <div className="px-6 py-4 border-b border-black/8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#D4145A]" />
            <h2 className="font-editorial text-lg font-semibold text-[#111111]">
              Your Shopping Bag
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setIsCartOpen(false)}
            aria-label="Close bag"
            className="p-2 rounded-full hover:bg-[#FFF1F6] text-[#111111]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-16 h-16 rounded-full bg-[#FFF1F6] flex items-center justify-center mb-4">
                <ShoppingBag className="w-7 h-7 text-[#D4145A]" />
              </div>
              <h3 className="font-editorial text-lg font-semibold mb-1">Your bag is empty</h3>
              <p className="text-sm text-neutral-500 max-w-xs mb-6">
                Explore our Boubous, Ankara Dresses, Two-Piece Sets, Adire, and Aso Oke collections.
              </p>
              <Link
                to="/shop"
                onClick={() => setIsCartOpen(false)}
                className="px-6 py-2.5 bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold rounded-lg transition-colors"
              >
                Shop the Collection
              </Link>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.variantId}
                className="flex gap-4 pb-4 border-b border-black/6 last:border-none"
              >
                <Link
                  to={`/products/${item.slug}`}
                  onClick={() => setIsCartOpen(false)}
                  className="w-20 h-24 rounded-lg overflow-hidden bg-[#F8F8F8] shrink-0"
                >
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                </Link>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/products/${item.slug}`}
                      onClick={() => setIsCartOpen(false)}
                      className="text-sm font-semibold text-[#111111] hover:text-[#D4145A] truncate"
                    >
                      {item.name}
                    </Link>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.variantId)}
                      aria-label={`Remove ${item.name}`}
                      className="text-neutral-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Size: {item.size} · Colour: {item.color}
                  </p>
                  <div className="flex items-center justify-between mt-3">
                    <div className="inline-flex items-center border border-black/15 rounded-lg">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.variantId, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="p-1.5 hover:bg-neutral-100"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-xs font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.variantId, item.quantity + 1)}
                        aria-label="Increase quantity"
                        className="p-1.5 hover:bg-neutral-100"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-[#111111]">
                      {formatCAD(item.unitPriceCents * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && (
          <div className="border-t border-black/8 px-6 py-5 bg-[#FFF1F6]/40 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-neutral-600">Subtotal</span>
              <span className="text-base font-bold tabular-nums text-[#111111]">
                {formatCAD(cartSubtotalCents)}
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              Shipping and applicable taxes are calculated at checkout for Canada & USA.
            </p>
            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <Link
                to="/checkout"
                onClick={() => setIsCartOpen(false)}
                className="w-full py-3 px-4 bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold rounded-lg text-center transition-colors"
              >
                Proceed to Checkout
              </Link>
              <Link
                to="/checkout?method=whatsapp"
                onClick={() => setIsCartOpen(false)}
                className="w-full py-2.5 px-4 bg-[#111111] hover:bg-neutral-800 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Order via WhatsApp</span>
              </Link>
              <Link
                to="/cart"
                onClick={() => setIsCartOpen(false)}
                className="text-center text-xs font-semibold text-[#111111] hover:text-[#D4145A] py-1"
              >
                View Full Bag
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
