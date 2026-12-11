import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  Lock,
  MessageCircle,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { SafeImage } from '../components/SafeImage';
import { apiUrl } from '../lib/apiBase';

type CheckoutMethod = 'square' | 'bank_transfer' | 'pay_on_delivery' | 'whatsapp';

export function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { cart, storefront, customer, clearCart, showToast } = useStore();
  const settings = storefront.settings;

  const squareEnabled = settings ? settings.square_enabled !== false : true;
  const squareReady = Boolean(
    squareEnabled && settings?.square_application_id && settings?.square_location_id
  );
  const bankTransferEnabled = Boolean(settings?.bank_transfer_enabled);
  const payOnDeliveryEnabled = Boolean(settings?.pay_on_delivery_enabled);
  const whatsappEnabled = settings ? settings.whatsapp_enabled !== false : true;

  const enabledMethods = useMemo<CheckoutMethod[]>(() => {
    const list: CheckoutMethod[] = [];
    if (squareEnabled) list.push('square');
    if (bankTransferEnabled) list.push('bank_transfer');
    if (payOnDeliveryEnabled) list.push('pay_on_delivery');
    if (whatsappEnabled) list.push('whatsapp');
    return list;
  }, [squareEnabled, bankTransferEnabled, payOnDeliveryEnabled, whatsappEnabled]);

  const requestedMethod = searchParams.get('method') as CheckoutMethod | null;
  const initialMethod: CheckoutMethod =
    requestedMethod && enabledMethods.includes(requestedMethod)
      ? requestedMethod
      : enabledMethods[0] || 'square';

  const [checkoutMethod, setCheckoutMethod] = useState<CheckoutMethod>(initialMethod);

  useEffect(() => {
    if (enabledMethods.length === 0) return;
    if (!enabledMethods.includes(checkoutMethod)) {
      setCheckoutMethod(enabledMethods[0]);
    }
  }, [enabledMethods, checkoutMethod]);

  const [customerName, setCustomerName] = useState(customer?.full_name || '');
  const [customerEmail, setCustomerEmail] = useState(customer?.email || '');
  const [customerPhone, setCustomerPhone] = useState(customer?.phone || '');
  const [country, setCountry] = useState<'CA' | 'US'>('CA');
  const [provinceState, setProvinceState] = useState('');
  const [city, setCity] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentReferenceNote, setPaymentReferenceNote] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState('');

  const [quote, setQuote] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);

  const cardInstanceRef = useRef<any>(null);
  const [cardMounted, setCardMounted] = useState(false);
  const [squareSdkError, setSquareSdkError] = useState('');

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
    if (checkoutMethod !== 'square' || !squareReady) {
      setCardMounted(false);
      setSquareSdkError('');
      return;
    }

    let cancelled = false;
    setCardMounted(false);
    setSquareSdkError('');

    const scriptId = 'square-web-payments-sdk';
    const isProd = (settings?.square_environment || 'production') === 'production';
    const scriptSrc = isProd
      ? 'https://web.squarecdn.com/v1/square.js'
      : 'https://sandbox.web.squarecdn.com/v1/square.js';

    const destroyExistingCard = async () => {
      if (cardInstanceRef.current) {
        try {
          await cardInstanceRef.current.destroy();
        } catch {
          // ignore cleanup errors
        }
        cardInstanceRef.current = null;
      }
      const container = document.getElementById('card-container');
      if (container) {
        container.innerHTML = '';
      }
    };

    const initCard = async () => {
      try {
        await destroyExistingCard();
        if (cancelled) return;
        if (!(window as any).Square || !settings?.square_application_id || !settings?.square_location_id) {
          setSquareSdkError('Square payment form could not be initialized.');
          return;
        }
        const payments = (window as any).Square.payments(
          settings.square_application_id.trim(),
          settings.square_location_id.trim()
        );
        const card = await payments.card();
        if (cancelled) {
          try {
            await card.destroy();
          } catch {
            // ignore
          }
          return;
        }
        await card.attach('#card-container');
        cardInstanceRef.current = card;
        setCardMounted(true);
      } catch (err: any) {
        if (!cancelled) {
          setSquareSdkError(err?.message || 'Unable to load card payment form.');
        }
      }
    };

    const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existingScript && existingScript.src !== scriptSrc) {
      existingScript.remove();
    }

    const activeScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!activeScript) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = scriptSrc;
      script.async = true;
      script.onload = () => {
        initCard();
      };
      script.onerror = () => {
        if (!cancelled) {
          setSquareSdkError('Unable to reach Square payment script. Please check your connection or choose another method.');
        }
      };
      document.body.appendChild(script);
    } else if ((window as any).Square) {
      initCard();
    } else {
      activeScript.addEventListener('load', initCard, { once: true });
    }

    return () => {
      cancelled = true;
      destroyExistingCard();
    };
  }, [
    checkoutMethod,
    squareReady,
    settings?.square_application_id,
    settings?.square_location_id,
    settings?.square_environment,
  ]);

  useEffect(() => {
    if (cart.length === 0) return;
    fetch(apiUrl('/api/shipping-tax-quote'), {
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
          const available = Array.isArray(data.availableZones) ? data.availableZones : [];
          const stillValid = available.some((z: any) => z.id === selectedZoneId);
          if ((!selectedZoneId || !stillValid) && available.length > 0) {
            setSelectedZoneId(data.chosenZone?.id || available[0].id);
          } else if (available.length === 0 && selectedZoneId) {
            setSelectedZoneId('');
          }
        }
      })
      .catch(() => {});
  }, [cart, country, provinceState, selectedZoneId]);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (enabledMethods.length === 0) {
      showToast('No checkout method is currently available.', 'error');
      return;
    }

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
        const res = await fetch(apiUrl('/api/orders/whatsapp'), {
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
      } else if (checkoutMethod === 'bank_transfer') {
        const res = await fetch(apiUrl('/api/orders/bank-transfer'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, paymentReferenceNote }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Unable to place bank transfer order', 'error');
          return;
        }
        clearCart();
        showToast(`Order ${data.orderReference} placed! Follow the bank transfer instructions on your receipt.`, 'success');
        navigate(`/order-confirmation/${encodeURIComponent(data.orderReference)}`);
      } else if (checkoutMethod === 'pay_on_delivery') {
        const res = await fetch(apiUrl('/api/orders/pay-on-delivery'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Unable to place Pay on Delivery order', 'error');
          return;
        }
        clearCart();
        showToast(`Order ${data.orderReference} confirmed for Pay on Delivery!`, 'success');
        navigate(`/order-confirmation/${encodeURIComponent(data.orderReference)}`);
      } else {
        if (!squareReady || !cardInstanceRef.current) {
          showToast('Square card checkout is not ready yet. Please select another payment method or retry.', 'error');
          return;
        }
        const tokenResult = await cardInstanceRef.current.tokenize();
        if (tokenResult.status !== 'OK') {
          showToast(tokenResult.errors?.[0]?.message || 'Card tokenization failed', 'error');
          return;
        }
        const sourceId = tokenResult.token;
        const res = await fetch(apiUrl('/api/payments/square/charge'), {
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
        navigate(`/order-confirmation/${encodeURIComponent(data.orderReference)}`);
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

          <div className="flex flex-wrap gap-3">
            {whatsappResult.whatsappConfigured && whatsappResult.whatsappUrl && (
              <a
                href={whatsappResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Open WhatsApp & Send Order</span>
              </a>
            )}
            <Link
              to={`/order-confirmation/${whatsappResult.orderReference}`}
              className="px-5 py-3 rounded-lg border border-black/15 text-sm font-semibold hover:border-[#111111]"
            >
              View Order Receipt & PDF Invoice
            </Link>
          </div>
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

  const hasBankDetails = Boolean(
    settings?.bank_name ||
      settings?.bank_account_name ||
      settings?.bank_account_number ||
      settings?.bank_routing_info ||
      settings?.bank_etransfer_email
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-black/8 pb-5">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-[#111111]">Checkout</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Guest checkout supported · Prices in Canadian Dollars (CAD)
          </p>
        </div>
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
                  onChange={(e) => {
                    const nextCountry = e.target.value === 'US' ? 'US' : 'CA';
                    setCountry(nextCountry);
                    setSelectedZoneId('');
                  }}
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
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold flex items-center gap-2">
                <Truck className="w-5 h-5 text-[#D4145A]" />
                <span>2. Shipping & Delivery Method</span>
              </h2>
              <span className="text-xs text-neutral-500">
                {country === 'US' ? 'United States' : 'Canada'}
              </span>
            </div>

            {quote?.availableZones?.length > 0 ? (
              <div className="space-y-2.5">
                {quote.availableZones.map((z: any) => {
                  const isFree =
                    z.rate_cents === 0 ||
                    (z.free_threshold_cents && quote?.subtotalCents >= z.free_threshold_cents);
                  return (
                    <label
                      key={z.id}
                      className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        selectedZoneId === z.id
                          ? 'border-[#D4145A] bg-[#FFF1F6]/50'
                          : 'border-black/10 hover:border-black/25'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="shippingZone"
                          checked={selectedZoneId === z.id}
                          onChange={() => setSelectedZoneId(z.id)}
                          className="mt-0.5 accent-[#D4145A]"
                        />
                        <div>
                          <div className="text-sm font-semibold text-[#111111]">{z.method_name}</div>
                          <div className="text-xs text-neutral-500 mt-0.5">
                            {z.description}
                            {z.estimated_delivery ? ` · ${z.estimated_delivery}` : ''}
                          </div>
                          {z.free_threshold_cents && z.rate_cents > 0 && !isFree && (
                            <div className="text-[11px] text-[#D4145A] font-medium mt-0.5">
                              Free on orders over {formatCAD(z.free_threshold_cents)}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-sm font-bold tabular-nums shrink-0 text-[#111111]">
                        {isFree ? 'FREE' : formatCAD(z.rate_cents)}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[#F8F8F8] border border-black/8 text-xs text-neutral-600">
                Delivery timing and courier confirmation will be coordinated for your address after order submission.
              </div>
            )}
          </div>

          {/* Payment Method */}
          <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
            <h2 className="font-editorial text-xl font-bold">3. Payment Method</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {squareEnabled && (
                <button
                  type="button"
                  onClick={() => setCheckoutMethod('square')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    checkoutMethod === 'square'
                      ? 'border-[#D4145A] bg-[#FFF1F6]'
                      : 'border-black/15 hover:border-[#D4145A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-sm text-[#111111]">
                      <CreditCard className="w-4 h-4 text-[#D4145A]" />
                      <span>Square Card Payment</span>
                    </div>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#D4145A] text-white">
                      Default
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 mt-1">
                    Pay immediately by Credit or Debit Card in CAD.
                  </p>
                </button>
              )}

              {bankTransferEnabled && (
                <button
                  type="button"
                  onClick={() => setCheckoutMethod('bank_transfer')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    checkoutMethod === 'bank_transfer'
                      ? 'border-[#D4145A] bg-[#FFF1F6]'
                      : 'border-black/15 hover:border-[#D4145A]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-[#111111]">
                    <Building2 className="w-4 h-4 text-[#D4145A]" />
                    <span>{settings?.bank_transfer_label || 'Bank Transfer / Interac e-Transfer'}</span>
                  </div>
                  <p className="text-xs text-neutral-600 mt-1">
                    Transfer directly to our bank account or Interac e-Transfer.
                  </p>
                </button>
              )}

              {payOnDeliveryEnabled && (
                <button
                  type="button"
                  onClick={() => setCheckoutMethod('pay_on_delivery')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    checkoutMethod === 'pay_on_delivery'
                      ? 'border-[#D4145A] bg-[#FFF1F6]'
                      : 'border-black/15 hover:border-[#D4145A]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-[#111111]">
                    <Banknote className="w-4 h-4 text-[#D4145A]" />
                    <span>{settings?.pay_on_delivery_label || 'Pay on Delivery'}</span>
                  </div>
                  <p className="text-xs text-neutral-600 mt-1">
                    Pay when your order arrives at your doorstep.
                  </p>
                </button>
              )}

              {whatsappEnabled && (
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
                    Saves your order & sends a prepared summary to CBJ on WhatsApp.
                  </p>
                </button>
              )}
            </div>

            {checkoutMethod === 'square' && squareEnabled && (
              <div className="pt-2 space-y-2">
                {squareReady ? (
                  <>
                    <label className="block text-xs font-semibold text-neutral-700">
                      Credit / Debit Card Details (Square) *
                    </label>
                    <div
                      id="card-container"
                      className="p-3 rounded-xl border border-black/15 bg-white min-h-[100px]"
                    />
                    {squareSdkError ? (
                      <p className="text-xs text-red-600 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{squareSdkError}</span>
                      </p>
                    ) : (
                      <p className="text-[11px] text-neutral-500">
                        {cardMounted
                          ? `Secured by Square Payments SDK (${settings?.square_environment || 'production'}).`
                          : 'Loading secure Square card input...'}
                      </p>
                    )}
                  </>
                ) : (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    Online card entry is currently unavailable. Please choose{' '}
                    {bankTransferEnabled ? 'Bank Transfer, ' : ''}
                    {payOnDeliveryEnabled ? 'Pay on Delivery, ' : ''}
                    {whatsappEnabled ? 'or Order via WhatsApp ' : ''}
                    to complete your purchase.
                  </div>
                )}
              </div>
            )}

            {checkoutMethod === 'bank_transfer' && bankTransferEnabled && (
              <div className="pt-2 space-y-3 bg-[#FFF1F6]/40 border border-[#D4145A]/15 rounded-xl p-4">
                <p className="text-xs font-bold text-[#111111]">
                  Bank Transfer / Interac e-Transfer Details
                </p>
                {hasBankDetails ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {settings?.bank_name && (
                      <div>
                        <span className="text-neutral-500 block">Bank Name</span>
                        <span className="font-semibold text-[#111111]">{settings.bank_name}</span>
                      </div>
                    )}
                    {settings?.bank_account_name && (
                      <div>
                        <span className="text-neutral-500 block">Account Name</span>
                        <span className="font-semibold text-[#111111]">{settings.bank_account_name}</span>
                      </div>
                    )}
                    {settings?.bank_account_number && (
                      <div>
                        <span className="text-neutral-500 block">Account Number</span>
                        <span className="font-mono font-semibold text-[#111111]">{settings.bank_account_number}</span>
                      </div>
                    )}
                    {settings?.bank_routing_info && (
                      <div>
                        <span className="text-neutral-500 block">Transit / Institution / Routing</span>
                        <span className="font-mono font-semibold text-[#111111]">{settings.bank_routing_info}</span>
                      </div>
                    )}
                    {settings?.bank_etransfer_email && (
                      <div className="sm:col-span-2">
                        <span className="text-neutral-500 block">Interac e-Transfer Email</span>
                        <span className="font-semibold text-[#D4145A]">{settings.bank_etransfer_email}</span>
                      </div>
                    )}
                  </div>
                ) : null}
                {settings?.bank_transfer_instructions && (
                  <p className="text-xs text-neutral-700 leading-relaxed">
                    {settings.bank_transfer_instructions}
                  </p>
                )}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Sender Name / Transfer Reference (optional)
                  </label>
                  <input
                    type="text"
                    value={paymentReferenceNote}
                    onChange={(e) => setPaymentReferenceNote(e.target.value)}
                    placeholder="e.g. Name on bank account or e-Transfer ref"
                    className="w-full px-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
                  />
                </div>
              </div>
            )}

            {checkoutMethod === 'pay_on_delivery' && payOnDeliveryEnabled && (
              <div className="pt-2 bg-[#FFF1F6]/40 border border-[#D4145A]/15 rounded-xl p-4 text-xs text-neutral-700 space-y-1">
                <p className="font-bold text-[#111111]">Pay on Delivery Information</p>
                <p className="leading-relaxed">
                  {settings?.pay_on_delivery_instructions ||
                    'Pay with cash or mobile/card terminal when your order arrives at your doorstep.'}
                </p>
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
              <span className="text-neutral-600">
                Shipping {quote?.chosenZone ? `(${quote.chosenZone.method_name})` : ''}
              </span>
              <span>
                {quote?.chosenZone
                  ? quote.shippingCents === 0
                    ? 'FREE'
                    : formatCAD(quote.shippingCents)
                  : 'To be confirmed'}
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
            disabled={
              submitting ||
              enabledMethods.length === 0 ||
              (checkoutMethod === 'square' && (!squareReady || !cardMounted))
            }
            className="w-full py-3.5 px-5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] disabled:bg-neutral-300 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {checkoutMethod === 'whatsapp' ? (
              <>
                <MessageCircle className="w-4 h-4" />
                <span>{submitting ? 'Creating Order...' : 'Place WhatsApp Order'}</span>
              </>
            ) : checkoutMethod === 'bank_transfer' ? (
              <>
                <Building2 className="w-4 h-4" />
                <span>{submitting ? 'Placing Order...' : 'Place Order (Bank Transfer)'}</span>
              </>
            ) : checkoutMethod === 'pay_on_delivery' ? (
              <>
                <Banknote className="w-4 h-4" />
                <span>{submitting ? 'Confirming Order...' : 'Place Order (Pay on Delivery)'}</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Processing Payment...' : 'Pay securely with Square'}</span>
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
