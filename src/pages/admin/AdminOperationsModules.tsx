import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  MessageCircle,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Upload,
  Users,
} from 'lucide-react';
import { formatCAD } from '../../utils/currency';
import { useStore } from '../../context/StoreContext';
import type { OrderRecord, Review, StoreEvent } from '../../types/store';
import { SafeImage } from '../../components/SafeImage';
import { uploadAdminImage } from '../../utils/uploadMedia';
import { downloadAuthorizedPdf } from '../../utils/downloadPdf';
import { apiUrl } from '../../lib/apiBase';

export function AdminOverviewModule({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { adminToken } = useStore();
  const [data, setData] = useState<any | null>(null);

  useEffect(() => {
    fetch(apiUrl('/api/admin/overview'), {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .catch(() => {});
  }, [adminToken]);

  if (!data) {
    return <div className="text-sm text-neutral-500">Loading store overview...</div>;
  }

  const m = data.metrics;
  const maxRev = Math.max(1, ...(data.revenueSeries || []).map((r: any) => r.revenueCents));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111111]">Store Dashboard</h1>
          <p className="text-xs text-neutral-500">
            Live database metrics · Verified CAD orders only
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            + Add Product
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2 rounded-lg border border-black/15 text-xs font-semibold"
          >
            Website Settings
          </button>
        </div>
      </div>

      {/* Real KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Verified Paid Revenue',
            value: formatCAD(m.verifiedRevenueCents),
            icon: ShoppingBag,
          },
          { label: 'Total Orders', value: String(m.totalOrders), icon: Package },
          { label: 'Pending / Processing', value: String(m.pendingOrders), icon: AlertTriangle },
          { label: 'Registered Customers', value: String(m.totalCustomers), icon: Users },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white rounded-xl border border-black/8 p-5 flex items-start justify-between"
            >
              <div>
                <p className="text-xs text-neutral-500">{kpi.label}</p>
                <p className="text-xl font-bold text-[#111111] mt-1 tabular-nums">{kpi.value}</p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-[#FFF1F6] flex items-center justify-center">
                <Icon className="w-4 h-4 text-[#D4145A]" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Real Paid Revenue Chart */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-black/8 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold">Verified Paid Revenue (CAD)</h2>
            <span className="text-xs text-neutral-500 tabular-nums">
              {m.publishedProducts} published products
            </span>
          </div>
          {data.revenueSeries.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-center bg-[#FFF1F6]/40 rounded-xl p-6">
              <p className="text-sm font-semibold text-[#111111]">No Verified Paid Orders Yet</p>
              <p className="text-xs text-neutral-600 mt-1 max-w-sm">
                Revenue charts appear automatically from real verified online payments or auditable
                manual payment confirmations.
              </p>
            </div>
          ) : (
            <div className="h-44 flex items-end gap-3 pt-4">
              {data.revenueSeries.map((pt: any) => {
                const heightPct = Math.max(8, Math.round((pt.revenueCents / maxRev) * 100));
                return (
                  <div key={pt.day} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <div
                      className="w-full max-w-[40px] rounded-t-md bg-[#D4145A]"
                      style={{ height: `${heightPct}%` }}
                      title={`${pt.day}: ${formatCAD(pt.revenueCents)}`}
                    />
                    <span className="text-[10px] text-neutral-500 tabular-nums">
                      {pt.day.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Low Stock Alerts */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-black/8 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold">Low Stock Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#D4145A] hover:underline"
            >
              Manage Inventory
            </button>
          </div>
          {data.lowStockVariants.length === 0 ? (
            <p className="text-xs text-neutral-500">No low-stock variants flagged.</p>
          ) : (
            <div className="space-y-2.5 text-xs tabular-nums">
              {data.lowStockVariants.map((v: any) => (
                <div key={v.id} className="flex justify-between items-center py-1.5 border-b border-black/6">
                  <div>
                    <div className="font-semibold">{v.product_name}</div>
                    <div className="text-neutral-500">
                      {v.size} · {v.color} ({v.sku})
                    </div>
                  </div>
                  <span className="font-bold text-[#D4145A]">{v.stock_quantity} left</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white rounded-2xl border border-black/8 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold">Recent Orders</h2>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-semibold text-[#D4145A] hover:underline"
          >
            View All Orders
          </button>
        </div>
        {data.recentOrders.length === 0 ? (
          <p className="text-xs text-neutral-500">
            No orders have been placed yet. Both online checkout and WhatsApp orders appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="text-neutral-500 border-b border-black/8">
                <tr>
                  <th className="py-2">Reference</th>
                  <th className="py-2">Customer</th>
                  <th className="py-2">Channel</th>
                  <th className="py-2">Payment</th>
                  <th className="py-2">Order Status</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6">
                {data.recentOrders.map((o: any) => (
                  <tr key={o.id}>
                    <td className="py-2.5 font-mono font-bold">{o.order_reference}</td>
                    <td className="py-2.5">{o.customer_name}</td>
                    <td className="py-2.5 uppercase">{o.order_channel}</td>
                    <td className="py-2.5">{o.payment_status}</td>
                    <td className="py-2.5">{o.order_status}</td>
                    <td className="py-2.5 text-right font-semibold">{formatCAD(o.total_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminOrdersModule() {
  const { adminToken, showToast } = useStore();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [selected, setSelected] = useState<any | null>(null);
  const [confirmModal, setConfirmModal] = useState(false);
  const [manualReason, setManualReason] = useState('');
  const [manualRef, setManualRef] = useState('');

  const loadOrders = async () => {
    if (!adminToken) return;
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (statusFilter) params.set('status', statusFilter);
    if (channelFilter) params.set('channel', channelFilter);
    const res = await fetch(apiUrl(`/api/admin/orders?${params.toString()}`), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders || []);
      if (selected) {
        const updated = (d.orders || []).find((o: any) => o.id === selected.id);
        if (updated) setSelected(updated);
      }
    }
  };

  useEffect(() => {
    loadOrders();
  }, [q, statusFilter, channelFilter, adminToken]);

  const handleUpdateOrder = async (orderId: string, patch: any) => {
    const res = await fetch(apiUrl(`/api/admin/orders/${orderId}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(patch),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'Update failed', 'error');
      return;
    }
    showToast('Order updated.', 'success');
    loadOrders();
  };

  const handleManualConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const res = await fetch(apiUrl(`/api/admin/orders/${selected.id}/manual-payment-confirm`), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: manualReason, referenceNote: manualRef }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'Manual confirmation failed', 'error');
      return;
    }
    showToast('Payment confirmed & logged to audit trail.', 'success');
    setConfirmModal(false);
    setManualReason('');
    setManualRef('');
    loadOrders();
  };

  const handleCsvExport = async () => {
    const res = await fetch(apiUrl('/api/admin/orders/export/csv'), {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cbj-orders-export.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Orders Management</h1>
          <p className="text-xs text-neutral-500">
            Manage online and WhatsApp-originated orders, statuses, and payment audits.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCsvExport}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-black/15 hover:border-[#D4145A] text-xs font-semibold bg-white"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search reference or customer..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
          />
        </div>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
        >
          <option value="">All Channels</option>
          <option value="whatsapp">WhatsApp Orders</option>
          <option value="online">Online Checkout</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
        >
          <option value="">All Order Statuses</option>
          {[
            'Awaiting Payment',
            'Payment Pending',
            'Paid',
            'Processing',
            'Shipped',
            'Delivered',
            'Cancelled',
            'Refunded',
          ].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={`${selected ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white rounded-2xl border border-black/8 overflow-x-auto`}>
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-[#F8F8F8] border-b border-black/8 text-neutral-600">
              <tr>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Order Status</th>
                <th className="py-3 px-4 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-500">
                    No matching orders found.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelected(o)}
                    className={`cursor-pointer hover:bg-[#FFF1F6]/40 ${
                      selected?.id === o.id ? 'bg-[#FFF1F6]' : ''
                    }`}
                  >
                    <td className="py-3 px-4 font-mono font-bold">{o.order_reference}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{o.customer_name}</div>
                      <div className="text-[11px] text-neutral-500">{o.customer_email}</div>
                    </td>
                    <td className="py-3 px-4">
                      {o.order_channel === 'whatsapp' ? (
                        <span className="inline-flex items-center gap-1 text-[#D4145A] font-semibold">
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </span>
                      ) : (
                        <span className="capitalize">
                          {o.payment_method === 'bank_transfer'
                            ? 'Bank Transfer'
                            : o.payment_method === 'pay_on_delivery'
                              ? 'Pay on Delivery'
                              : o.payment_method === 'square'
                                ? 'Square'
                                : 'Online'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-medium">{o.payment_status}</td>
                    <td className="py-3 px-4 font-medium">{o.order_status}</td>
                    <td className="py-3 px-4 text-right font-bold">{formatCAD(o.total_cents)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {selected && (
          <div className="lg:col-span-5 bg-white rounded-2xl border border-black/8 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-black/8 pb-3">
              <div>
                <h2 className="font-mono text-base font-bold">{selected.order_reference}</h2>
                <p className="text-xs text-neutral-500">
                  {new Date(selected.created_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-xs text-neutral-500 hover:text-[#111111]"
              >
                Close
              </button>
            </div>

            <div className="text-xs space-y-1">
              <div className="font-bold">{selected.customer_name}</div>
              <div>
                {selected.customer_email} · {selected.customer_phone}
              </div>
              <div className="text-neutral-600">
                {selected.address_line}, {selected.city}, {selected.province_state},{' '}
                {selected.country} {selected.postal_code}
              </div>
              <div className="flex flex-wrap gap-2 pt-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-neutral-100 font-semibold">
                  Payment:{' '}
                  {selected.payment_method === 'bank_transfer'
                    ? 'Bank Transfer'
                    : selected.payment_method === 'pay_on_delivery'
                      ? 'Pay on Delivery'
                      : selected.payment_method === 'square'
                        ? 'Square Card'
                        : selected.payment_method === 'whatsapp'
                          ? 'WhatsApp'
                          : selected.payment_method}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#FFF1F6] text-[#D4145A] font-semibold">
                  Delivery: {selected.shipping_method_name || 'Standard Shipping'}
                </span>
              </div>
              {selected.notes && (
                <div className="pt-1 text-neutral-700 italic">Notes: {selected.notes}</div>
              )}
            </div>

            <div className="border-t border-black/8 pt-3 space-y-1.5 text-xs tabular-nums">
              {(selected.items || []).map((item: any) => (
                <div key={item.id} className="flex justify-between">
                  <span>
                    {item.product_name} ({item.size}/{item.color}) × {item.quantity}
                  </span>
                  <span className="font-semibold">{formatCAD(item.line_total_cents)}</span>
                </div>
              ))}
              <div className="flex justify-between pt-2 border-t border-black/8 font-bold text-sm">
                <span>Total</span>
                <span className="text-[#D4145A]">{formatCAD(selected.total_cents)}</span>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-black/8">
              <div>
                <label className="block text-xs font-semibold mb-1">Order Status</label>
                <select
                  value={selected.order_status}
                  onChange={(e) =>
                    handleUpdateOrder(selected.id, { order_status: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
                >
                  {[
                    'Awaiting Payment',
                    'Payment Pending',
                    'Paid',
                    'Processing',
                    'Shipped',
                    'Delivered',
                    'Cancelled',
                    'Refunded',
                  ].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Internal Admin Notes</label>
                <textarea
                  rows={2}
                  value={selected.internal_notes || ''}
                  onChange={(e) =>
                    setSelected({ ...selected, internal_notes: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateOrder(selected.id, {
                      internal_notes: selected.internal_notes,
                    })
                  }
                  className="mt-1.5 px-3 py-1.5 rounded bg-[#111111] text-white text-xs font-semibold"
                >
                  Save Notes
                </button>
              </div>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await downloadAuthorizedPdf(
                      `/api/admin/invoices/order/${encodeURIComponent(selected.id)}/pdf`,
                      `INV-${selected.order_reference}.pdf`,
                      adminToken
                    );
                    showToast(`Downloaded INV-${selected.order_reference}.pdf`, 'success');
                  } catch (err: any) {
                    showToast(err?.message || 'PDF download failed', 'error');
                  }
                }}
                className="w-full py-2 px-3 rounded-lg border border-black/15 hover:border-[#D4145A] text-[#111111] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4 text-[#D4145A]" />
                <span>Download PDF Invoice</span>
              </button>

              {selected.payment_status !== 'Successful' && (
                <div className="pt-2 border-t border-black/8">
                  <button
                    type="button"
                    onClick={() => setConfirmModal(true)}
                    className="w-full py-2 px-3 rounded-lg bg-[#FFF1F6] border border-[#D4145A]/30 text-[#D4145A] text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Auditable Manual Payment Confirmation</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {confirmModal && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setConfirmModal(false)} />
          <form
            onSubmit={handleManualConfirm}
            className="relative bg-white rounded-2xl max-w-md w-full p-6 z-10 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold">
              Confirm Offline Payment — {selected.order_reference}
            </h3>
            <p className="text-xs text-neutral-600">
              Only confirm if funds ({formatCAD(selected.total_cents)}) have been verified in CBJ
              records. This action records an audit log and deducts variant stock atomically.
            </p>
            <input
              type="text"
              required
              placeholder="Audit Reason (e.g. Verified Interac e-Transfer)"
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="text"
              placeholder="External Reference ID (optional)"
              value={manualRef}
              onChange={(e) => setManualRef(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(false)}
                className="px-4 py-2 rounded-lg border text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
              >
                Confirm & Deduct Stock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AdminCustomersModule() {
  const { adminToken, showToast } = useStore();
  const [customers, setCustomers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<{ customer: any; addresses: any[]; orders: any[] } | null>(
    null
  );

  const load = async () => {
    if (!adminToken) return;
    const res = await fetch(apiUrl('/api/admin/customers'), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) setCustomers((await res.json()).customers || []);
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const openDetail = async (id: string) => {
    const res = await fetch(apiUrl(`/api/admin/customers/${id}`), {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setDetail(await res.json());
    } else {
      showToast('Could not load customer details.', 'error');
    }
  };

  const toggleStatus = async (c: any) => {
    const res = await fetch(apiUrl(`/api/admin/customers/${c.id}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ is_active: !c.is_active }),
    });
    if (res.ok) {
      showToast('Customer status updated.', 'success');
      load();
      if (detail?.customer?.id === c.id) openDetail(c.id);
    }
  };

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(c.full_name || '').toLowerCase().includes(q) ||
      String(c.email || '').toLowerCase().includes(q) ||
      String(c.phone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Customers</h1>
          <p className="text-xs text-neutral-500">
            Registered customer accounts, addresses, and verified order history.
          </p>
        </div>
        <div className="relative w-64">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          className={`${
            detail ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white rounded-2xl border border-black/8 overflow-x-auto`}
        >
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-[#F8F8F8] border-b border-black/8">
              <tr>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Orders</th>
                <th className="py-3 px-4">Verified Spent</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-500">
                    {customers.length === 0
                      ? 'No registered customers yet.'
                      : 'No customers match your search.'}
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => openDetail(c.id)}
                    className={`cursor-pointer hover:bg-[#FFF1F6]/40 ${
                      detail?.customer?.id === c.id ? 'bg-[#FFF1F6]' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold">{c.full_name}</div>
                      <div className="text-neutral-500">{c.email}</div>
                    </td>
                    <td className="py-3 px-4">{c.phone || '—'}</td>
                    <td className="py-3 px-4">{c.order_count}</td>
                    <td className="py-3 px-4 font-semibold">{formatCAD(c.total_spent_cents)}</td>
                    <td className="py-3 px-4">{c.is_active ? 'Active' : 'Disabled'}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStatus(c);
                        }}
                        className="text-[#D4145A] font-semibold hover:underline"
                      >
                        {c.is_active ? 'Disable' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {detail && (
          <div className="lg:col-span-5 bg-white rounded-2xl border border-black/8 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-black/8 pb-3">
              <div>
                <h2 className="text-base font-bold">{detail.customer.full_name}</h2>
                <p className="text-xs text-neutral-500">{detail.customer.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="text-xs text-neutral-500 hover:text-[#111111]"
              >
                Close
              </button>
            </div>
            <div className="text-xs space-y-1">
              <div>
                <strong>Phone:</strong> {detail.customer.phone || 'Not provided'}
              </div>
              <div>
                <strong>Joined:</strong> {new Date(detail.customer.created_at).toLocaleDateString()}
              </div>
            </div>

            {detail.addresses.length > 0 && (
              <div className="border-t border-black/8 pt-3 space-y-1.5 text-xs">
                <div className="font-bold">Saved Addresses</div>
                {detail.addresses.map((a) => (
                  <div key={a.id} className="p-2 rounded-lg bg-[#F8F8F8]">
                    {a.address_line}, {a.city}, {a.province_state}, {a.country} {a.postal_code}
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-black/8 pt-3 space-y-2 text-xs">
              <div className="font-bold">Order History ({detail.orders.length})</div>
              {detail.orders.length === 0 ? (
                <p className="text-neutral-500">No orders placed by this customer yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto tabular-nums">
                  {detail.orders.map((o) => (
                    <div key={o.id} className="p-2.5 rounded-lg border border-black/8 space-y-1">
                      <div className="flex justify-between font-semibold">
                        <span className="font-mono">{o.order_reference}</span>
                        <span className="text-[#D4145A]">{formatCAD(o.total_cents)}</span>
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {o.order_status} · Payment: {o.payment_status} ·{' '}
                        {new Date(o.created_at).toLocaleDateString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminReviewsModule() {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [reviews, setReviews] = useState<Review[]>([]);

  const load = async () => {
    if (!adminToken) return;
    const res = await fetch(apiUrl('/api/admin/reviews'), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) setReviews((await res.json()).reviews || []);
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const updateStatus = async (id: string, status: string) => {
    const res = await fetch(apiUrl(`/api/admin/reviews/${id}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      showToast(`Review marked ${status}.`, 'success');
      load();
      refreshStorefront();
    }
  };

  const removeReview = async (id: string) => {
    const res = await fetch(apiUrl(`/api/admin/reviews/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      showToast('Review deleted.', 'info');
      load();
      refreshStorefront();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Customer Reviews Moderation</h1>
        <p className="text-xs text-neutral-500">
          Only approved reviews appear on the storefront. Verified labels come from real orders.
        </p>
      </div>

      {reviews.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/8 p-10 text-center text-sm text-neutral-500">
          No customer reviews submitted yet.
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => (
            <div key={r.id} className="bg-white rounded-xl border border-black/8 p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">{r.author_name}</span>
                  <span className="text-xs text-neutral-500">on {r.product_name}</span>
                  {r.is_verified_purchase && (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified Purchase
                    </span>
                  )}
                </div>
                <span className="text-xs font-semibold uppercase text-[#D4145A]">{r.status}</span>
              </div>
              <div className="flex items-center gap-1 text-[#D4145A]">
                {Array.from({ length: r.rating }).map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 fill-current" />
                ))}
              </div>
              {r.title && <div className="text-sm font-semibold">{r.title}</div>}
              <p className="text-sm text-neutral-700">{r.body}</p>
              <div className="flex flex-wrap gap-2 pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => updateStatus(r.id, 'approved')}
                  className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => updateStatus(r.id, 'hidden')}
                  className="px-3 py-1 rounded border font-semibold"
                >
                  Hide
                </button>
                <button
                  type="button"
                  onClick={() => updateStatus(r.id, 'rejected')}
                  className="px-3 py-1 rounded border font-semibold"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => removeReview(r.id)}
                  className="px-3 py-1 rounded text-red-600 font-semibold"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminEventsModule() {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [events, setEvents] = useState<StoreEvent[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);

  const load = async () => {
    if (!adminToken) return;
    const res = await fetch(apiUrl('/api/admin/events'), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) setEvents((await res.json()).events || []);
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editing.id ? `/api/admin/events/${editing.id}` : '/api/admin/events';
    const method = editing.id ? 'PUT' : 'POST';
    const res = await fetch(apiUrl(url), {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(editing),
    });
    if (res.ok) {
      showToast('Event saved.', 'success');
      setEditing(null);
      load();
      refreshStorefront();
    } else {
      const d = await res.json();
      showToast(d.error || 'Failed to save event', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(apiUrl(`/api/admin/events/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    showToast('Event deleted.', 'info');
    load();
    refreshStorefront();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Events & Showcases</h1>
          <p className="text-xs text-neutral-500">
            Manage fashion showcases, pop-ups, and collection launches.
          </p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: null,
                title: '',
                description: '',
                event_date: '',
                location: '',
                cover_image: '',
                registration_url: '',
                is_published: true,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Add Event</span>
          </button>
        )}
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-black/8 p-6 space-y-4 max-w-xl"
        >
          <input
            type="text"
            required
            placeholder="Event Title"
            value={editing.title}
            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <input
            type="text"
            required
            placeholder="Date & Time (e.g. June 14, 2026 · 2:00 PM EST)"
            value={editing.event_date}
            onChange={(e) => setEditing({ ...editing, event_date: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <input
            type="text"
            placeholder="Location (e.g. Toronto, ON)"
            value={editing.location}
            onChange={(e) => setEditing({ ...editing, location: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">Event Cover Image</label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4145A] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'Uploading...' : 'Upload Event Cover'}</span>
                <input
                  type="file"
                  accept="image/*,.heic,.heif,.avif,.svg,.bmp,.ico,.tiff,.tif,.jfif"
                  disabled={uploadingCover}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || !adminToken) return;
                    setUploadingCover(true);
                    try {
                      const asset = await uploadAdminImage(file, adminToken, {
                        folder: 'events',
                        altText: editing.title || 'CBJ Event Cover',
                      });
                      setEditing((prev: any) => (prev ? { ...prev, cover_image: asset.url } : prev));
                      showToast('Event cover image uploaded.', 'success');
                    } catch (err: any) {
                      showToast(err?.message || 'Upload failed', 'error');
                    } finally {
                      setUploadingCover(false);
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <div className="flex items-center gap-3">
              {editing.cover_image && (
                <SafeImage
                  src={editing.cover_image}
                  alt="Event cover preview"
                  className="w-12 h-12 rounded-lg object-cover border border-black/10 shrink-0"
                />
              )}
              <input
                type="text"
                placeholder="Cover Image URL"
                value={editing.cover_image}
                onChange={(e) => setEditing({ ...editing, cover_image: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
              />
            </div>
          </div>
          <input
            type="url"
            placeholder="Registration / Info Link (https://...)"
            value={editing.registration_url}
            onChange={(e) => setEditing({ ...editing, registration_url: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <textarea
            rows={3}
            placeholder="Description"
            value={editing.description}
            onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={editing.is_published}
              onChange={(e) => setEditing({ ...editing, is_published: e.target.checked })}
            />
            Published
          </label>
          <div className="flex gap-2">
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold">
              Save Event
            </button>
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border text-xs">
              Cancel
            </button>
          </div>
        </form>
      ) : events.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/8 p-10 text-center text-sm text-neutral-500">
          No events created yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.map((ev) => (
            <div key={ev.id} className="bg-white rounded-xl border border-black/8 p-5 space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-xs font-semibold text-[#D4145A]">{ev.event_date}</div>
                  <h3 className="font-bold text-base">{ev.title}</h3>
                </div>
                <span className="text-xs">{ev.is_published ? 'Published' : 'Draft'}</span>
              </div>
              <p className="text-xs text-neutral-600">{ev.description}</p>
              <div className="flex gap-3 pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => setEditing(ev)}
                  className="text-[#D4145A] font-semibold"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(ev.id)}
                  className="text-red-600 font-semibold"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface ContactInquiry {
  id: string;
  reference_code: string;
  full_name: string;
  email: string;
  phone: string;
  subject: string;
  order_reference: string;
  message: string;
  status: 'new' | 'in_progress' | 'resolved';
  admin_notes: string;
  created_at: string;
}

export function AdminInquiriesModule() {
  const { adminToken, showToast } = useStore();
  const [messages, setMessages] = useState<ContactInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/admin/contact-messages'), {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        const rows: ContactInquiry[] = data.messages || [];
        setMessages(rows);
        const initialNotes: Record<string, string> = {};
        for (const m of rows) {
          initialNotes[m.id] = m.admin_notes || '';
        }
        setNotesDraft(initialNotes);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const updateInquiry = async (id: string, status: ContactInquiry['status']) => {
    const res = await fetch(apiUrl(`/api/admin/contact-messages/${id}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status,
        admin_notes: notesDraft[id] ?? '',
      }),
    });
    if (res.ok) {
      showToast(`Inquiry marked ${status.replace('_', ' ')}.`, 'success');
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      showToast(data.error || 'Failed to update inquiry', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#111111]">Customer Inquiries</h1>
        <p className="text-xs text-neutral-500">
          Messages submitted via the storefront Contact Us page.
        </p>
      </div>

      {loading ? (
        <div className="text-sm text-neutral-500">Loading inquiries...</div>
      ) : messages.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/8 p-10 text-center text-sm text-neutral-500">
          No customer inquiries received yet.
        </div>
      ) : (
        <div className="space-y-4">
          {messages.map((m) => (
            <div key={m.id} className="bg-white rounded-2xl border border-black/8 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-black/6 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#D4145A]">{m.reference_code}</span>
                    <span className="text-neutral-400">·</span>
                    <span className="font-semibold text-[#111111]">{m.subject}</span>
                    {m.order_reference && (
                      <>
                        <span className="text-neutral-400">·</span>
                        <span className="font-mono text-neutral-600">
                          Order {m.order_reference}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-sm font-bold text-[#111111] mt-1">
                    {m.full_name}{' '}
                    <span className="font-normal text-xs text-neutral-500">
                      ({m.email}
                      {m.phone ? ` · ${m.phone}` : ''})
                    </span>
                  </div>
                </div>
                <div className="text-right text-xs">
                  <div className="font-semibold uppercase text-[#D4145A]">
                    {m.status.replace('_', ' ')}
                  </div>
                  <div className="text-neutral-400">
                    {new Date(m.created_at).toLocaleString()}
                  </div>
                </div>
              </div>

              <p className="text-sm text-neutral-700 whitespace-pre-line">{m.message}</p>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={notesDraft[m.id] ?? ''}
                  onChange={(e) =>
                    setNotesDraft((prev) => ({ ...prev, [m.id]: e.target.value }))
                  }
                  placeholder="Internal staff note..."
                  className="flex-1 px-3 py-2 rounded-lg border border-black/15 text-xs"
                />
                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => updateInquiry(m.id, 'in_progress')}
                    className="px-3 py-2 rounded-lg border border-black/15 font-semibold hover:border-[#D4145A]"
                  >
                    In Progress
                  </button>
                  <button
                    type="button"
                    onClick={() => updateInquiry(m.id, 'resolved')}
                    className="px-3 py-2 rounded-lg bg-[#D4145A] text-white font-semibold hover:bg-[#B0104A]"
                  >
                    Mark Resolved
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
