import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Lock,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { SafeImage } from '../components/SafeImage';

export function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const { cart, storefront, customer, clearCart, showToast } = useStore();
  const settings = storefront.settings;

  const squareReady = Boolean(
    settings?.square_enabled && settings?.square_application_id && settings?.square_location_id
  );

  const initialMethod =
    searchParams.get('method') === 'whatsapp'
      ? 'whatsapp'
      : squareReady
      ? 'square'
      : 'online';
  const [checkoutMethod, setCheckoutMethod] = useState<'online' | 'whatsapp' | 'square'>(initialMethod);

  const [customerName, setCustomerName] = useState(customer?.full_name || '');
  const [customerEmail, setCustomerEmail] = useState(customer?.email || '');
  const [customerPhone, setCustomerPhone] = useState(customer?.phone || '');
  const [country, setCountry] = useState<'CA' | 'US'>('CA');
  const [provinceState, setProvinceState] = useState('');
  const [city, setCity] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState('');

  const [quote, setQuote] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);

  const cardInstanceRef = useRef<any>(null);
  const [cardMounted, setCardMounted] = useState(false);

  // WhatsApp Created Pending Order State
  const [whatsappResult, setWhatsappResult] = useState<{
    orderReference: string;
    totalCents: number;
    whatsappConfigured: boolean;
    whatsappUrl: string | null;
    whatsappMessage: string;
  } | null>(null);

  useEffect(() => {
    if (customer) {
      setCustomerName((prev) => prev || customer.full_name);
      setCustomerEmail((prev) => prev || customer.email);
      setCustomerPhone((prev) => prev || customer.phone);
    }
  }, [customer]);

  useEffect(() => {
    if (checkoutMethod !== 'square' || !squareReady) return;

    const scriptId = 'square-web-payments-sdk';
    const isProd = settings?.square_environment === 'production';
    const scriptSrc = isProd
      ? 'https://web.squarecdn.com/v1/square.js'
      : 'https://sandbox.web.squarecdn.com/v1/square.js';

    let existingScript = document.getElementById(scriptId) as HTMLScriptElement;
    const initCard = async () => {
      try {
        if (!(window as any).Square || !settings?.square_application_id || !settings?.square_location_id) return;
        const payments = (window as any).Square.payments(
          settings.square_application_id,
          settings.square_location_id
        );
        const card = await payments.card();
        await card.attach('#card-container');
        cardInstanceRef.current = card;
        setCardMounted(true);
      } catch (err) {
        console.error('Square payments initialization error:', err);
      }
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = scriptSrc;
      script.async = true;
      script.onload = () => {
        initCard();
      };
      document.body.appendChild(script);
    } else {
      initCard();
    }
  }, [checkoutMethod, squareReady, settings]);

  useEffect(() => {
    if (cart.length === 0) return;
    fetch('/api/shipping-tax-quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        country,
        provinceState,
        shippingZoneId: selectedZoneId || undefined,
        items: cart.map((c) => ({
          productId: c.productId,
          variantId: c.variantId,
          quantity: c.quantity,
        })),
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setQuote(data);
          if (!selectedZoneId && data.chosenZone?.id) {
            setSelectedZoneId(data.chosenZone.id);
          }
        }
      })
      .catch(() => {});
  }, [cart, country, provinceState, selectedZoneId]);

  const flutterwaveReady =
    Boolean(settings?.flutterwave_enabled) && Boolean(settings?.flutterwave_cad_verified);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);

    const payload = {
      customerName,
      customerEmail,
      customerPhone,
      country,
      provinceState,
      city,
      addressLine,
      postalCode,
      notes,
      shippingZoneId: selectedZoneId || undefined,
      items: cart.map((c) => ({
        productId: c.productId,
        variantId: c.variantId,
        quantity: c.quantity,
      })),
    };

    try {
      if (checkoutMethod === 'whatsapp') {
        const res = await fetch('/api/orders/whatsapp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Unable to create WhatsApp order', 'error');
          return;
        }
        setWhatsappResult(data);
        clearCart();
        showToast(`Order ${data.orderReference} saved! Send your message on WhatsApp.`, 'success');
      } else if (checkoutMethod === 'square') {
        if (!cardInstanceRef.current) {
          showToast('Square payment card form is not ready yet.', 'error');
          return;
        }
        const tokenResult = await cardInstanceRef.current.tokenize();
        if (tokenResult.status !== 'OK') {
          showToast(tokenResult.errors?.[0]?.message || 'Card tokenization failed', 'error');
          return;
        }
        const sourceId = tokenResult.token;
        const res = await fetch('/api/payments/square/charge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, sourceId }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Square payment failed', 'error');
          return;
        }
        clearCart();
        window.location.href = `/order-confirmation/${data.orderReference}`;
      } else {
        const res = await fetch('/api/payments/flutterwave/initialize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Online payment initialization failed', 'error');
          return;
        }
        window.location.href = data.paymentLink;
      }
    } catch {
      showToast('Network error while processing order.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (whatsappResult) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-black/10 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-full bg-[#FFF1F6] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-[#D4145A]" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D4145A]">
                Pending WhatsApp Order Created
              </p>
              <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
                Order Reference: {whatsappResult.orderReference}
              </h1>
              <p className="text-sm text-neutral-600 mt-1">
                Your order has been saved with status <strong>Awaiting Payment</strong>. Please
                send the prepared message on WhatsApp to coordinate payment and delivery with our
                team.
              </p>
            </div>
          </div>

          <div className="bg-[#F8F8F8] rounded-xl p-4 border border-black/8">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
              Prepared WhatsApp Order Summary
            </p>
            <pre className="text-xs whitespace-pre-wrap font-sans text-neutral-800 leading-relaxed">
              {whatsappResult.whatsappMessage}
            </pre>
          </div>

          {whatsappResult.whatsappConfigured && whatsappResult.whatsappUrl ? (
            <div className="flex flex-wrap gap-3">
              <a
                href={whatsappResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Open WhatsApp & Send Order</span>
              </a>
              <Link
                to={`/order-confirmation/${whatsappResult.orderReference}`}
                className="px-5 py-3 rounded-lg border border-black/15 text-sm font-semibold hover:border-[#111111]"
              >
                View Order Receipt
              </Link>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p className="font-semibold">
                WhatsApp store phone number is not yet configured in Admin &gt; Website Settings.
              </p>
              <p>
                Your pending order ({whatsappResult.orderReference}) is safely recorded in the
                database. Once the store administrator sets the official CBJ WhatsApp number,
                direct WhatsApp launch links will appear automatically.
              </p>
              <Link
                to={`/order-confirmation/${whatsappResult.orderReference}`}
                className="inline-block font-semibold text-[#D4145A] underline pt-1"
              >
                View Order Receipt
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <h1 className="font-editorial text-3xl font-bold mb-3">Your Checkout Bag is Empty</h1>
        <p className="text-sm text-neutral-600 mb-6">
          Add outfits from our collections before proceeding to checkout.
        </p>
        <Link
          to="/shop"
          className="px-6 py-3 rounded-lg bg-[#D4145A] text-white text-sm font-semibold"
        >
          Browse Outfits
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-black/8 pb-5">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-[#111111]">Checkout</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Guest checkout supported · Prices in Canadian Dollars (CAD)
          </p>
        </div>
        {!customer && (
          <Link to="/account" className="text-xs font-semibold text-[#D4145A] hover:underline">
            Have an account? Sign in
          </Link>
        )}
      </div>

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Delivery & Payment Choice */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
            <h2 className="font-editorial text-xl font-bold">1. Contact & Delivery Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Country *
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value === 'US' ? 'US' : 'CA')}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 bg-white text-sm"
                >
                  <option value="CA">Canada</option>
                  <option value="US">United States</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Province / State *
                </label>
                <input
                  type="text"
                  required
                  value={provinceState}
                  onChange={(e) => setProvinceState(e.target.value)}
                  placeholder={country === 'CA' ? 'e.g. Ontario / ON' : 'e.g. New York / NY'}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  City *
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Postal / ZIP Code *
                </label>
                <input
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Street Delivery Address *
                </label>
                <input
                  type="text"
                  required
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Order Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery instructions or fit notes..."
                  className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Shipping Method Selection */}
          <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-3">
            <h2 className="font-editorial text-xl font-bold">2. Shipping Method</h2>
            {quote?.availableZones?.length > 0 ? (
              <div className="space-y-2">
                {quote.availableZones.map((z: any) => (
                  <label
                    key={z.id}
                    className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer ${
                      selectedZoneId === z.id
                        ? 'border-[#D4145A] bg-[#FFF1F6]/50'
                        : 'border-black/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="shippingZone"
                        checked={selectedZoneId === z.id}
                        onChange={() => setSelectedZoneId(z.id)}
                        className="text-[#D4145A]"
                      />
                      <div>
                        <div className="text-sm font-semibold">{z.method_name}</div>
                        <div className="text-xs text-neutral-500">
                          {z.description} {z.estimated_delivery ? `· ${z.estimated_delivery}` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-bold tabular-nums">
                      {z.free_threshold_cents && quote.subtotalCents >= z.free_threshold_cents
                        ? 'FREE'
                        : formatCAD(z.rate_cents)}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-600 bg-[#F8F8F8] p-3.5 rounded-lg">
                Shipping rates for {country === 'CA' ? 'Canada' : 'United States'} have not yet
                been configured in Admin &gt; Website Settings. You can proceed via WhatsApp
                ordering so our team confirms exact shipping before payment.
              </p>
            )}
          </div>

          {/* Payment Method */}
          <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
            <h2 className="font-editorial text-xl font-bold">3. Checkout Option</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {squareReady && (
                <button
                  type="button"
                  onClick={() => setCheckoutMethod('square')}
                  className={`p-4 rounded-xl border text-left transition-colors sm:col-span-2 ${
                    checkoutMethod === 'square'
                      ? 'border-[#D4145A] bg-[#FFF1F6]'
                      : 'border-black/15 hover:border-[#D4145A]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-[#111111]">
                    <CreditCard className="w-4 h-4 text-[#D4145A]" />
                    <span>Square Secure Card Checkout (CAD)</span>
                  </div>
                  <p className="text-xs text-neutral-600 mt-1">
                    Pay securely with credit or debit card via Square Web Payments.
                  </p>
                </button>
              )}

              <button
                type="button"
                onClick={() => setCheckoutMethod('whatsapp')}
                className={`p-4 rounded-xl border text-left transition-colors ${
                  checkoutMethod === 'whatsapp'
                    ? 'border-[#D4145A] bg-[#FFF1F6]'
                    : 'border-black/15 hover:border-[#D4145A]'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm text-[#111111]">
                  <MessageCircle className="w-4 h-4 text-[#D4145A]" />
                  <span>Order via WhatsApp</span>
                </div>
                <p className="text-xs text-neutral-600 mt-1">
                  Saves your pending order & prepares a detailed WhatsApp summary for CBJ.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCheckoutMethod('online')}
                className={`p-4 rounded-xl border text-left transition-colors ${
                  checkoutMethod === 'online'
                    ? 'border-[#D4145A] bg-[#FFF1F6]'
                    : 'border-black/15 hover:border-[#D4145A]'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm text-[#111111]">
                  <CreditCard className="w-4 h-4 text-[#D4145A]" />
                  <span>Online Checkout (Flutterwave CAD)</span>
                </div>
                <p className="text-xs text-neutral-600 mt-1">
                  {flutterwaveReady
                    ? 'Verified CAD online payment via Flutterwave.'
                    : 'Pending CAD merchant settlement verification.'}
                </p>
              </button>
            </div>

            {checkoutMethod === 'square' && (
              <div className="pt-3 space-y-2">
                <label className="block text-xs font-semibold text-neutral-700">
                  Credit Card Details (Square) *
                </label>
                <div id="card-container" className="p-3 rounded-xl border border-black/15 bg-white min-h-[100px]"></div>
                <p className="text-[11px] text-neutral-500">
                  Secured by Square Payments SDK ({settings?.square_environment || 'sandbox'} mode).
                </p>
              </div>
            )}

            {checkoutMethod === 'online' && !flutterwaveReady && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <p className="font-semibold">
                    Live Flutterwave CAD Checkout is Currently Disabled
                  </p>
                  <p className="mt-1">
                    Per CBJ payment compliance, live online checkout remains disabled until the
                    merchant account&apos;s CAD currency acceptance, country eligibility, and
                    server keys are verified in Admin &gt; Website Settings. Please choose{' '}
                    <strong>Order via WhatsApp</strong> or <strong>Square</strong> to complete your order now.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Order Review & Submit */}
        <div className="lg:col-span-5 bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-6 space-y-5 lg:sticky lg:top-24">
          <h2 className="font-editorial text-xl font-bold">Order Review</h2>
          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {cart.map((item) => (
              <div key={item.variantId} className="flex items-center gap-3 text-sm">
                <div className="w-12 h-16 rounded-md overflow-hidden bg-white shrink-0 border border-black/8">
                  <SafeImage src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{item.name}</div>
                  <div className="text-xs text-neutral-500">
                    {item.size} · {item.color} · Qty {item.quantity}
                  </div>
                </div>
                <div className="font-bold tabular-nums">
                  {formatCAD(item.unitPriceCents * item.quantity)}
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-black/10 space-y-2 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-neutral-600">Subtotal</span>
              <span className="font-semibold">
                {formatCAD(
                  quote?.subtotalCents ??
                    cart.reduce((a, b) => a + b.unitPriceCents * b.quantity, 0)
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-600">Shipping</span>
              <span>
                {quote?.chosenZone ? formatCAD(quote.shippingCents) : 'To be confirmed'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-600">
                Taxes {quote?.taxRule ? `(${quote.taxRule.label})` : ''}
              </span>
              <span>{quote?.taxRule ? formatCAD(quote.taxCents) : 'To be confirmed'}</span>
            </div>
            <div className="flex justify-between pt-3 border-t border-black/10 text-base font-bold">
              <span>Total (CAD)</span>
              <span className="text-[#D4145A]">
                {formatCAD(
                  quote?.totalCents ??
                    cart.reduce((a, b) => a + b.unitPriceCents * b.quantity, 0)
                )}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || (checkoutMethod === 'online' && !flutterwaveReady)}
            className="w-full py-3.5 px-5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] disabled:bg-neutral-300 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {checkoutMethod === 'whatsapp' ? (
              <>
                <MessageCircle className="w-4 h-4" />
                <span>{submitting ? 'Creating Order...' : 'Place WhatsApp Order'}</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Initializing Payment...' : 'Pay Securely with Flutterwave'}</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-neutral-500 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D4145A]" />
            <span>Stock & CAD totals are verified securely on our server.</span>
          </p>
        </div>
      </form>
    </div>
  );
}
