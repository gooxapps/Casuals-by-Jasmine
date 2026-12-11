import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Download,
  Heart,
  LogOut,
  MapPin,
  Package,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCAD } from '../utils/currency';
import { downloadAuthorizedPdf } from '../utils/downloadPdf';
import type { OrderRecord, Product } from '../types/store';
import { ProductCard } from '../components/ProductCard';
import { apiUrl } from '../lib/apiBase';

export function AccountPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    customer,
    customerToken,
    setCustomerSession,
    wishlistIds,
    showToast,
  } = useStore();

  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeTab = searchParams.get('tab') || 'orders';
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);

  const [profileName, setProfileName] = useState(customer?.full_name || '');
  const [profilePhone, setProfilePhone] = useState(customer?.phone || '');

  const [newAddr, setNewAddr] = useState({
    label: 'Home',
    fullName: '',
    phone: '',
    country: 'CA',
    provinceState: '',
    city: '',
    addressLine: '',
    postalCode: '',
    isDefault: true,
  });

  useEffect(() => {
    if (customer) {
      setProfileName(customer.full_name);
      setProfilePhone(customer.phone);
    }
  }, [customer]);

  useEffect(() => {
    if (!customerToken) return;
    fetch(apiUrl('/api/customer/orders'), {
      headers: { Authorization: `Bearer ${customerToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setOrders(d.orders || []))
      .catch(() => {});

    fetch(apiUrl('/api/customer/addresses'), {
      headers: { Authorization: `Bearer ${customerToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setAddresses(d.addresses || []))
      .catch(() => {});
  }, [customerToken]);

  useEffect(() => {
    if (wishlistIds.length === 0) {
      setWishlistProducts([]);
      return;
    }
    fetch(apiUrl('/api/products?limit=48'))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.items) {
          setWishlistProducts(d.items.filter((p: Product) => wishlistIds.includes(p.id)));
        }
      })
      .catch(() => {});
  }, [wishlistIds]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (authMode === 'login') {
        const res = await fetch(apiUrl('/api/customer/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) return showToast(data.error || 'Login failed', 'error');
        setCustomerSession(data.token, data.customer);
        showToast(`Welcome back, ${data.customer.full_name}!`, 'success');
      } else if (authMode === 'register') {
        const res = await fetch(apiUrl('/api/customer/register'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, fullName, phone, password }),
        });
        const data = await res.json();
        if (!res.ok) return showToast(data.error || 'Registration failed', 'error');
        setCustomerSession(data.token, data.customer);
        showToast('Account created successfully!', 'success');
      } else {
        const res = await fetch(apiUrl('/api/customer/reset-password'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, currentPassword: password, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) return showToast(data.error || 'Reset failed', 'error');
        showToast(data.message, 'success');
        setAuthMode('login');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    const res = await fetch(apiUrl('/api/customer/me'), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({ fullName: profileName, phone: profilePhone }),
    });
    const data = await res.json();
    if (res.ok) {
      setCustomerSession(customerToken, data.customer);
      showToast('Profile updated.', 'success');
    } else {
      showToast(data.error || 'Update failed', 'error');
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    const res = await fetch(apiUrl('/api/customer/addresses'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify(newAddr),
    });
    const data = await res.json();
    if (res.ok) {
      setAddresses((prev) => [data.address, ...prev]);
      setNewAddr({
        label: 'Home',
        fullName: '',
        phone: '',
        country: 'CA',
        provinceState: '',
        city: '',
        addressLine: '',
        postalCode: '',
        isDefault: false,
      });
      showToast('Address saved.', 'success');
    } else {
      showToast(data.error || 'Failed to save address', 'error');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (!customerToken) return;
    await fetch(apiUrl(`/api/customer/addresses/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    setAddresses((prev) => prev.filter((a) => a.id !== id));
    showToast('Address removed.', 'info');
  };

  if (!customer) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 space-y-12">
        <div className="max-w-md mx-auto bg-white rounded-2xl border border-black/10 p-6 sm:p-8 shadow-xs">
          <div className="text-center mb-6">
            <img
              src="/assets/aistudio/image_55b8d6d3.png"
              alt="CBJ Crest"
              className="w-16 h-16 rounded-full mx-auto mb-3 border border-black/10"
            />
            <h1 className="font-editorial text-2xl font-bold">
              {authMode === 'login'
                ? 'Customer Sign In'
                : authMode === 'register'
                ? 'Create Customer Account'
                : 'Reset Password'}
            </h1>
            <p className="text-xs text-neutral-500 mt-1">
              Track orders, save delivery addresses, and manage your wishlist.
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            {authMode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone (optional)</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                {authMode === 'reset' ? 'Current Password' : 'Password'}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
              />
            </div>

            {authMode === 'reset' && (
              <div>
                <label className="block text-xs font-semibold mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold transition-colors"
            >
              {submitting
                ? 'Please wait...'
                : authMode === 'login'
                ? 'Sign In'
                : authMode === 'register'
                ? 'Create Account'
                : 'Update Password'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-black/8 flex flex-wrap justify-between gap-2 text-xs">
            {authMode !== 'register' ? (
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className="text-[#D4145A] font-semibold hover:underline"
              >
                Create an account
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className="text-[#D4145A] font-semibold hover:underline"
              >
                Already have an account? Sign in
              </button>
            )}
            <button
              type="button"
              onClick={() => setAuthMode(authMode === 'reset' ? 'login' : 'reset')}
              className="text-neutral-500 hover:text-[#111111]"
            >
              {authMode === 'reset' ? 'Back to Sign In' : 'Change / Reset Password'}
            </button>
          </div>
        </div>

        {/* Guest Wishlist Preview */}
        {wishlistProducts.length > 0 && (
          <div>
            <h2 className="font-editorial text-2xl font-bold mb-4">Your Saved Wishlist</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {wishlistProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/8 pb-6 mb-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4145A]">
            Customer Account
          </p>
          <h1 className="font-editorial text-3xl font-bold">{customer.full_name}</h1>
          <p className="text-xs text-neutral-500 mt-0.5">{customer.email}</p>
        </div>
        <button
          type="button"
          onClick={() => setCustomerSession(null, null)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-black/15 hover:border-[#111111] text-xs font-semibold self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" />
          <span>Log Out</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-8">
        {[
          { key: 'orders', label: 'Orders', icon: Package },
          { key: 'wishlist', label: `Wishlist (${wishlistIds.length})`, icon: Heart },
          { key: 'addresses', label: 'Addresses', icon: MapPin },
          { key: 'profile', label: 'Profile', icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSearchParams({ tab: tab.key })}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-[#D4145A] text-white border-[#D4145A]'
                  : 'bg-white border-black/15 text-[#111111] hover:border-[#D4145A]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-10 text-center">
              <Package className="w-8 h-8 text-[#D4145A] mx-auto mb-2" />
              <h2 className="font-editorial text-xl font-semibold">No Orders Yet</h2>
              <p className="text-sm text-neutral-600 mt-1 mb-5">
                When you place an order online or via WhatsApp while signed in, it will appear here.
              </p>
              <Link
                to="/shop"
                className="px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
              >
                Explore Outfits
              </Link>
            </div>
          ) : (
            orders.map((ord) => (
              <div
                key={ord.id}
                className="bg-white rounded-xl border border-black/8 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold">{ord.order_reference}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-[#FFF1F6] text-[#D4145A] font-semibold">
                      {ord.order_status}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-medium">
                      Payment: {ord.payment_status}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    {new Date(ord.created_at).toLocaleDateString()} · Channel:{' '}
                    {ord.order_channel.toUpperCase()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold text-sm tabular-nums">
                    {formatCAD(ord.total_cents)}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await downloadAuthorizedPdf(
                          `/api/customer/orders/${encodeURIComponent(ord.order_reference)}/invoice.pdf`,
                          `CBJ-Invoice-${ord.order_reference}.pdf`,
                          customerToken
                        );
                        showToast(`Downloaded CBJ-Invoice-${ord.order_reference}.pdf`, 'success');
                      } catch (err: any) {
                        showToast(err?.message || 'Failed to download PDF invoice', 'error');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFF1F6] border border-[#D4145A]/30 hover:border-[#D4145A] text-[#D4145A] text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF Invoice</span>
                  </button>
                  <Link
                    to={`/order-confirmation/${ord.order_reference}`}
                    className="px-3.5 py-2 rounded-lg border border-black/15 hover:border-[#D4145A] text-xs font-semibold"
                  >
                    View Receipt
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'wishlist' && (
        <div>
          {wishlistProducts.length === 0 ? (
            <div className="bg-[#F8F8F8] rounded-2xl p-10 text-center text-sm text-neutral-600">
              Your wishlist is currently empty. Tap the heart icon on any outfit to save it here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {wishlistProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'addresses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-3">
            {addresses.length === 0 ? (
              <div className="bg-[#F8F8F8] rounded-xl p-8 text-center text-sm text-neutral-600">
                No saved delivery addresses yet.
              </div>
            ) : (
              addresses.map((a) => (
                <div
                  key={a.id}
                  className="bg-white rounded-xl border border-black/8 p-5 flex items-start justify-between gap-4"
                >
                  <div>
                    <div className="text-sm font-bold">
                      {a.label} {a.is_default && '· Default'}
                    </div>
                    <p className="text-sm text-neutral-700 mt-1">
                      {a.full_name} · {a.phone}
                    </p>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {a.address_line}, {a.city}, {a.province_state}, {a.country} {a.postal_code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(a.id)}
                    className="p-2 text-neutral-400 hover:text-red-600"
                    aria-label="Delete address"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleAddAddress}
            className="lg:col-span-5 bg-white rounded-xl border border-black/8 p-6 space-y-3"
          >
            <h2 className="font-editorial text-lg font-bold flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#D4145A]" />
              <span>Add Delivery Address</span>
            </h2>
            <input
              type="text"
              required
              placeholder="Label (e.g. Home, Office)"
              value={newAddr.label}
              onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Recipient Full Name"
              value={newAddr.fullName}
              onChange={(e) => setNewAddr({ ...newAddr, fullName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-sm"
            />
            <input
              type="tel"
              placeholder="Phone"
              value={newAddr.phone}
              onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newAddr.country}
                onChange={(e) => setNewAddr({ ...newAddr, country: e.target.value })}
                className="px-3 py-2 rounded-lg border border-black/15 bg-white text-sm"
              >
                <option value="CA">Canada</option>
                <option value="US">United States</option>
              </select>
              <input
                type="text"
                required
                placeholder="Province / State"
                value={newAddr.provinceState}
                onChange={(e) => setNewAddr({ ...newAddr, provinceState: e.target.value })}
                className="px-3 py-2 rounded-lg border border-black/15 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="City"
                value={newAddr.city}
                onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                className="px-3 py-2 rounded-lg border border-black/15 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Postal / ZIP"
                value={newAddr.postalCode}
                onChange={(e) => setNewAddr({ ...newAddr, postalCode: e.target.value })}
                className="px-3 py-2 rounded-lg border border-black/15 text-sm"
              />
            </div>
            <input
              type="text"
              required
              placeholder="Street Address"
              value={newAddr.addressLine}
              onChange={(e) => setNewAddr({ ...newAddr, addressLine: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#D4145A] text-white text-sm font-semibold"
            >
              Save Address
            </button>
          </form>
        </div>
      )}

      {activeTab === 'profile' && (
        <form
          onSubmit={handleProfileUpdate}
          className="max-w-md bg-white rounded-xl border border-black/8 p-6 space-y-4"
        >
          <h2 className="font-editorial text-xl font-bold">Profile Details</h2>
          <div>
            <label className="block text-xs font-semibold mb-1">Full Name</label>
            <input
              type="text"
              required
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Phone Number</label>
            <input
              type="tel"
              value={profilePhone}
              onChange={(e) => setProfilePhone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-2.5 rounded-lg bg-[#D4145A] text-white text-sm font-semibold"
          >
            Save Profile
          </button>
        </form>
      )}
    </div>
  );
}
