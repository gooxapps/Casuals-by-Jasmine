import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Building2, CheckCircle2, Clock, Download, MessageCircle, Package, Truck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { downloadAuthorizedPdf } from '../utils/downloadPdf';
import type { OrderRecord } from '../types/store';
import { apiUrl } from '../lib/apiBase';

function formatPaymentMethodLabel(method: OrderRecord['payment_method'], settings?: any) {
  switch (method) {
    case 'square':
      return 'Square Card Payment';
    case 'bank_transfer':
      return settings?.bank_transfer_label || 'Bank Transfer / Interac e-Transfer';
    case 'pay_on_delivery':
      return settings?.pay_on_delivery_label || 'Pay on Delivery';
    case 'whatsapp':
      return 'WhatsApp Order';
    case 'manual':
      return 'Manual Confirmation';
    case 'flutterwave':
      return 'Online Card Payment';
    default:
      return String(method || 'Online Payment');
  }
}

export function OrderConfirmationPage() {
  const { reference } = useParams();
  const { customerToken, storefront, showToast } = useStore();
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const settings = storefront.settings;

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;

    const run = async () => {
      try {
        const res = await fetch(apiUrl(`/api/customer/orders/${encodeURIComponent(reference)}`), {
          headers: customerToken ? { Authorization: `Bearer ${customerToken}` } : {},
        });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setOrder(data.order);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [reference, customerToken]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm text-neutral-600">
        Loading order status...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <h1 className="font-editorial text-3xl font-bold mb-2">Order Not Found</h1>
        <Link to="/shop" className="text-sm font-semibold text-[#D4145A] underline">
          Return to Shop
        </Link>
      </div>
    );
  }

  const paymentMethodLabel = formatPaymentMethodLabel(order.payment_method, settings);

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="bg-white rounded-2xl border border-black/10 p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-full bg-[#FFF1F6] flex items-center justify-center shrink-0">
            {order.payment_status === 'Successful' ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            ) : (
              <Clock className="w-6 h-6 text-[#D4145A]" />
            )}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Order Receipt
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
              {order.order_reference}
            </h1>
            <div className="flex flex-wrap gap-2 mt-2 text-xs">
              <span className="px-2.5 py-1 rounded-md bg-[#FFF1F6] text-[#D4145A] font-semibold">
                Order Status: {order.order_status}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-neutral-100 text-[#111111] font-semibold">
                Payment Status: {order.payment_status}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-neutral-100 text-neutral-700 font-semibold">
                Method: {paymentMethodLabel}
              </span>
            </div>
          </div>
        </div>

        {order.payment_method === 'bank_transfer' && order.payment_status !== 'Successful' && (
          <div className="rounded-xl border border-[#D4145A]/25 bg-[#FFF1F6]/60 p-4 space-y-2 text-xs text-neutral-800">
            <div className="flex items-center gap-2 font-bold text-[#111111] text-sm">
              <Building2 className="w-4 h-4 text-[#D4145A]" />
              <span>Bank Transfer / Interac e-Transfer Details</span>
            </div>
            {settings?.bank_transfer_instructions && (
              <p className="text-neutral-700 leading-relaxed">
                {settings.bank_transfer_instructions}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {settings?.bank_etransfer_email && (
                <div>
                  <span className="text-neutral-500">Interac e-Transfer:</span>{' '}
                  <strong className="select-all">{settings.bank_etransfer_email}</strong>
                </div>
              )}
              {settings?.bank_name && (
                <div>
                  <span className="text-neutral-500">Bank:</span>{' '}
                  <strong>{settings.bank_name}</strong>
                </div>
              )}
              {settings?.bank_account_name && (
                <div>
                  <span className="text-neutral-500">Account Name:</span>{' '}
                  <strong>{settings.bank_account_name}</strong>
                </div>
              )}
              {settings?.bank_account_number && (
                <div>
                  <span className="text-neutral-500">Account Number:</span>{' '}
                  <strong className="font-mono select-all">{settings.bank_account_number}</strong>
                </div>
              )}
              {settings?.bank_routing_info && (
                <div className="sm:col-span-2">
                  <span className="text-neutral-500">Transit / Routing Info:</span>{' '}
                  <strong className="font-mono">{settings.bank_routing_info}</strong>
                </div>
              )}
            </div>
            <p className="text-[11px] text-[#D4145A] font-semibold pt-1">
              Please include your Order Reference ({order.order_reference}) in your transfer note.
            </p>
          </div>
        )}

        {order.payment_method === 'pay_on_delivery' && order.payment_status !== 'Successful' && (
          <div className="rounded-xl border border-black/10 bg-[#FAFAFA] p-4 space-y-1.5 text-xs text-neutral-800">
            <div className="flex items-center gap-2 font-bold text-[#111111] text-sm">
              <Truck className="w-4 h-4 text-[#D4145A]" />
              <span>{settings?.pay_on_delivery_label || 'Pay on Delivery'}</span>
            </div>
            <p className="text-neutral-700 leading-relaxed">
              {settings?.pay_on_delivery_instructions ||
                'Your order has been received. Please have payment ready upon delivery.'}
            </p>
          </div>
        )}

        <div className="border-t border-black/8 pt-5 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-600 flex items-center gap-2">
            <Package className="w-4 h-4 text-[#D4145A]" />
            <span>Items Ordered</span>
          </h2>
          {(order.items || []).map((item) => (
            <div key={item.id} className="flex justify-between text-sm py-1.5">
              <span>
                {item.product_name} ({item.size} · {item.color}) × {item.quantity}
              </span>
              <span className="font-semibold tabular-nums">{formatCAD(item.line_total_cents)}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-black/8 pt-4 space-y-1.5 text-sm tabular-nums">
          <div className="flex justify-between text-neutral-600">
            <span>Subtotal</span>
            <span>{formatCAD(order.subtotal_cents)}</span>
          </div>
          <div className="flex justify-between text-neutral-600">
            <span>Shipping ({order.shipping_method_name || 'Standard'})</span>
            <span>{formatCAD(order.shipping_cents)}</span>
          </div>
          <div className="flex justify-between text-neutral-600">
            <span>Taxes</span>
            <span>{formatCAD(order.tax_cents)}</span>
          </div>
          <div className="flex justify-between text-base font-bold pt-2 border-t border-black/8">
            <span>Total ({order.currency})</span>
            <span className="text-[#D4145A]">{formatCAD(order.total_cents)}</span>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={downloading}
            onClick={async () => {
              setDownloading(true);
              try {
                await downloadAuthorizedPdf(
                  `/api/customer/orders/${encodeURIComponent(order.order_reference)}/invoice.pdf`,
                  `CBJ-Invoice-${order.order_reference}.pdf`,
                  customerToken
                );
                showToast(`Downloaded CBJ-Invoice-${order.order_reference}.pdf`, 'success');
              } catch (err: any) {
                showToast(err?.message || 'Failed to download PDF invoice', 'error');
              } finally {
                setDownloading(false);
              }
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#111111] hover:bg-neutral-800 text-white text-sm font-semibold"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Preparing PDF...' : 'Download PDF Invoice'}</span>
          </button>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `Hello! Here is my Casuals by Jasmine (CBJ) order receipt:\n\nOrder Ref: ${order.order_reference}\nPayment Method: ${paymentMethodLabel}\nStatus: ${order.order_status} (${order.payment_status})\nTotal: ${formatCAD(order.total_cents)}\n\nThank you!`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#25D366] hover:bg-[#20ba5a] text-white text-sm font-semibold"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Share Receipt to WhatsApp</span>
          </a>

          <Link
            to="/shop"
            className="px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-sm font-semibold"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}

