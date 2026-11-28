import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AdminUser,
  CartItem,
  Collection,
  CustomerUser,
  HomepageSection,
  NavigationItem,
  Product,
  Review,
  StoreEvent,
  WebsiteSettings,
} from '../types/store';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface StorefrontState {
  settings: WebsiteSettings | null;
  sections: HomepageSection[];
  collections: Collection[];
  navigation: NavigationItem[];
  newArrivals: Product[];
  bestSellers: Product[];
  reviews: Review[];
  events: StoreEvent[];
}

interface StoreContextValue {
  storefront: StorefrontState;
  loadingStorefront: boolean;
  refreshStorefront: () => Promise<void>;

  cart: CartItem[];
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  addToCart: (item: CartItem) => void;
  updateCartQty: (variantId: string, quantity: number) => void;
  removeFromCart: (variantId: string) => void;
  clearCart: () => void;
  cartCount: number;
  cartSubtotalCents: number;

  wishlistIds: string[];
  toggleWishlist: (productId: string) => Promise<void>;

  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;

  customer: CustomerUser | null;
  customerToken: string | null;
  setCustomerSession: (token: string | null, user: CustomerUser | null) => void;

  admin: AdminUser | null;
  adminToken: string | null;
  setAdminSession: (token: string | null, user: AdminUser | null) => void;

  toast: ToastState | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const CART_STORAGE_KEY = 'cbj_cart_v1';
const GUEST_WISHLIST_KEY = 'cbj_wishlist_v1';
const STOREFRONT_CACHE_KEY = 'cbj_storefront_v1';

const EMPTY_STOREFRONT: StorefrontState = {
  settings: null,
  sections: [],
  collections: [],
  navigation: [],
  newArrivals: [],
  bestSellers: [],
  reviews: [],
  events: [],
};

function readCachedStorefront(): StorefrontState | null {
  try {
    const raw = sessionStorage.getItem(STOREFRONT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.sections)) {
      return { ...EMPTY_STOREFRONT, ...parsed };
    }
  } catch {
    // ignore cache read errors
  }
  return null;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [initialCache] = useState<StorefrontState | null>(() => readCachedStorefront());
  const [storefront, setStorefront] = useState<StorefrontState>(() => initialCache || EMPTY_STOREFRONT);
  const [loadingStorefront, setLoadingStorefront] = useState(() => !initialCache);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [isCartOpen, setIsCartOpen] = useState(false);

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(GUEST_WISHLIST_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  // Auth tokens live strictly in React memory (never persisted in localStorage)
  const [customer, setCustomer] = useState<CustomerUser | null>(null);
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3600);
  }, []);

  const refreshStorefront = useCallback(async () => {
    try {
      const res = await fetch('/api/storefront');
      if (!res.ok) return;
      const data = await res.json();
      const nextState: StorefrontState = {
        settings: data.settings || null,
        sections: data.sections || [],
        collections: data.collections || [],
        navigation: data.navigation || [],
        newArrivals: data.newArrivals || [],
        bestSellers: data.bestSellers || [],
        reviews: data.reviews || [],
        events: data.events || [],
      };
      setStorefront(nextState);
      try {
        sessionStorage.setItem(STOREFRONT_CACHE_KEY, JSON.stringify(nextState));
      } catch {
        // ignore storage quota
      }
    } catch {
      // Handled gracefully
    } finally {
      setLoadingStorefront(false);
    }
  }, []);

  useEffect(() => {
    refreshStorefront();
  }, [refreshStorefront]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota
    }
  }, [cart]);

  useEffect(() => {
    if (!customerToken) {
      try {
        localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(wishlistIds));
      } catch {
        // ignore
      }
    }
  }, [wishlistIds, customerToken]);

  const setCustomerSession = useCallback(
    async (token: string | null, user: CustomerUser | null) => {
      setCustomerToken(token);
      setCustomer(user);
      if (token) {
        try {
          const res = await fetch('/api/customer/wishlist', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.productIds)) {
              setWishlistIds(data.productIds);
            }
          }
        } catch {
          // ignore
        }
      }
    },
    []
  );

  const setAdminSession = useCallback((token: string | null, user: AdminUser | null) => {
    setAdminToken(token);
    setAdmin(user);
  }, []);

  const addToCart = useCallback(
    (item: CartItem) => {
      if (item.maxStock <= 0) {
        showToast('This variant is currently out of stock.', 'error');
        return;
      }
      setCart((prev) => {
        const existing = prev.find((c) => c.variantId === item.variantId);
        if (existing) {
          const nextQty = Math.min(item.maxStock, existing.quantity + item.quantity);
          return prev.map((c) =>
            c.variantId === item.variantId ? { ...c, quantity: nextQty } : c
          );
        }
        return [...prev, { ...item, quantity: Math.min(item.maxStock, item.quantity) }];
      });
      setIsCartOpen(true);
      showToast(`Added ${item.name} to your bag.`, 'success');
    },
    [showToast]
  );

  const updateCartQty = useCallback((variantId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((c) => c.variantId !== variantId));
      return;
    }
    setCart((prev) =>
      prev.map((c) =>
        c.variantId === variantId
          ? { ...c, quantity: Math.min(c.maxStock || 99, quantity) }
          : c
      )
    );
  }, []);

  const removeFromCart = useCallback((variantId: string) => {
    setCart((prev) => prev.filter((c) => c.variantId !== variantId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      const exists = wishlistIds.includes(productId);
      setWishlistIds((prev) =>
        exists ? prev.filter((id) => id !== productId) : [...prev, productId]
      );
      showToast(exists ? 'Removed from wishlist.' : 'Saved to wishlist.', 'info');

      if (customerToken) {
        try {
          if (exists) {
            await fetch(`/api/customer/wishlist/${encodeURIComponent(productId)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${customerToken}` },
            });
          } else {
            await fetch('/api/customer/wishlist', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${customerToken}`,
              },
              body: JSON.stringify({ productId }),
            });
          }
        } catch {
          // ignore
        }
      }
    },
    [wishlistIds, customerToken, showToast]
  );

  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const cartSubtotalCents = cart.reduce(
    (acc, item) => acc + item.unitPriceCents * item.quantity,
    0
  );

  return (
    <StoreContext.Provider
      value={{
        storefront,
        loadingStorefront,
        refreshStorefront,
        cart,
        isCartOpen,
        setIsCartOpen,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        cartCount,
        cartSubtotalCents,
        wishlistIds,
        toggleWishlist,
        quickViewProduct,
        setQuickViewProduct,
        customer,
        customerToken,
        setCustomerSession,
        admin,
        adminToken,
        setAdminSession,
        toast,
        showToast,
      }}
    >
      {children}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] px-5 py-3 rounded-lg shadow-lg border text-sm font-medium animate-cbj-fade flex items-center gap-2 bg-[#111111] text-white border-white/10"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              toast.type === 'error'
                ? 'bg-red-400'
                : toast.type === 'info'
                ? 'bg-pink-300'
                : 'bg-[#D4145A]'
            }`}
          />
          <span>{toast.message}</span>
        </div>
      )}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
