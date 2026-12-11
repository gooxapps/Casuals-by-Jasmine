import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { dollarsToCents, formatCAD } from '../../utils/currency';
import { downloadAuthorizedPdf } from '../../utils/downloadPdf';
import { apiUrl, resolveApiMediaUrl } from '../../lib/apiBase';
import type { Product } from '../../types/store';

interface InvoiceLineItem {
  description: string;
  variant: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

interface AdminInvoice {
  id: string;
  invoice_number: string;
  reference: string;
  issued_at: string;
  due_date?: string;
  source: 'order' | 'custom';
  channel?: string;
  payment_status: string;
  order_status?: string;
  currency: string;
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  address_line?: string;
  city?: string;
  province_state?: string;
  country?: string;
  postal_code?: string;
  shipping_method_name?: string;
  notes?: string;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  items: InvoiceLineItem[];
}

export function AdminInvoicesModule() {
  const { adminToken, storefront, showToast } = useStore();
  const [invoices, setInvoices] = useState<AdminInvoice[]>([]);
  const [summary, setSummary] = useState({
    totalInvoices: 0,
    paidInvoices: 0,
    pendingInvoices: 0,
    totalPaidCents: 0,
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<AdminInvoice | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    country: 'CA',
    province_state: 'ON',
    city: '',
    address_line: '',
    postal_code: '',
    payment_status: 'Pending',
    due_date: '',
    shippingDollars: '0.00',
    taxDollars: '0.00',
    notes: 'Thank you for shopping with Casuals by Jasmine!',
    items: [
      {
        description: '',
        variant: 'M / Standard',
        quantity: 1,
        unitPriceDollars: '85.00',
      },
    ],
  });

  const loadInvoices = async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (statusFilter) params.set('status', statusFilter);
      if (sourceFilter) params.set('source', sourceFilter);
      const res = await fetch(apiUrl(`/api/admin/invoices?${params.toString()}`), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const d = await res.json();
        setInvoices(d.invoices || []);
        if (d.summary) setSummary(d.summary);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvoices();
  }, [q, statusFilter, sourceFilter, adminToken]);

