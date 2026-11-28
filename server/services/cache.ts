interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

let storefrontCache: CacheEntry<any> | null = null;

export function getCachedStorefront(): any | null {
  if (!storefrontCache) return null;
  if (Date.now() > storefrontCache.expiresAt) {
    storefrontCache = null;
    return null;
  }
  return storefrontCache.value;
}

export function setCachedStorefront(value: any, ttlMs = 30_000): void {
  storefrontCache = {
    value,
    expiresAt: Date.now() + ttlMs,
  };
}

export function invalidateStorefrontCache(): void {
  storefrontCache = null;
}
