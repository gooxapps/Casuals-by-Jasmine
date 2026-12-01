import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  ADMIN_LAST_SECTION_KEY,
  ADMIN_PREVIEW_SESSION_KEY,
  ADMIN_WORKSPACE_KEY,
  StoreProvider,
  getSavedAdminPath,
  useStore,
} from './context/StoreContext';
import { StoreHeader } from './components/StoreHeader';
import { StoreFooter } from './components/StoreFooter';
import { CartDrawer } from './components/CartDrawer';
import { QuickViewModal } from './components/QuickViewModal';
import { WhatsAppFloat } from './components/WhatsAppFloat';
import { MobileBottomNav } from './components/MobileBottomNav';
import { HomePage } from './pages/HomePage';

const ShopPage = lazy(() => import('./pages/ShopPage').then((m) => ({ default: m.ShopPage })));
const ProductDetailPage = lazy(() =>
  import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }))
);
const CartPage = lazy(() => import('./pages/CartPage').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() =>
  import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
);
const OrderConfirmationPage = lazy(() =>
  import('./pages/OrderConfirmationPage').then((m) => ({ default: m.OrderConfirmationPage }))
);
const AccountPage = lazy(() =>
  import('./pages/AccountPage').then((m) => ({ default: m.AccountPage }))
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const CmsContentPage = lazy(() =>
  import('./pages/ContentPages').then((m) => ({ default: m.CmsContentPage }))
);
const EventsPage = lazy(() =>
  import('./pages/ContentPages').then((m) => ({ default: m.EventsPage }))
);
const ReviewsPage = lazy(() =>
  import('./pages/ContentPages').then((m) => ({ default: m.ReviewsPage }))
);
const AdminDashboard = lazy(() =>
  import('./pages/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

function RouteFallback() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6 animate-pulse">
      <div className="h-8 w-56 bg-[#FFF1F6] rounded-lg" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="aspect-[3/4] bg-neutral-100 rounded-xl" />
        <div className="aspect-[3/4] bg-neutral-100 rounded-xl" />
        <div className="aspect-[3/4] bg-neutral-100 rounded-xl hidden lg:block" />
        <div className="aspect-[3/4] bg-neutral-100 rounded-xl hidden lg:block" />
      </div>
    </div>
  );
}

function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const { admin, adminToken, checkingAdminSession } = useStore();
  const location = useLocation();
  const navigate = useNavigate();

  const savedAdminPath = getSavedAdminPath();
  let savedLabel = 'Dashboard';
  try {
    const raw = localStorage.getItem(ADMIN_LAST_SECTION_KEY);
    if (raw && raw !== 'overview') {
      savedLabel = raw.replace('premium-', '').replace(/_/g, ' ');
    }
  } catch {
    // ignore
  }

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('preview') === '1') {
      try {
        sessionStorage.setItem(ADMIN_PREVIEW_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      return;
    }

    if (checkingAdminSession || !admin || !adminToken) return;

    try {
      const inWorkspace = localStorage.getItem(ADMIN_WORKSPACE_KEY) === '1';
      const browsingStorefront = sessionStorage.getItem(ADMIN_PREVIEW_SESSION_KEY) === '1';
      if (inWorkspace && !browsingStorefront && location.pathname === '/') {
        navigate(savedAdminPath, { replace: true });
      }
    } catch {
      // ignore
    }
  }, [
    admin,
    adminToken,
    checkingAdminSession,
    location.pathname,
    location.search,
    navigate,
    savedAdminPath,
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#111111]">
      {admin && adminToken && (
        <div className="bg-[#111111] text-white text-xs px-4 py-2 flex items-center justify-between gap-3 border-b border-white/10">
          <span className="truncate text-neutral-300">
            Signed in as <strong className="text-white">{admin.name}</strong> ({admin.role})
          </span>
          <Link
            to={savedAdminPath}
            className="px-3 py-1 rounded bg-[#D4145A] hover:bg-[#B0104A] text-white font-semibold whitespace-nowrap capitalize"
          >
            Return to Admin ({savedLabel})
          </Link>
        </div>
      )}
      <StoreHeader />
      <main className="flex-1">
        <Suspense fallback={<RouteFallback />}>{children}</Suspense>
      </main>
      <StoreFooter />
      <CartDrawer />
      <QuickViewModal />
      <WhatsAppFloat />
      <MobileBottomNav />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <StoreProvider>
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-white text-sm text-neutral-500">
              Loading Casuals by Jasmine...
            </div>
          }
        >
          <Routes>
            {/* Protected Admin Dashboard Routes */}
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/:section" element={<AdminDashboard />} />
            <Route path="/admin/*" element={<AdminDashboard />} />

            {/* Public Storefront Routes */}
            <Route
              path="/"
              element={
                <StorefrontLayout>
                  <HomePage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/shop"
              element={
                <StorefrontLayout>
                  <ShopPage mode="shop" />
                </StorefrontLayout>
              }
            />
            <Route
              path="/collections"
              element={
                <StorefrontLayout>
                  <ShopPage mode="collections" />
                </StorefrontLayout>
              }
            />
            <Route
              path="/collections/:slug"
              element={
                <StorefrontLayout>
                  <ShopPage mode="collections" />
                </StorefrontLayout>
              }
            />
            <Route
              path="/products/:slug"
              element={
                <StorefrontLayout>
                  <ProductDetailPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/cart"
              element={
                <StorefrontLayout>
                  <CartPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/checkout"
              element={
                <StorefrontLayout>
                  <CheckoutPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/order-confirmation/:reference"
              element={
                <StorefrontLayout>
                  <OrderConfirmationPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/account"
              element={
                <StorefrontLayout>
                  <AccountPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/events"
              element={
                <StorefrontLayout>
                  <EventsPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/reviews"
              element={
                <StorefrontLayout>
                  <ReviewsPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/about"
              element={
                <StorefrontLayout>
                  <CmsContentPage forcedSlug="about" />
                </StorefrontLayout>
              }
            />
            <Route
              path="/contact"
              element={
                <StorefrontLayout>
                  <ContactPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/pages/contact"
              element={
                <StorefrontLayout>
                  <ContactPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="/faq"
              element={
                <StorefrontLayout>
                  <CmsContentPage forcedSlug="faq" />
                </StorefrontLayout>
              }
            />
            <Route
              path="/pages/:slug"
              element={
                <StorefrontLayout>
                  <CmsContentPage />
                </StorefrontLayout>
              }
            />
            <Route
              path="*"
              element={
                <StorefrontLayout>
                  <HomePage />
                </StorefrontLayout>
              }
            />
          </Routes>
        </Suspense>
      </StoreProvider>
    </BrowserRouter>
  );
}
