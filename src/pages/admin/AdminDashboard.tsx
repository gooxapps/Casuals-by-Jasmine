import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Boxes,
  Calendar,
  ChevronRight,
  Crown,
  ExternalLink,
  FileText,
  FolderKanban,
  Gift,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Navigation,
  Palette,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Tag,
  Users,
  X,
} from 'lucide-react';
import {
  ADMIN_LAST_SECTION_KEY,
  ADMIN_PREVIEW_SESSION_KEY,
  ADMIN_WORKSPACE_KEY,
  useStore,
} from '../../context/StoreContext';
import type { PremiumEntitlement } from '../../types/store';
import { apiUrl, resolveApiMediaUrl } from '../../lib/apiBase';
import {
  EmailAutomationPreview,
  GenericLockedPremiumView,
} from './AdminPremiumViews';
import {
  AdminCollectionsModule,
  AdminInventoryModule,
  AdminMediaModule,
  AdminProductsModule,
} from './AdminCatalogModules';
import {
  AdminCustomersModule,
  AdminEventsModule,
  AdminInquiriesModule,
  AdminOrdersModule,
  AdminOverviewModule,
  AdminReviewsModule,
} from './AdminOperationsModules';
import { AdminInvoicesModule } from './AdminInvoicesModule';
import {
  AdminBrandingModule,
  AdminHomepageModule,
  AdminNavigationModule,
  AdminPagesModule,
  AdminSettingsModule,
  AdminUsersModule,
} from './AdminSiteConfigModules';

const CORE_NAV = [
  { key: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'branding', label: 'Branding & Logo', icon: Palette },
  { key: 'media', label: 'Media Library', icon: ImageIcon },
  { key: 'homepage', label: 'Homepage Editor', icon: LayoutTemplate },
  { key: 'products', label: 'Products', icon: ShoppingBag },
  { key: 'collections', label: 'Collections', icon: Layers },
  { key: 'orders', label: 'Orders', icon: ShoppingCart },
  { key: 'invoices', label: 'Invoices & PDF', icon: ReceiptText },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'inventory', label: 'Inventory', icon: Boxes },
  { key: 'reviews', label: 'Reviews', icon: Star },
  { key: 'inquiries', label: 'Inquiries', icon: MessageSquare },
  { key: 'events', label: 'Events', icon: Calendar },
  { key: 'pages', label: 'Pages & Content', icon: FileText },
  { key: 'navigation', label: 'Navigation & Footer', icon: Navigation },
  { key: 'seo', label: 'SEO Settings', icon: Search },
  { key: 'settings', label: 'Website Settings', icon: Settings },
  { key: 'users', label: 'Admin Users & Roles', icon: ShieldCheck },
];

const PREMIUM_NAV_ICONS: Record<string, any> = {
  email_automation: Mail,
  advanced_sales_analytics: BarChart3,
  customer_loyalty_programme: Award,
  gift_card_management: Gift,
  affiliate_referral_system: Users,
  advanced_discount_engine: Tag,
  advanced_payment_gateways: Globe,
  advanced_inventory: FolderKanban,
};