  useEffect(() => {
    fetch(apiUrl('/api/admin/products'), { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.products && setProducts(d.products))
      .catch(() => {});
  }, [adminToken]);

  const handleDownloadPdf = async (inv: AdminInvoice) => {
    if (!adminToken) return;
    setDownloadingId(inv.id);
    try {
      await downloadAuthorizedPdf(
        `/api/admin/invoices/${inv.source}/${encodeURIComponent(inv.id)}/pdf`,
        `${inv.invoice_number}.pdf`,
        adminToken
      );
      showToast(`Downloaded ${inv.invoice_number}.pdf`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to download PDF', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleExportCsv = async () => {
    const res = await fetch(apiUrl('/api/admin/invoices/export/csv'), {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) {
      showToast('Failed to export CSV archive', 'error');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cbj-invoices-archive.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const formSubtotalCents = form.items.reduce(
    (sum, it) => sum + Math.max(1, Number(it.quantity || 1)) * dollarsToCents(it.unitPriceDollars),
    0
  );
  const formTotalCents =
    formSubtotalCents + dollarsToCents(form.shippingDollars) + dollarsToCents(form.taxDollars);

  const handleGenerateInvoice = async (downloadNow: boolean) => {
    if (!form.customer_name.trim()) {
      showToast('Please enter a customer name.', 'error');
      return;
    }
    if (form.items.some((it) => !it.description.trim())) {
      showToast('Every line item requires an item description.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customer_name: form.customer_name.trim(),
        customer_email: form.customer_email.trim(),
        customer_phone: form.customer_phone.trim(),
        country: form.country,
        province_state: form.province_state.trim(),
        city: form.city.trim(),
        address_line: form.address_line.trim(),
        postal_code: form.postal_code.trim(),
        payment_status: form.payment_status,
        due_date: form.due_date,
        shipping_cents: dollarsToCents(form.shippingDollars),
        tax_cents: dollarsToCents(form.taxDollars),
        notes: form.notes.trim(),
        items: form.items.map((it) => ({
          description: it.description.trim(),
          variant: it.variant.trim() || 'Standard',
          quantity: Math.max(1, Number(it.quantity || 1)),
          unit_price_cents: dollarsToCents(it.unitPriceDollars),
        })),
      };

      const res = await fetch(apiUrl('/api/admin/invoices'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not generate invoice', 'error');
        return;
      }

      showToast(`Invoice ${data.invoice.invoice_number} created.`, 'success');
      setShowGenerator(false);
      await loadInvoices();

      if (downloadNow && data.invoice) {
        await handleDownloadPdf(data.invoice);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateCustomStatus = async (id: string, payment_status: string) => {
    const res = await fetch(apiUrl(`/api/admin/invoices/custom/${id}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ payment_status }),
    });
    if (res.ok) {
      showToast(`Invoice marked ${payment_status}.`, 'success');
      loadInvoices();
    }
  };

  const handleDeleteCustom = async (id: string) => {
    const res = await fetch(apiUrl(`/api/admin/invoices/custom/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      showToast('Custom invoice deleted.', 'info');
      loadInvoices();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111111]">PDF Invoice Generator & Archive</h1>
          <p className="text-xs text-neutral-500">
            Free open-access CBJ PDF invoice generator, order tax invoices, and downloadable archive.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-black/15 hover:border-[#D4145A] text-xs font-semibold bg-white"
          >
            <Download className="w-4 h-4" />
            <span>Export Archive CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGenerator((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{showGenerator ? 'Close Generator' : 'New PDF Invoice'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Invoices', value: String(summary.totalInvoices) },
          { label: 'Paid Invoices', value: String(summary.paidInvoices) },
          { label: 'Pending Payment', value: String(summary.pendingInvoices) },
          { label: 'Paid Invoice Revenue', value: formatCAD(summary.totalPaidCents) },
        ].map((k) => (
          <div key={k.label} className="bg-white rounded-xl border border-black/8 p-4">
            <div className="text-xs text-neutral-500">{k.label}</div>
            <div className="text-lg font-bold text-[#111111] mt-1 tabular-nums">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Free PDF Invoice Generator Form */}
      {showGenerator && (
        <div className="bg-white rounded-2xl border border-[#D4145A]/25 p-6 space-y-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-black/8 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#111111]">Create Branded CBJ PDF Invoice</h2>
              <p className="text-xs text-neutral-500">
                Generate standalone CAD tax invoices for studio fittings, pop-ups, or custom client orders.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowGenerator(false)}
              className="text-neutral-400 hover:text-[#111111]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Customer Full Name *"
              value={form.customer_name}
              onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="email"
              placeholder="Customer Email"
              value={form.customer_email}
              onChange={(e) => setForm({ ...form, customer_email: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="tel"
              placeholder="Customer Phone"
              value={form.customer_phone}
              onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="text"
              placeholder="Street Address"
              value={form.address_line}
              onChange={(e) => setForm({ ...form, address_line: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs sm:col-span-2"
            />
            <input
              type="text"
              placeholder="City"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="text"
              placeholder="Province / State"
              value={form.province_state}
              onChange={(e) => setForm({ ...form, province_state: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <select
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs bg-white"
            >
              <option value="CA">Canada</option>
              <option value="US">United States</option>
            </select>
            <input
              type="text"
              placeholder="Postal / ZIP"
              value={form.postal_code}
              onChange={(e) => setForm({ ...form, postal_code: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
          </div>

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#111111]">Invoice Line Items</label>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    items: [
                      ...form.items,
                      { description: '', variant: 'M / Standard', quantity: 1, unitPriceDollars: '85.00' },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4145A] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            {form.items.map((item, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#F8F8F8] p-2.5 rounded-xl"
              >
                <div className="sm:col-span-5 space-y-1">
                  <input
                    type="text"
                    placeholder="Item Name / Garment Description *"
                    value={item.description}
                    onChange={(e) => {
                      const next = [...form.items];
                      next[idx] = { ...item, description: e.target.value };
                      setForm({ ...form, items: next });
                    }}
                    className="w-full px-2.5 py-1.5 rounded border border-black/15 bg-white text-xs"
                  />
                  {products.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        const p = products.find((prod) => prod.id === e.target.value);
                        if (!p) return;
                        const next = [...form.items];
                        next[idx] = {
                          ...item,
                          description: p.name,
                          unitPriceDollars: (p.price_cents / 100).toFixed(2),
                        };
                        setForm({ ...form, items: next });
                      }}
                      className="w-full px-2 py-1 rounded border border-black/10 bg-white text-[11px] text-neutral-600"
                    >
                      <option value="">Quick-fill from CBJ Catalog...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCAD(p.price_cents)})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Size / Colour"
                  value={item.variant}
                  onChange={(e) => {
                    const next = [...form.items];
                    next[idx] = { ...item, variant: e.target.value };
                    setForm({ ...form, items: next });
                  }}
                  className="sm:col-span-3 px-2.5 py-1.5 rounded border border-black/15 bg-white text-xs"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Qty"
                  value={item.quantity}
                  onChange={(e) => {
                    const next = [...form.items];
                    next[idx] = { ...item, quantity: Math.max(1, Number(e.target.value) || 1) };
                    setForm({ ...form, items: next });
                  }}
                  className="sm:col-span-1 px-2 py-1.5 rounded border border-black/15 bg-white text-xs tabular-nums"
                />
                <input
                  type="text"
                  placeholder="Price CAD"
                  value={item.unitPriceDollars}
                  onChange={(e) => {
                    const next = [...form.items];
                    next[idx] = { ...item, unitPriceDollars: e.target.value };
                    setForm({ ...form, items: next });
                  }}
                  className="sm:col-span-2 px-2.5 py-1.5 rounded border border-black/15 bg-white text-xs tabular-nums"
                />
                <button
                  type="button"
                  disabled={form.items.length === 1}
                  onClick={() =>
                    setForm({
                      ...form,
                      items: form.items.filter((_, i) => i !== idx),
                    })
                  }
                  className="sm:col-span-1 text-neutral-400 hover:text-red-600 disabled:opacity-30 flex justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-black/8">
            <div>
              <label className="block text-[11px] font-semibold mb-1">Shipping (CAD $)</label>
              <input
                type="text"
                value={form.shippingDollars}
                onChange={(e) => setForm({ ...form, shippingDollars: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-black/15 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Tax (CAD $)</label>
              <input
                type="text"
                value={form.taxDollars}
                onChange={(e) => setForm({ ...form, taxDollars: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-black/15 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Payment Status</label>
              <select
                value={form.payment_status}
                onChange={(e) => setForm({ ...form, payment_status: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-black/15 text-xs bg-white"
              >
                <option value="Pending">Pending</option>
                <option value="Successful">Successful (Paid)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Due Date (optional)</label>
              <input
                type="date"
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-black/15 text-xs"
              />
            </div>
          </div>

          <input
            type="text"
            placeholder="Invoice Notes / Thank you message"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
          />

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-black/8">
            <div className="text-sm font-bold tabular-nums">
              Invoice Total: <span className="text-[#D4145A]">{formatCAD(formTotalCents)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleGenerateInvoice(false)}
                className="px-4 py-2 rounded-lg border border-black/15 text-xs font-semibold"
              >
                Save to Archive
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleGenerateInvoice(true)}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                <span>{submitting ? 'Generating...' : 'Generate & Download PDF'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search invoice #, ref, customer..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
          />
        </div>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
        >
          <option value="">All Sources</option>
          <option value="order">Storefront & WhatsApp Orders</option>
          <option value="custom">Custom Generated Invoices</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-black/15 bg-white text-xs"
        >
          <option value="">All Payment Statuses</option>
          <option value="Successful">Paid (Successful)</option>
          <option value="Pending">Pending</option>
          <option value="Refunded">Refunded</option>
        </select>
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-2xl border border-black/8 overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="bg-[#F8F8F8] border-b border-black/8 text-neutral-600">
            <tr>
              <th className="py-3 px-4">Invoice No</th>
              <th className="py-3 px-4">Source</th>
              <th className="py-3 px-4">Customer</th>
              <th className="py-3 px-4">Issued Date</th>
              <th className="py-3 px-4">Payment</th>
              <th className="py-3 px-4 text-right">Total</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/6">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-neutral-500">
                  Loading invoices...
                </td>
              </tr>
            ) : invoices.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-neutral-500">
                  No invoices yet. Customer checkout orders and custom invoices created via &ldquo;New PDF
                  Invoice&rdquo; appear here automatically.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={`${inv.source}_${inv.id}`} className="hover:bg-[#FFF1F6]/30">
                  <td className="py-3 px-4 font-mono font-bold text-[#111111]">
                    {inv.invoice_number}
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-medium capitalize">
                      {inv.source === 'order' ? `Order (${inv.channel || 'online'})` : 'Custom PDF'}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold">{inv.customer_name}</div>
                    {inv.customer_email && (
                      <div className="text-[11px] text-neutral-500">{inv.customer_email}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-neutral-600">
                    {new Date(inv.issued_at).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        inv.payment_status === 'Successful'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-[#FFF1F6] text-[#D4145A]'
                      }`}
                    >
                      {inv.payment_status === 'Successful' ? 'Paid' : inv.payment_status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-bold">{formatCAD(inv.total_cents)}</td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(inv)}
                        className="inline-flex items-center gap-1 text-neutral-700 hover:text-[#111111] font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === inv.id}
                        onClick={() => handleDownloadPdf(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D4145A] hover:bg-[#B0104A] text-white font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{downloadingId === inv.id ? '...' : 'PDF'}</span>
                      </button>
                      {inv.source === 'custom' && inv.payment_status !== 'Successful' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateCustomStatus(inv.id, 'Successful')}
                          title="Mark Invoice Paid"
                          className="text-emerald-700 hover:underline font-semibold"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      {inv.source === 'custom' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustom(inv.id)}
                          title="Delete Custom Invoice"
                          className="text-neutral-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Invoice Visual Preview Modal */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setPreviewInvoice(null)} />
          <div className="relative bg-white rounded-2xl max-w-lg w-full p-6 z-10 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-black/8 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src={resolveApiMediaUrl(storefront.settings?.logo_url) || '/assets/aistudio/image_55b8d6d3.png'}
                  alt="CBJ Crest"
                  className="w-12 h-12 rounded-full object-contain border border-black/10"
                />
                <div>
                  <div className="text-xs font-bold text-[#D4145A]">INVOICE</div>
                  <div className="font-mono text-sm font-bold">{previewInvoice.invoice_number}</div>
                  <div className="text-[11px] text-neutral-500">
                    Issued: {new Date(previewInvoice.issued_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="text-neutral-400 hover:text-[#111111]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs bg-[#FAFAFA] rounded-xl p-3.5 space-y-1">
              <div className="font-bold text-[#111111]">{previewInvoice.customer_name}</div>
              {previewInvoice.customer_email && <div>{previewInvoice.customer_email}</div>}
              <div className="text-neutral-600">
                {[
                  previewInvoice.address_line,
                  previewInvoice.city,
                  previewInvoice.province_state,
                  previewInvoice.country,
                  previewInvoice.postal_code,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </div>
            </div>

            <div className="space-y-2 text-xs tabular-nums">
              {previewInvoice.items.map((it, idx) => (
                <div key={idx} className="flex justify-between py-1.5 border-b border-black/6">
                  <div>
                    <div className="font-semibold">{it.description}</div>
                    <div className="text-[11px] text-neutral-500">
                      {it.variant} × {it.quantity}
                    </div>
                  </div>
                  <div className="font-bold">{formatCAD(it.line_total_cents)}</div>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs tabular-nums pt-2">
              <div className="flex justify-between text-neutral-600">
                <span>Subtotal</span>
                <span>{formatCAD(previewInvoice.subtotal_cents)}</span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>Shipping</span>
                <span>{formatCAD(previewInvoice.shipping_cents)}</span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>Tax</span>
                <span>{formatCAD(previewInvoice.tax_cents)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold pt-2 border-t border-black/8">
                <span>Total ({previewInvoice.currency})</span>
                <span className="text-[#D4145A]">{formatCAD(previewInvoice.total_cents)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf(previewInvoice)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
