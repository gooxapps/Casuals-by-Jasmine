import React, { useEffect, useState } from 'react';
import {
  Edit3,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Collection, MediaAsset, Product } from '../../types/store';
import { centsToInputDollars, dollarsToCents, formatCAD } from '../../utils/currency';
import {
  ADMIN_COLLECTION_DRAFT_KEY,
  ADMIN_PRODUCT_DRAFT_KEY,
  useStore,
} from '../../context/StoreContext';
import { SafeImage } from '../../components/SafeImage';
import { uploadAdminImage } from '../../utils/uploadMedia';
import { apiUrl } from '../../lib/apiBase';

const IMAGE_ACCEPT = 'image/*,.jpg,.jpeg,.jfif,.png,.webp,.gif,.avif,.svg,.bmp,.ico,.tiff,.tif,.heic,.heif';

export function AdminMediaModule() {
  const { adminToken, showToast } = useStore();
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [editingAsset, setEditingAsset] = useState<MediaAsset | null>(null);

  const [isDragging, setIsDragging] = useState(false);

  const loadMedia = async () => {
    if (!adminToken) return;
    const res = await fetch(apiUrl(`/api/admin/media?q=${encodeURIComponent(query)}`), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      setMedia(data.media || []);
    }
  };

  useEffect(() => {
    loadMedia();
  }, [query, adminToken]);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (!files.length || !adminToken) return;
    setUploading(true);
    let successCount = 0;
    try {
      for (const file of files) {
        try {
          await uploadAdminImage(file, adminToken, { folder: 'uploads' });
          successCount++;
        } catch (err: any) {
          showToast(err?.message || `Failed to upload ${file.name}`, 'error');
        }
      }
      if (successCount > 0) {
        showToast(
          successCount === 1
            ? 'Image uploaded to Media Library.'
            : `${successCount} images uploaded to Media Library.`,
          'success'
        );
        await loadMedia();
      }
    } finally {
      setUploading(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await uploadFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    const res = await fetch(apiUrl(`/api/admin/media/${editingAsset.id}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        alt_text: editingAsset.alt_text,
        folder: editingAsset.folder,
      }),
    });
    if (res.ok) {
      showToast('Media metadata updated.', 'success');
      setEditingAsset(null);
      loadMedia();
    } else {
      showToast('Failed to update media metadata', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(apiUrl(`/api/admin/media/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setMedia((prev) => prev.filter((m) => m.id !== id));
      showToast('Media deleted.', 'info');
    } else {
      const d = await res.json();
      showToast(d.error || 'Delete failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Media Library</h1>
          <p className="text-xs text-neutral-500">
            Upload, organize, and manage CBJ product and editorial photography.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold cursor-pointer">
          <Upload className="w-4 h-4" />
          <span>{uploading ? 'Uploading...' : 'Upload Image(s)'}</span>
          <input
            type="file"
            multiple
            accept={IMAGE_ACCEPT}
            onChange={handleUpload}
            className="hidden"
          />
        </label>
      </div>

      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            uploadFiles(e.dataTransfer.files);
          }
        }}
        className={`block rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition-colors ${
          isDragging
            ? 'border-[#D4145A] bg-[#FFF1F6]'
            : 'border-black/15 bg-white hover:border-[#D4145A]/60'
        }`}
      >
        <input
          type="file"
          multiple
          accept={IMAGE_ACCEPT}
          onChange={handleUpload}
          className="hidden"
        />
        <p className="text-xs font-semibold text-[#111111]">
          {uploading
            ? 'Optimizing & uploading image(s)...'
            : 'Drag & drop any images here, or click to browse (JPG, PNG, WEBP, GIF, AVIF, SVG, HEIC)'}
        </p>
      </label>

      {editingAsset && (
        <form
          onSubmit={handleSaveMeta}
          className="bg-[#FFF1F6] rounded-xl border border-[#D4145A]/20 p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-semibold mb-1">Alt Text ({editingAsset.filename})</label>
            <input
              type="text"
              value={editingAsset.alt_text}
              onChange={(e) => setEditingAsset({ ...editingAsset, alt_text: e.target.value })}
              className="w-full px-3 py-1.5 rounded border border-black/15 bg-white text-xs"
            />
          </div>
          <div className="w-40">
            <label className="block text-[11px] font-semibold mb-1">Folder</label>
            <input
              type="text"
              value={editingAsset.folder}
              onChange={(e) => setEditingAsset({ ...editingAsset, folder: e.target.value })}
              className="w-full px-3 py-1.5 rounded border border-black/15 bg-white text-xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setEditingAsset(null)}
            className="px-3 py-2 text-xs"
          >
            Cancel
          </button>
        </form>
      )}

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search filename, alt text, or folder..."
          className="w-full pl-9 pr-3 py-2 rounded-lg border border-black/15 bg-white text-sm"
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {media.map((m) => (
          <div
            key={m.id}
            className="bg-white rounded-xl border border-black/8 overflow-hidden flex flex-col"
          >
            <div className="aspect-square bg-[#F8F8F8]">
              <SafeImage src={m.url} alt={m.alt_text || m.filename} className="w-full h-full object-cover" />
            </div>
            <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
              <div>
                <div className="text-xs font-semibold truncate">{m.filename}</div>
                <div className="text-[11px] text-neutral-500 truncate">
                  {m.folder} {m.alt_text ? `· ${m.alt_text}` : ''}
                </div>
              </div>
              <div className="flex items-center justify-between gap-1 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(m.url);
                    showToast('Image URL copied.', 'info');
                  }}
                  className="text-[11px] font-semibold text-[#D4145A] hover:underline"
                >
                  Copy URL
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditingAsset(m)}
                    className="text-neutral-400 hover:text-[#111111] p-1"
                    aria-label="Edit media metadata"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    className="text-neutral-400 hover:text-red-600 p-1"
                    aria-label="Delete media"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminProductsModule() {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [editing, setEditing] = useState<any | null>(() => {
    try {
      const raw = localStorage.getItem(ADMIN_PRODUCT_DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [uploadingImages, setUploadingImages] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customImageUrl, setCustomImageUrl] = useState('');

  useEffect(() => {
    try {
      if (editing) {
        localStorage.setItem(ADMIN_PRODUCT_DRAFT_KEY, JSON.stringify(editing));
      } else {
        localStorage.removeItem(ADMIN_PRODUCT_DRAFT_KEY);
      }
    } catch {
      // ignore storage quota errors on very large drafts
    }
  }, [editing]);

  const loadAll = async () => {
    if (!adminToken) return;
    const [pRes, cRes, mRes] = await Promise.all([
      fetch(apiUrl('/api/admin/products'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      fetch(apiUrl('/api/admin/collections'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      fetch(apiUrl('/api/admin/media'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    ]);
    if (pRes.ok) setProducts((await pRes.json()).products || []);
    if (cRes.ok) setCollections((await cRes.json()).collections || []);
    if (mRes.ok) setMedia((await mRes.json()).media || []);
  };

  useEffect(() => {
    loadAll();
  }, [adminToken]);

  const startNew = () => {
    setEditing({
      id: null,
      name: '',
      sku: `CBJ-${Date.now().toString().slice(-4)}`,
      description: '',
      priceDollars: '85.00',
      compareDollars: '',
      is_featured: false,
      is_best_seller: false,
      is_gift_eligible: false,
      is_published: true,
      seo_title: '',
      seo_description: '',
      images: [] as { url: string; alt_text?: string }[],
      collectionIds: [] as string[],
      variants: [
        {
          sku: `CBJ-${Date.now().toString().slice(-4)}-M`,
          size: 'M',
          color: 'Pink',
          color_hex: '#D4145A',
          stock_quantity: 5,
          low_stock_threshold: 2,
          is_active: true,
        },
      ],
    });
  };

  const startEdit = (p: Product) => {
    setEditing({
      id: p.id,
      name: p.name,
      sku: p.sku,
      description: p.description,
      priceDollars: centsToInputDollars(p.price_cents),
      compareDollars: p.compare_at_cents ? centsToInputDollars(p.compare_at_cents) : '',
      is_featured: p.is_featured,
      is_best_seller: p.is_best_seller,
      is_gift_eligible: p.is_gift_eligible,
      is_published: p.is_published,
      seo_title: p.seo_title,
      seo_description: p.seo_description,
      images: p.images.map((i) => ({ url: i.url, alt_text: i.alt_text })),
      collectionIds: p.collections.map((c) => c.id),
      variants: p.variants.map((v) => ({ ...v })),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || saving) return;
    if (uploadingImages) {
      showToast('Please wait for product images to finish uploading.', 'info');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: editing.name,
        sku: editing.sku,
        description: editing.description,
        price_cents: dollarsToCents(editing.priceDollars),
        compare_at_cents: editing.compareDollars ? dollarsToCents(editing.compareDollars) : null,
        is_featured: editing.is_featured,
        is_best_seller: editing.is_best_seller,
        is_gift_eligible: editing.is_gift_eligible,
        is_published: editing.is_published,
        seo_title: editing.seo_title,
        seo_description: editing.seo_description,
        images: editing.images,
        collectionIds: editing.collectionIds,
        variants: editing.variants,
      };

      const url = editing.id ? `/api/admin/products/${editing.id}` : '/api/admin/products';
      const method = editing.id ? 'PUT' : 'POST';
      const res = await fetch(apiUrl(url), {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to save product', 'error');
        return;
      }
      showToast(editing.id ? 'Product updated and synced.' : 'Product saved and synced.', 'success');
      try {
        localStorage.removeItem(ADMIN_PRODUCT_DRAFT_KEY);
      } catch {
        // ignore
      }
      setEditing(null);
      await loadAll();
      await refreshStorefront();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save product', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(apiUrl(`/api/admin/products/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Product deleted.', 'info');
      await loadAll();
      await refreshStorefront();
    } else {
      showToast(data.error || 'Delete failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Products</h1>
          <p className="text-xs text-neutral-500">
            Manage outfits, CAD pricing, sizes, colours, stock, and collection assignments.
          </p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={startNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product</span>
          </button>
        )}
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-black/8 p-6 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-black/8 pb-4">
            <h2 className="text-lg font-bold">{editing.id ? 'Edit Product' : 'New Product'}</h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs font-semibold text-neutral-500 hover:text-[#111111]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Base SKU *</label>
              <input
                type="text"
                required
                value={editing.sku}
                onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Price (CAD $) *</label>
              <input
                type="text"
                required
                value={editing.priceDollars}
                onChange={(e) => setEditing({ ...editing, priceDollars: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Compare-at Original Price (CAD $, optional)
              </label>
              <input
                type="text"
                value={editing.compareDollars}
                onChange={(e) => setEditing({ ...editing, compareDollars: e.target.value })}
                placeholder="e.g. 110.00"
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm tabular-nums"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Description</label>
              <textarea
                rows={3}
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
              />
            </div>
          </div>

          {/* Collections */}
          <div>
            <label className="block text-xs font-semibold mb-2">Collections</label>
            <div className="flex flex-wrap gap-2">
              {collections.map((c) => {
                const checked = editing.collectionIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        collectionIds: checked
                          ? editing.collectionIds.filter((id: string) => id !== c.id)
                          : [...editing.collectionIds, c.id],
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      checked
                        ? 'bg-[#D4145A] text-white border-[#D4145A]'
                        : 'border-black/15 text-[#111111]'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Product Images: Direct Upload, URL, or Media Library */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold">
                Product Images (Upload directly, paste URL, or pick from Media Library)
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingImages ? 'Uploading...' : 'Upload Product Photo(s)'}</span>
                <input
                  type="file"
                  multiple
                  accept={IMAGE_ACCEPT}
                  disabled={uploadingImages}
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    e.target.value = '';
                    if (!files.length || !adminToken) return;
                    setUploadingImages(true);
                    const addedAssets: MediaAsset[] = [];
                    try {
                      for (const file of files) {
                        try {
                          const asset = await uploadAdminImage(file, adminToken, {
                            folder: 'products',
                            altText: editing.name || file.name.replace(/\.[^.]+$/, ''),
                          });
                          addedAssets.push(asset);
                        } catch (err: any) {
                          showToast(err?.message || `Failed to upload ${file.name}`, 'error');
                        }
                      }
                      if (addedAssets.length > 0) {
                        setMedia((prev) => [...addedAssets, ...prev]);
                        setEditing((prev: any) =>
                          prev
                            ? {
                                ...prev,
                                images: [
                                  ...prev.images,
                                  ...addedAssets.map((a) => ({ url: a.url, alt_text: a.alt_text })),
                                ],
                              }
                            : prev
                        );
                        showToast(
                          `${addedAssets.length} product image${addedAssets.length > 1 ? 's' : ''} uploaded.`,
                          'success'
                        );
                      }
                    } finally {
                      setUploadingImages(false);
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {editing.images.map((img: any, idx: number) => (
                <div key={idx} className="relative w-20 h-24 rounded-lg overflow-hidden border">
                  <SafeImage src={img.url} alt="" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        images: editing.images.filter((_: any, i: number) => i !== idx),
                      })
                    }
                    className="absolute top-1 right-1 bg-black/70 text-white rounded-full p-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Paste image URL (https://... or /uploads/...)"
                value={customImageUrl}
                onChange={(e) => setCustomImageUrl(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-lg border border-black/15 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = customImageUrl.trim();
                  if (!trimmed) return;
                  setEditing({
                    ...editing,
                    images: [...editing.images, { url: trimmed, alt_text: editing.name || '' }],
                  });
                  setCustomImageUrl('');
                }}
                className="px-3 py-1.5 rounded-lg border border-black/15 hover:border-[#D4145A] text-xs font-semibold"
              >
                Add URL
              </button>
            </div>
            <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-2 bg-[#F8F8F8] rounded-xl">
              {media.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      images: [...editing.images, { url: m.url, alt_text: m.alt_text }],
                    })
                  }
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-black/10 hover:border-[#D4145A] text-xs"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#D4145A]" />
                  <span className="max-w-[140px] truncate">{m.filename}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Variants */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold">Variants (Sizes, Colours & Stock)</label>
              <button
                type="button"
                onClick={() =>
                  setEditing({
                    ...editing,
                    variants: [
                      ...editing.variants,
                      {
                        sku: `${editing.sku}-${editing.variants.length + 1}`,
                        size: 'L',
                        color: 'Black',
                        color_hex: '#111111',
                        stock_quantity: 5,
                        low_stock_threshold: 2,
                        is_active: true,
                      },
                    ],
                  })
                }
                className="text-xs font-semibold text-[#D4145A] hover:underline"
              >
                + Add Variant
              </button>
            </div>
            <div className="space-y-2">
              {editing.variants.map((v: any, idx: number) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center bg-[#F8F8F8] p-2.5 rounded-xl"
                >
                  <input
                    type="text"
                    value={v.sku}
                    onChange={(e) => {
                      const next = [...editing.variants];
                      next[idx] = { ...v, sku: e.target.value };
                      setEditing({ ...editing, variants: next });
                    }}
                    placeholder="Variant SKU"
                    className="px-2.5 py-1.5 rounded border border-black/15 bg-white text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={v.size}
                    onChange={(e) => {
                      const next = [...editing.variants];
                      next[idx] = { ...v, size: e.target.value };
                      setEditing({ ...editing, variants: next });
                    }}
                    placeholder="Size (S/M/L/XL)"
                    className="px-2.5 py-1.5 rounded border border-black/15 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={v.color}
                    onChange={(e) => {
                      const next = [...editing.variants];
                      next[idx] = { ...v, color: e.target.value };
                      setEditing({ ...editing, variants: next });
                    }}
                    placeholder="Colour"
                    className="px-2.5 py-1.5 rounded border border-black/15 bg-white text-xs"
                  />
                  <input
                    type="color"
                    value={v.color_hex || '#111111'}
                    onChange={(e) => {
                      const next = [...editing.variants];
                      next[idx] = { ...v, color_hex: e.target.value };
                      setEditing({ ...editing, variants: next });
                    }}
                    className="h-8 w-full rounded border border-black/15 bg-white"
                  />
                  <input
                    type="number"
                    min={0}
                    disabled={Boolean(v.id)}
                    title={v.id ? 'Adjust existing variant stock in Inventory module' : 'Initial Stock'}
                    value={v.stock_quantity}
                    onChange={(e) => {
                      const next = [...editing.variants];
                      next[idx] = { ...v, stock_quantity: Number(e.target.value) };
                      setEditing({ ...editing, variants: next });
                    }}
                    placeholder="Stock"
                    className="px-2.5 py-1.5 rounded border border-black/15 bg-white text-xs tabular-nums disabled:bg-neutral-200"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        variants: editing.variants.filter((_: any, i: number) => i !== idx),
                      })
                    }
                    className="text-xs text-red-600 font-medium"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Toggles & SEO */}
          <div className="flex flex-wrap gap-5 pt-2 border-t border-black/8 text-xs font-medium">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.is_published}
                onChange={(e) => setEditing({ ...editing, is_published: e.target.checked })}
              />
              <span>Published on Storefront</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.is_featured}
                onChange={(e) => setEditing({ ...editing, is_featured: e.target.checked })}
              />
              <span>Featured</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.is_best_seller}
                onChange={(e) => setEditing({ ...editing, is_best_seller: e.target.checked })}
              />
              <span>Feature in Best Sellers</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.is_gift_eligible}
                onChange={(e) => setEditing({ ...editing, is_gift_eligible: e.target.checked })}
              />
              <span>Gift Collection Eligible</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-black/8">
            <div>
              <label className="block text-xs font-semibold mb-1">SEO Title (optional)</label>
              <input
                type="text"
                value={editing.seo_title || ''}
                onChange={(e) => setEditing({ ...editing, seo_title: e.target.value })}
                placeholder="Defaults to product name — Casuals by Jasmine (CBJ)"
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">SEO Meta Description</label>
              <input
                type="text"
                value={editing.seo_description || ''}
                onChange={(e) => setEditing({ ...editing, seo_description: e.target.value })}
                placeholder="Concise search engine snippet (max 160 chars)"
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 rounded-lg border border-black/15 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImages}
              className="px-6 py-2 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] disabled:opacity-60 text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : uploadingImages ? 'Uploading Photos...' : 'Save Product'}
            </button>
          </div>
        </form>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/8 p-10 text-center">
          <p className="text-sm text-neutral-600 mb-4">
            No products have been created yet. Add your first CBJ outfit to publish it to the
            storefront.
          </p>
          <button
            type="button"
            onClick={startNew}
            className="px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            Create First Product
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-black/8 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F8F8] border-b border-black/8 text-neutral-600">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Price</th>
                <th className="py-3 px-4">Stock</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 tabular-nums">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-[#FFF1F6]/30">
                  <td className="py-3 px-4 font-semibold flex items-center gap-3">
                    <div className="w-10 h-12 rounded bg-[#F8F8F8] overflow-hidden shrink-0">
                      <SafeImage src={p.images[0]?.url} alt="" className="w-full h-full object-cover" />
                    </div>
                    <span>{p.name}</span>
                  </td>
                  <td className="py-3 px-4 font-mono">{p.sku}</td>
                  <td className="py-3 px-4 font-semibold">{formatCAD(p.price_cents)}</td>
                  <td className="py-3 px-4">{p.total_stock}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        p.is_published
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {p.is_published ? 'Published' : 'Draft'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => startEdit(p)}
                      className="text-[#D4145A] font-semibold hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      className="text-neutral-500 hover:text-red-600"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminCollectionsModule() {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState<any | null>(() => {
    try {
      const raw = localStorage.getItem(ADMIN_COLLECTION_DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    try {
      if (editing) {
        localStorage.setItem(ADMIN_COLLECTION_DRAFT_KEY, JSON.stringify(editing));
      } else {
        localStorage.removeItem(ADMIN_COLLECTION_DRAFT_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [editing]);

  const load = async () => {
    if (!adminToken) return;
    const [cRes, pRes] = await Promise.all([
      fetch(apiUrl('/api/admin/collections'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      fetch(apiUrl('/api/admin/products'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    ]);
    if (cRes.ok) setCollections((await cRes.json()).collections || []);
    if (pRes.ok) setProducts((await pRes.json()).products || []);
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || saving) return;
    if (uploadingCover) {
      showToast('Please wait for cover image upload to complete.', 'info');
      return;
    }
    setSaving(true);
    try {
      const url = editing.id ? `/api/admin/collections/${editing.id}` : '/api/admin/collections';
      const method = editing.id ? 'PUT' : 'POST';
      const res = await fetch(apiUrl(url), {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editing),
      });
      if (res.ok) {
        showToast('Collection saved and synced.', 'success');
        try {
          localStorage.removeItem(ADMIN_COLLECTION_DRAFT_KEY);
        } catch {
          // ignore
        }
        setEditing(null);
        await load();
        await refreshStorefront();
      } else {
        const d = await res.json();
        showToast(d.error || 'Failed to save', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Collections</h1>
          <p className="text-xs text-neutral-500">
            Organize, reorder, assign products, and manage collection cover imagery and SEO.
          </p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: null,
                name: '',
                slug: '',
                description: '',
                image_url: '',
                seo_title: '',
                seo_description: '',
                display_order: collections.length + 1,
                is_published: true,
                productIds: [],
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>New Collection</span>
          </button>
        )}
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-black/8 p-6 space-y-4 max-w-2xl"
        >
          <h2 className="text-base font-bold">
            {editing.id ? `Edit ${editing.name}` : 'Create Collection'}
          </h2>
          <input
            type="text"
            required
            placeholder="Collection Name"
            value={editing.name}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <input
            type="text"
            placeholder="URL Slug (auto if blank)"
            value={editing.slug}
            onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm font-mono"
          />
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">Collection Cover Image</label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4145A] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'Uploading...' : 'Upload Cover Image'}</span>
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  disabled={uploadingCover}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || !adminToken) return;
                    setUploadingCover(true);
                    try {
                      const asset = await uploadAdminImage(file, adminToken, {
                        folder: 'collections',
                        altText: editing.name || 'CBJ Collection Cover',
                      });
                      setEditing((prev: any) => (prev ? { ...prev, image_url: asset.url } : prev));
                      showToast('Collection cover image uploaded.', 'success');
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
              {editing.image_url && (
                <SafeImage
                  src={editing.image_url}
                  alt="Cover preview"
                  className="w-12 h-12 rounded-lg object-cover border border-black/10 shrink-0"
                />
              )}
              <input
                type="text"
                placeholder="Cover Image URL (e.g. /src/assets/images/... or /uploads/...)"
                value={editing.image_url}
                onChange={(e) => setEditing({ ...editing, image_url: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
              />
            </div>
          </div>
          <textarea
            rows={2}
            placeholder="Description"
            value={editing.description}
            onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="SEO Title"
              value={editing.seo_title || ''}
              onChange={(e) => setEditing({ ...editing, seo_title: e.target.value })}
              className="px-3.5 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="text"
              placeholder="SEO Meta Description"
              value={editing.seo_description || ''}
              onChange={(e) => setEditing({ ...editing, seo_description: e.target.value })}
              className="px-3.5 py-2 rounded-lg border border-black/15 text-xs"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-black/8">
            <label className="block text-xs font-semibold">Assign Products to Collection</label>
            {products.length === 0 ? (
              <p className="text-xs text-neutral-500">
                No products created yet. Add products in the Products module to assign them here.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 bg-[#F8F8F8] rounded-xl">
                {products.map((p) => {
                  const selectedIds: string[] = editing.productIds || [];
                  const checked = selectedIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex items-center gap-2 text-xs bg-white px-2.5 py-1.5 rounded-lg border border-black/8 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditing({
                            ...editing,
                            productIds: checked
                              ? selectedIds.filter((id) => id !== p.id)
                              : [...selectedIds, p.id],
                          })
                        }
                      />
                      <span className="truncate">{p.name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-4">
            <input
              type="number"
              value={editing.display_order}
              onChange={(e) => setEditing({ ...editing, display_order: Number(e.target.value) })}
              className="w-24 px-3 py-2 rounded-lg border border-black/15 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={editing.is_published}
                onChange={(e) => setEditing({ ...editing, is_published: e.target.checked })}
              />
              Published
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold">
              Save Collection
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 rounded-lg border text-xs"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {collections.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-black/8 overflow-hidden flex flex-col">
              <div className="aspect-[16/10] bg-[#F8F8F8]">
                <SafeImage src={c.image_url} alt={c.name} className="w-full h-full object-cover object-top" />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm">{c.name}</h3>
                    <span className="text-[11px] text-neutral-500">Order #{c.display_order}</span>
                  </div>
                  <p className="text-xs text-neutral-600 mt-1 line-clamp-2">{c.description}</p>
                </div>
                <div className="flex items-center justify-between pt-3 mt-3 border-t border-black/6 text-xs">
                  <span>{c.is_published ? 'Published' : 'Hidden'}</span>
                  <button
                    type="button"
                    onClick={() => setEditing({ ...c, productIds: c.productIds || [] })}
                    className="inline-flex items-center gap-1 text-[#D4145A] font-semibold"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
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

export function AdminInventoryModule() {
  const { adminToken, showToast } = useStore();
  const [variants, setVariants] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [adjustTarget, setAdjustTarget] = useState<any | null>(null);
  const [delta, setDelta] = useState(1);
  const [reason, setReason] = useState('Studio Restock');

  const load = async () => {
    if (!adminToken) return;
    const res = await fetch(apiUrl('/api/admin/inventory'), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const d = await res.json();
      setVariants(d.variants || []);
      setMovements(d.movements || []);
    }
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const res = await fetch(apiUrl('/api/admin/inventory/adjust'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ variantId: adjustTarget.id, delta, reason }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'Adjustment failed', 'error');
      return;
    }
    showToast('Inventory updated.', 'success');
    setAdjustTarget(null);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Inventory & Stock Movements</h1>
        <p className="text-xs text-neutral-500">
          Real-time variant stock tracking with auditable movement logs.
        </p>
      </div>

      {adjustTarget && (
        <form
          onSubmit={handleAdjust}
          className="bg-[#FFF1F6] rounded-xl border border-[#D4145A]/20 p-4 flex flex-wrap items-end gap-3"
        >
          <div className="text-xs">
            <div className="font-bold">
              Adjust: {adjustTarget.product_name} ({adjustTarget.size} / {adjustTarget.color})
            </div>
            <div>Current stock: {adjustTarget.stock_quantity}</div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold">Delta (+/-)</label>
            <input
              type="number"
              value={delta}
              onChange={(e) => setDelta(Number(e.target.value))}
              className="w-24 px-2.5 py-1.5 rounded border bg-white text-xs tabular-nums"
            />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-semibold">Reason</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border bg-white text-xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            Apply Adjustment
          </button>
          <button
            type="button"
            onClick={() => setAdjustTarget(null)}
            className="px-3 py-2 text-xs"
          >
            Cancel
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-black/8 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F8F8F8] border-b border-black/8">
            <tr>
              <th className="py-3 px-4">Product</th>
              <th className="py-3 px-4">SKU</th>
              <th className="py-3 px-4">Variant</th>
              <th className="py-3 px-4">Stock</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/6 tabular-nums">
            {variants.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-neutral-500">
                  No product variants yet. Add products to track inventory.
                </td>
              </tr>
            ) : (
              variants.map((v) => (
                <tr key={v.id}>
                  <td className="py-3 px-4 font-semibold">{v.product_name}</td>
                  <td className="py-3 px-4 font-mono">{v.sku}</td>
                  <td className="py-3 px-4">
                    {v.size} · {v.color}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-bold ${
                        v.stock_quantity <= v.low_stock_threshold
                          ? 'text-[#D4145A]'
                          : 'text-[#111111]'
                      }`}
                    >
                      {v.stock_quantity}
                    </span>
                    {v.stock_quantity <= v.low_stock_threshold && (
                      <span className="ml-2 text-[10px] text-[#D4145A] font-semibold">
                        Low Stock
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setAdjustTarget(v)}
                      className="text-[#D4145A] font-semibold hover:underline"
                    >
                      Adjust Stock
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl border border-black/8 p-5">
        <h2 className="text-sm font-bold mb-3 flex items-center gap-2">
          <FolderOpen className="w-4 h-4 text-[#D4145A]" />
          <span>Recent Stock Movements</span>
        </h2>
        {movements.length === 0 ? (
          <p className="text-xs text-neutral-500">No inventory movements recorded yet.</p>
        ) : (
          <div className="space-y-2 text-xs tabular-nums">
            {movements.map((m) => (
              <div key={m.id} className="flex justify-between py-1.5 border-b border-black/6">
                <span>
                  <strong>{m.product_name}</strong> ({m.size}/{m.color}) · {m.reason}
                </span>
                <span>
                  {m.delta > 0 ? `+${m.delta}` : m.delta} ({m.previous_stock} → {m.new_stock})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