export function AdminDashboard() {
  const { section } = useParams();
  const navigate = useNavigate();
  const {
    admin,
    adminToken,
    checkingAdminSession,
    setAdminSession,
    logoutAdmin,
    storefront,
    showToast,
  } = useStore();

  const activeTab = section || 'overview';
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingBootstrap, setCheckingBootstrap] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [entitlements, setEntitlements] = useState<PremiumEntitlement[]>([]);

  // Login / Claim form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Returning to /admin clears storefront preview mode so reopening the app returns to admin
  useEffect(() => {
    try {
      sessionStorage.removeItem(ADMIN_PREVIEW_SESSION_KEY);
    } catch {
      // ignore
    }
  }, []);

  // Restore last active section when landing on /admin without a specific :section
  useEffect(() => {
    if (checkingAdminSession || !admin || !adminToken) return;
    if (!section) {
      try {
        const saved = localStorage.getItem(ADMIN_LAST_SECTION_KEY);
        if (saved && saved !== 'overview') {
          navigate(`/admin/${saved}`, { replace: true });
          return;
        }
      } catch {
        // ignore
      }
    }
    try {
      localStorage.setItem(ADMIN_LAST_SECTION_KEY, activeTab);
      localStorage.setItem(ADMIN_WORKSPACE_KEY, '1');
    } catch {
      // ignore
    }
  }, [section, activeTab, admin, adminToken, checkingAdminSession, navigate]);

  useEffect(() => {
    fetch(apiUrl('/api/admin/bootstrap-status'), { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => setNeedsSetup(Boolean(d.needsSetup)))
      .catch(() => {})
      .finally(() => setCheckingBootstrap(false));
  }, []);

  useEffect(() => {
    if (!adminToken) return;
    fetch(apiUrl('/api/admin/entitlements'), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setEntitlements(d.entitlements || []))
      .catch(() => {});
  }, [adminToken]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/admin/bootstrap'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Setup failed', 'error');
        return;
      }
      setNeedsSetup(false);
      setAdminSession(data.token, data.admin);
      showToast('Super Admin account created and signed in.', 'success');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/admin/login'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Sign in failed', 'error');
        return;
      }
      setAdminSession(data.token, data.admin);
      showToast(`Signed in as ${data.admin.name} (${data.admin.role}).`, 'success');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const goTab = (key: string) => {
    setMobileSidebarOpen(false);
    try {
      localStorage.setItem(ADMIN_LAST_SECTION_KEY, key);
      localStorage.setItem(ADMIN_WORKSPACE_KEY, '1');
    } catch {
      // ignore
    }
    navigate(key === 'overview' ? '/admin' : `/admin/${key}`);
  };

  if (checkingBootstrap || checkingAdminSession) {
    return (
      <div className="min-h-screen bg-[#111111] text-white flex items-center justify-center text-sm">
        Restoring CBJ Admin session...
      </div>
    );
  }

  if (!admin || !adminToken) {
    return (
      <div className="min-h-screen bg-[#FFF1F6]/50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-black/10 shadow-xl max-w-md w-full p-8 space-y-6">
          <div className="text-center">
            <img
              src="/assets/aistudio/image_55b8d6d3.png"
              alt="CBJ Crest"
              className="w-20 h-20 rounded-full mx-auto mb-3 border border-black/10"
            />
            <h1 className="font-editorial text-2xl font-bold text-[#111111]">
              {needsSetup ? 'Initial Super Admin Setup' : 'CBJ Admin Sign In'}
            </h1>
            <p className="text-xs text-neutral-600 mt-1">
              {needsSetup
                ? 'Claim your one-time Super Admin account to manage Casuals by Jasmine.'
                : 'Protected store administration portal. Role-based authorization required.'}
            </p>
          </div>

          <form
            onSubmit={needsSetup ? handleBootstrap : handleLogin}
            className="space-y-4"
          >
            {needsSetup && (
              <div>
                <label className="block text-xs font-semibold mb-1">Admin Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jasmine"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-black/15 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold transition-colors"
            >
              {authSubmitting
                ? 'Authenticating...'
                : needsSetup
                ? 'Claim Super Admin Account'
                : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          <div className="text-center pt-2 border-t border-black/8">
            <Link to="/?preview=1" className="text-xs font-semibold text-neutral-500 hover:text-[#D4145A]">
              ← Return to CBJ Storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const renderMainContent = () => {
    if (activeTab.startsWith('premium-')) {
      const modKey = activeTab.replace('premium-', '');
      const ent = entitlements.find((e) => e.module_key === modKey) || {
        module_key: modKey,
        module_name: modKey.replace(/_/g, ' '),
        description: 'Premium module locked until developer entitlement activation.',
        is_unlocked: false,
        unlocked_by: null,
        unlocked_at: null,
      };
      if (modKey === 'email_automation') {
        return <EmailAutomationPreview entitlement={ent} />;
      }
      return <GenericLockedPremiumView entitlement={ent} />;
    }

    switch (activeTab) {
      case 'branding':
        return <AdminBrandingModule />;
      case 'media':
        return <AdminMediaModule />;
      case 'homepage':
        return <AdminHomepageModule />;
      case 'products':
        return <AdminProductsModule />;
      case 'collections':
        return <AdminCollectionsModule />;
      case 'orders':
        return <AdminOrdersModule />;
      case 'invoices':
        return <AdminInvoicesModule />;
      case 'customers':
        return <AdminCustomersModule />;
      case 'inventory':
        return <AdminInventoryModule />;
      case 'reviews':
        return <AdminReviewsModule />;
      case 'inquiries':
        return <AdminInquiriesModule />;
      case 'events':
        return <AdminEventsModule />;
      case 'pages':
        return <AdminPagesModule />;
      case 'navigation':
        return <AdminNavigationModule />;
      case 'seo':
        return <AdminSettingsModule mode="seo" />;
      case 'settings':
        return <AdminSettingsModule mode="settings" />;
      case 'users':
        return <AdminUsersModule />;
      default:
        return <AdminOverviewModule onNavigate={goTab} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex">
      {/* Black Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 bg-[#111111] text-white flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src={resolveApiMediaUrl(storefront.settings?.logo_url) || '/assets/aistudio/image_55b8d6d3.png'}
              alt="CBJ Crest"
              className="w-12 h-12 rounded-full object-contain bg-white p-0.5 shrink-0"
            />
            <div>
              <div className="text-xs font-bold text-white leading-tight">
                Casuals by Jasmine
              </div>
              <div className="text-[11px] text-neutral-400">Admin Dashboard</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="lg:hidden p-1 text-neutral-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {/* Core Admin Group */}
          <div>
            <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              Core Admin
            </div>
            <div className="space-y-0.5">
              {CORE_NAV.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => goTab(item.key)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                      active
                        ? 'bg-[#D4145A] text-white font-semibold'
                        : 'text-neutral-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Premium Features Group */}
          <div>
            <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5" />
              <span>Premium Features</span>
            </div>
            <div className="space-y-0.5">
              {entitlements.map((mod) => {
                const Icon = PREMIUM_NAV_ICONS[mod.module_key] || Lock;
                const key = `premium-${mod.module_key}`;
                const active = activeTab === key;
                return (
                  <button
                    key={mod.module_key}
                    type="button"
                    onClick={() => goTab(key)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                      active
                        ? 'bg-[#D4145A] text-white font-semibold'
                        : 'text-neutral-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{mod.module_name}</span>
                    </span>
                    {!mod.is_unlocked && <Lock className="w-3 h-3 shrink-0 opacity-75" />}
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={() => void logoutAdmin()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-white/8 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-black/8 px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#111111]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:block">
              <div className="text-sm font-bold text-[#D4145A] leading-none">
                Casuals by Jasmine
              </div>
              <div className="text-[11px] italic text-neutral-500 mt-0.5">
                {storefront.settings?.tagline || 'Elegance. Confidence. Comfort.'}
              </div>
            </div>
            <div className="hidden md:flex items-center gap-1.5 text-xs text-neutral-400 pl-3">
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#111111] font-medium capitalize">
                {activeTab.replace('premium-', '').replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/?preview=1"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#D4145A]/30 text-[#D4145A] hover:bg-[#FFF1F6] text-xs font-semibold whitespace-nowrap"
            >
              <span>View Website</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <div className="flex items-center gap-2 text-xs">
              <div className="w-8 h-8 rounded-full bg-[#111111] text-white flex items-center justify-center font-bold">
                {admin.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="hidden sm:block leading-tight">
                <div className="font-semibold text-[#111111]">{admin.name}</div>
                <div className="text-[10px] text-neutral-500">{admin.role}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{renderMainContent()}</main>

        <footer className="px-6 py-3 border-t border-black/6 bg-white flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-neutral-500">
          <span>Casuals by Jasmine (CBJ) · Canada</span>
          <span>Developed by Emmanuel Kenny | StaySafelite</span>
        </footer>
      </div>
    </div>
  );
}
