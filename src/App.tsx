import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { StoreProvider } from './context/StoreContext';
import { StoreHeader } from './components/StoreHeader';
import { StoreFooter } from './components/StoreFooter';
import { CartDrawer } from './components/CartDrawer';
import { QuickViewModal } from './components/QuickViewModal';
import { WhatsAppFloat } from './components/WhatsAppFloat';
import { MobileBottomNav } from './components/MobileBottomNav';
import { HomePage } from './pages/HomePage';
import { ShopPage } from './pages/ShopPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage';
import { AccountPage } from './pages/AccountPage';
import { CmsContentPage, EventsPage, ReviewsPage } from './pages/ContentPages';
import { ContactPage } from './pages/ContactPage';
import { AdminDashboard } from './pages/admin/AdminDashboard';

function StorefrontLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#111111]">
      <StoreHeader />
      <main className="flex-1">{children}</main>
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
        <Routes>
          {/* Protected Admin Dashboard Routes */}
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/:section" element={<AdminDashboard />} />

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
      </StoreProvider>
    </BrowserRouter>
  );
}
