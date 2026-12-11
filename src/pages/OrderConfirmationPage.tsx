import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Download, MessageCircle, Package } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { downloadAuthorizedPdf } from '../utils/downloadPdf';
import type { OrderRecord } from '../types/store';
import { apiUrl } from '../lib/apiBase';

export function OrderConfirmationPage() {
  const { reference } = useParams();
  const [searchParams] = useSearchParams();
  const { customerToken, clearCart, showToast } = useStore();
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;

    const run = async () => {
      try {
        const txId = searchParams.get('transaction_id');
        const txRef = searchParams.get('tx_ref');
        if (txId && txRef) {
          const verifyRes = await fetch(
            apiUrl(
              `/api/payments/flutterwave/verify?transaction_id=${encodeURIComponent(
                txId
              )}&tx_ref=${encodeURIComponent(txRef)}`
            )
          );
          if (verifyRes.ok) {
            const vData = await verifyRes.json();
            if (vData.status === 'Successful') {
              clearCart();
            }
          }
        }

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
  }, [reference, searchParams, customerToken, clearCart]);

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
            <div className="flex flex-wrap gap-3 mt-2 text-xs">
              <span className="px-2.5 py-1 rounded-md bg-[#FFF1F6] text-[#D4145A] font-semibold">
                Order Status: {order.order_status}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-neutral-100 text-[#111111] font-semibold">
                Payment Status: {order.payment_status}
              </span>
            </div>
          </div>
        </div>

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
              `Hello! Here is my Casuals by Jasmine (CBJ) order receipt:\n\nOrder Ref: ${order.order_reference}\nStatus: ${order.order_status} (${order.payment_status})\nTotal: ${formatCAD(order.total_cents)}\n\nThank you!`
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
