import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  Save,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AdminRole,
  AdminUser,
  CmsPage,
  HomepageSection,
  NavigationItem,
  ShippingZone,
  TaxRule,
  WebsiteSettings,
} from '../../types/store';
import { centsToInputDollars, dollarsToCents } from '../../utils/currency';
import { useStore } from '../../context/StoreContext';
import { SafeImage } from '../../components/SafeImage';
import { uploadAdminImage } from '../../utils/uploadMedia';
import { apiUrl } from '../../lib/apiBase';

const IMAGE_ACCEPT = 'image/*,.heic,.heif,.avif,.svg,.bmp,.ico,.tiff,.tif,.jfif';

export function AdminBrandingModule() {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [uploadingField, setUploadingField] = useState<'logo_url' | 'favicon_url' | null>(null);

  useEffect(() => {
    fetch(apiUrl('/api/admin/settings'), { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => r.json())
      .then((d) => setSettings(d.settings));
  }, [adminToken]);

  const handleAssetUpload = async (
    field: 'logo_url' | 'favicon_url',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken || !settings) return;
    setUploadingField(field);
    try {
      const asset = await uploadAdminImage(file, adminToken, {
        folder: 'branding',
        altText: field === 'logo_url' ? 'CBJ Store Logo' : 'CBJ Favicon',
      });
      setSettings((prev) => (prev ? { ...prev, [field]: asset.url } : prev));
      showToast('Asset uploaded. Click Save Branding Changes to publish.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed', 'error');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const res = await fetch(apiUrl('/api/admin/settings'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ settings }),
    });
    if (res.ok) {
      showToast('Branding & Logo settings saved.', 'success');
      refreshStorefront();
    } else {
      showToast('Failed to save branding', 'error');
    }
  };

  if (!settings) return <div className="text-sm text-neutral-500">Loading branding...</div>;

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold">Branding & Logo</h1>
        <p className="text-xs text-neutral-500">
          Manage the official CBJ crest logo, tagline, favicon, and brand colours.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-5">
        <div className="flex items-center gap-5">
          <SafeImage
            src={settings.logo_url}
            alt="CBJ Logo Preview"
            className="w-20 h-20 rounded-full object-contain border border-black/10 bg-white"
          />
          <div>
            <div className="font-editorial text-xl font-bold">{settings.store_name}</div>
            <div className="text-xs text-[#D4145A] font-medium">{settings.tagline}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Store Name</label>
            <input
              type="text"
              value={settings.store_name}
              onChange={(e) => setSettings({ ...settings, store_name: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Brand Tagline</label>
            <input
              type="text"
              value={settings.tagline}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold">Logo URL</label>
              <label className="text-[11px] font-semibold text-[#D4145A] hover:underline cursor-pointer">
                {uploadingField === 'logo_url' ? 'Uploading...' : 'Upload Logo'}
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  onChange={(e) => handleAssetUpload('logo_url', e)}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              value={settings.logo_url}
              onChange={(e) => setSettings({ ...settings, logo_url: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold">Favicon URL</label>
              <label className="text-[11px] font-semibold text-[#D4145A] hover:underline cursor-pointer">
                {uploadingField === 'favicon_url' ? 'Uploading...' : 'Upload Favicon'}
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  onChange={(e) => handleAssetUpload('favicon_url', e)}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              value={settings.favicon_url}
              onChange={(e) => setSettings({ ...settings, favicon_url: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Primary Colour (Pink)</label>
            <input
              type="color"
              value={settings.primary_color}
              onChange={(e) => setSettings({ ...settings, primary_color: e.target.value })}
              className="h-10 w-full rounded-lg border border-black/15"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Secondary Colour (Black)</label>
            <input
              type="color"
              value={settings.secondary_color}
              onChange={(e) => setSettings({ ...settings, secondary_color: e.target.value })}
              className="h-10 w-full rounded-lg border border-black/15"
            />
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
        >
          <Save className="w-4 h-4" />
          <span>Save Branding Changes</span>
        </button>
      </div>
    </form>
  );
}

export function AdminHomepageModule() {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [sections, setSections] = useState<HomepageSection[]>([]);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(apiUrl('/api/admin/homepage'), { headers: { Authorization: `Bearer ${adminToken}` } }).then((r) =>
        r.json()
      ),
      fetch(apiUrl('/api/admin/settings'), { headers: { Authorization: `Bearer ${adminToken}` } }).then((r) =>
        r.json()
      ),
    ]).then(([h, s]) => {
      setSections(h.sections || []);
      setSettings(s.settings || null);
    });
  }, [adminToken]);

  const handleSave = async () => {
    const [hRes, sRes] = await Promise.all([
      fetch(apiUrl('/api/admin/homepage'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ sections }),
      }),
      settings
        ? fetch(apiUrl('/api/admin/settings'), {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ settings }),
          })
        : Promise.resolve(new Response()),
    ]);

    if (hRes.ok && sRes.ok) {
      showToast('Homepage & announcement bar updated.', 'success');
      refreshStorefront();
    } else {
      showToast('Failed to save homepage settings', 'error');
    }
  };

  const hero = sections.find((s) => s.section_key === 'hero');
  const benefits = sections.find((s) => s.section_key === 'benefits');
  const story = sections.find((s) => s.section_key === 'brand_story');
  const gallery = sections.find((s) => s.section_key === 'gallery');

  const updateSectionCfg = (key: string, patch: Record<string, any>) => {
    setSections((prev) =>
      prev.map((s) => (s.section_key === key ? { ...s, config: { ...s.config, ...patch } } : s))
    );
  };

  const uploadHomepageImage = async (
    targetKey: string,
    file: File | undefined,
    onDone: (url: string) => void
  ) => {
    if (!file || !adminToken) return;
    setUploadingTarget(targetKey);
    try {
      const asset = await uploadAdminImage(file, adminToken, {
        folder: 'homepage',
        altText: file.name.replace(/\.[^.]+$/, ''),
      });
      onDone(asset.url);
      showToast('Image uploaded. Click Publish Homepage Changes to save.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed', 'error');
    } finally {
      setUploadingTarget(null);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Homepage Editor</h1>
          <p className="text-xs text-neutral-500">
            Edit announcement schedule, hero banner, benefits bar, brand story, lookbook gallery, and section order.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
        >
          <Save className="w-4 h-4" />
          <span>Publish Homepage Changes</span>
        </button>
      </div>

      {/* Announcement Bar */}
      {settings && (
        <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Announcement Bar & Schedule</h2>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={settings.announcement_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, announcement_enabled: e.target.checked })
                }
              />
              Visible
            </label>
          </div>
          <input
            type="text"
            value={settings.announcement_text}
            onChange={(e) => setSettings({ ...settings, announcement_text: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Promotional Link (/shop)"
              value={settings.announcement_link}
              onChange={(e) => setSettings({ ...settings, announcement_link: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <div className="flex items-center gap-2 text-xs">
              <span>BG:</span>
              <input
                type="color"
                value={settings.announcement_bg}
                onChange={(e) => setSettings({ ...settings, announcement_bg: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span>Text:</span>
              <input
                type="color"
                value={settings.announcement_text_color}
                onChange={(e) =>
                  setSettings({ ...settings, announcement_text_color: e.target.value })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">
                Schedule Start (optional)
              </label>
              <input
                type="datetime-local"
                value={settings.announcement_starts_at || ''}
                onChange={(e) =>
                  setSettings({ ...settings, announcement_starts_at: e.target.value })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-black/15"
              />
            </div>
            <div>
              <label className="block font-semibold text-neutral-600 mb-1">
                Schedule End (optional)
              </label>
              <input
                type="datetime-local"
                value={settings.announcement_ends_at || ''}
                onChange={(e) =>
                  setSettings({ ...settings, announcement_ends_at: e.target.value })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-black/15"
              />
            </div>
          </div>
        </div>
      )}

      {/* Hero Section */}
      {hero && (
        <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
          <h2 className="text-sm font-bold">Hero Section</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              placeholder="Heading Prefix"
              value={hero.config.headingPrefix || ''}
              onChange={(e) => updateSectionCfg('hero', { headingPrefix: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-sm"
            />
            <input
              type="text"
              placeholder="Heading Accent"
              value={hero.config.headingAccent || ''}
              onChange={(e) => updateSectionCfg('hero', { headingAccent: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-sm"
            />
            <input
              type="text"
              placeholder="Tagline"
              value={hero.config.tagline || ''}
              onChange={(e) => updateSectionCfg('hero', { tagline: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-sm sm:col-span-2"
            />
            <textarea
              rows={2}
              placeholder="Hero Description"
              value={hero.config.description || ''}
              onChange={(e) => updateSectionCfg('hero', { description: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-sm sm:col-span-2"
            />
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold">Desktop Hero Image</label>
                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D4145A] hover:underline cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>{uploadingTarget === 'hero_desktop' ? 'Uploading...' : 'Upload'}</span>
                  <input
                    type="file"
                    accept={IMAGE_ACCEPT}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      uploadHomepageImage('hero_desktop', f, (url) =>
                        updateSectionCfg('hero', { desktopImage: url })
                      );
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <input
                type="text"
                placeholder="Desktop Image URL"
                value={hero.config.desktopImage || ''}
                onChange={(e) => updateSectionCfg('hero', { desktopImage: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold">Mobile Hero Image</label>
                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D4145A] hover:underline cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>{uploadingTarget === 'hero_mobile' ? 'Uploading...' : 'Upload'}</span>
                  <input
                    type="file"
                    accept={IMAGE_ACCEPT}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      uploadHomepageImage('hero_mobile', f, (url) =>
                        updateSectionCfg('hero', { mobileImage: url })
                      );
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <input
                type="text"
                placeholder="Mobile Image URL"
                value={hero.config.mobileImage || ''}
                onChange={(e) => updateSectionCfg('hero', { mobileImage: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
              />
            </div>
            <select
              value={hero.config.imagePosition || 'object-top'}
              onChange={(e) => updateSectionCfg('hero', { imagePosition: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs sm:col-span-2"
            >
              <option value="object-top">Image Alignment: Top Focus (Recommended for Portraits)</option>
              <option value="object-center">Image Alignment: Center</option>
              <option value="object-bottom">Image Alignment: Bottom</option>
            </select>
            <input
              type="text"
              placeholder="Primary CTA Text"
              value={hero.config.primaryCtaText || ''}
              onChange={(e) => updateSectionCfg('hero', { primaryCtaText: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="text"
              placeholder="Primary CTA URL"
              value={hero.config.primaryCtaUrl || ''}
              onChange={(e) => updateSectionCfg('hero', { primaryCtaUrl: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="text"
              placeholder="Secondary CTA Text (optional)"
              value={hero.config.secondaryCtaText || ''}
              onChange={(e) => updateSectionCfg('hero', { secondaryCtaText: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
            <input
              type="text"
              placeholder="Secondary CTA URL"
              value={hero.config.secondaryCtaUrl || ''}
              onChange={(e) => updateSectionCfg('hero', { secondaryCtaUrl: e.target.value })}
              className="px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
          </div>
        </div>
      )}

      {/* Shopping Benefits */}
      {benefits && (
        <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-3">
          <h2 className="text-sm font-bold">Shopping Benefits Row</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(benefits.config.items || []).map((item: any, idx: number) => (
              <div key={idx} className="p-3 rounded-xl bg-[#F8F8F8] space-y-2">
                <input
                  type="text"
                  value={item.title || ''}
                  placeholder="Benefit Title"
                  onChange={(e) => {
                    const next = [...(benefits.config.items || [])];
                    next[idx] = { ...item, title: e.target.value };
                    updateSectionCfg('benefits', { items: next });
                  }}
                  className="w-full px-2.5 py-1.5 rounded border bg-white text-xs font-semibold"
                />
                <input
                  type="text"
                  value={item.subtitle || ''}
                  placeholder="Subtitle"
                  onChange={(e) => {
                    const next = [...(benefits.config.items || [])];
                    next[idx] = { ...item, subtitle: e.target.value };
                    updateSectionCfg('benefits', { items: next });
                  }}
                  className="w-full px-2.5 py-1.5 rounded border bg-white text-xs"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Brand Story */}
      {story && (
        <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-3">
          <h2 className="text-sm font-bold">Brand Story Section</h2>
          <input
            type="text"
            value={story.config.heading || ''}
            onChange={(e) => updateSectionCfg('brand_story', { heading: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-black/15 text-sm"
          />
          <textarea
            rows={3}
            value={story.config.body || ''}
            onChange={(e) => updateSectionCfg('brand_story', { body: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-black/15 text-sm"
          />
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold">Brand Story Image URL</label>
              <label className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4145A] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingTarget === 'brand_story' ? 'Uploading...' : 'Upload Story Image'}</span>
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    uploadHomepageImage('brand_story', f, (url) =>
                      updateSectionCfg('brand_story', { image: url })
                    );
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              placeholder="Brand Story Image URL"
              value={story.config.image || ''}
              onChange={(e) => updateSectionCfg('brand_story', { image: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
            />
          </div>
        </div>
      )}

      {/* Community Gallery */}
      {gallery && (
        <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Community Lookbook Gallery</h2>
            <button
              type="button"
              onClick={() =>
                updateSectionCfg('gallery', {
                  images: [...(gallery.config.images || []), { url: '', caption: 'CBJ Lookbook' }],
                })
              }
              className="text-xs font-semibold text-[#D4145A] hover:underline"
            >
              + Add Gallery Image
            </button>
          </div>
          <div className="space-y-2">
            {(gallery.config.images || []).map((img: any, idx: number) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                <div className="sm:col-span-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Image URL"
                    value={img.url || ''}
                    onChange={(e) => {
                      const next = [...(gallery.config.images || [])];
                      next[idx] = { ...img, url: e.target.value };
                      updateSectionCfg('gallery', { images: next });
                    }}
                    className="w-full px-2.5 py-1.5 rounded border text-xs"
                  />
                  <label
                    title="Upload Gallery Photo"
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded border border-black/15 hover:border-[#D4145A] text-[11px] font-semibold text-[#D4145A] cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{uploadingTarget === `gallery_${idx}` ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept={IMAGE_ACCEPT}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        uploadHomepageImage(`gallery_${idx}`, f, (url) => {
                          const next = [...(gallery.config.images || [])];
                          next[idx] = { ...img, url };
                          updateSectionCfg('gallery', { images: next });
                        });
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  placeholder="Caption"
                  value={img.caption || ''}
                  onChange={(e) => {
                    const next = [...(gallery.config.images || [])];
                    next[idx] = { ...img, caption: e.target.value };
                    updateSectionCfg('gallery', { images: next });
                  }}
                  className="sm:col-span-3 px-2.5 py-1.5 rounded border text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSectionCfg('gallery', {
                      images: (gallery.config.images || []).filter((_: any, i: number) => i !== idx),
                    })
                  }
                  className="text-xs text-red-600 font-semibold"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Section Ordering & Visibility */}
      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-3">
        <h2 className="text-sm font-bold">Section Order & Visibility</h2>
        <div className="divide-y divide-black/6">
          {sections.map((s, idx) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
              <div className="font-semibold">{s.title}</div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5">
                  <span>Order</span>
                  <input
                    type="number"
                    value={s.display_order}
                    onChange={(e) => {
                      const next = [...sections];
                      next[idx] = { ...s, display_order: Number(e.target.value) };
                      setSections(next);
                    }}
                    className="w-16 px-2 py-1 rounded border text-center tabular-nums"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={s.is_visible}
                    onChange={(e) => {
                      const next = [...sections];
                      next[idx] = { ...s, is_visible: e.target.checked };
                      setSections(next);
                    }}
                  />
                  <span>Visible</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminPagesModule() {
  const { adminToken, showToast } = useStore();
  const [pages, setPages] = useState<CmsPage[]>([]);
  const [editing, setEditing] = useState<any | null>(null);

  const load = async () => {
    if (!adminToken) return;
    const res = await fetch(apiUrl('/api/admin/pages'), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) setPages((await res.json()).pages || []);
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editing.id ? `/api/admin/pages/${editing.id}` : '/api/admin/pages';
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
      showToast('Page saved.', 'success');
      setEditing(null);
      load();
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(apiUrl(`/api/admin/pages/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      showToast('Page deleted.', 'info');
      load();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Pages & Content</h1>
          <p className="text-xs text-neutral-500">
            Manage About Us, Contact, FAQ, Shipping, Returns, Privacy, Terms, and custom pages.
          </p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: null,
                title: '',
                slug: '',
                content: '',
                seo_title: '',
                seo_description: '',
                is_published: true,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>New Page</span>
          </button>
        )}
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="bg-white rounded-2xl border border-black/8 p-6 space-y-4 max-w-3xl">
          <input
            type="text"
            required
            placeholder="Page Title"
            value={editing.title}
            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm font-semibold"
          />
          <input
            type="text"
            placeholder="Slug (e.g. about, shipping-policy)"
            value={editing.slug}
            onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-xs font-mono"
          />
          <textarea
            rows={10}
            value={editing.content}
            onChange={(e) => setEditing({ ...editing, content: e.target.value })}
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
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={editing.is_published}
              onChange={(e) => setEditing({ ...editing, is_published: e.target.checked })}
            />
            <span>Published</span>
          </label>
          <div className="flex gap-2">
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold">
              Save Page
            </button>
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border text-xs">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white rounded-2xl border border-black/8 divide-y divide-black/6">
          {pages.map((p) => (
            <div key={p.id} className="p-4 flex items-center justify-between gap-4 text-sm">
              <div>
                <div className="font-semibold">{p.title}</div>
                <div className="text-xs text-neutral-500 font-mono">/pages/{p.slug}</div>
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className="text-xs font-semibold text-[#D4145A] hover:underline"
                >
                  Edit Content
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  className="text-xs text-neutral-500 hover:text-red-600"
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

export function AdminNavigationModule() {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [items, setItems] = useState<NavigationItem[]>([]);

  useEffect(() => {
    fetch(apiUrl('/api/admin/navigation'), { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => r.json())
      .then((d) => setItems(d.items || []));
  }, [adminToken]);

  const handleSave = async () => {
    const res = await fetch(apiUrl('/api/admin/navigation'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ items }),
    });
    if (res.ok) {
      showToast('Navigation saved.', 'success');
      refreshStorefront();
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Navigation & Footer Links</h1>
          <p className="text-xs text-neutral-500">
            Configure top header navigation and footer columns.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              setItems([
                ...items,
                {
                  id: `nav_${Date.now()}`,
                  location: 'header',
                  label: 'New Link',
                  url: '/shop',
                  parent_id: null,
                  display_order: items.length + 1,
                  is_visible: true,
                },
              ])
            }
            className="px-3.5 py-2 rounded-lg border text-xs font-semibold"
          >
            + Add Link
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            Save Menu
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-black/8 p-4 space-y-2">
        {items.map((it, idx) => (
          <div key={it.id} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center py-1">
            <select
              value={it.location}
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...it, location: e.target.value as any };
                setItems(next);
              }}
              className="px-2.5 py-1.5 rounded border text-xs"
            >
              <option value="header">Header</option>
              <option value="footer_shop">Footer Shop</option>
              <option value="footer_support">Footer Support</option>
            </select>
            <input
              type="text"
              value={it.label}
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...it, label: e.target.value };
                setItems(next);
              }}
              className="px-2.5 py-1.5 rounded border text-xs"
            />
            <input
              type="text"
              value={it.url}
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...it, url: e.target.value };
                setItems(next);
              }}
              className="px-2.5 py-1.5 rounded border text-xs font-mono"
            />
            <input
              type="number"
              value={it.display_order}
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...it, display_order: Number(e.target.value) };
                setItems(next);
              }}
              className="px-2.5 py-1.5 rounded border text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={() => setItems(items.filter((_, i) => i !== idx))}
              className="text-xs text-red-600 font-semibold text-left sm:text-center"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminSettingsModule({ mode = 'settings' }: { mode?: 'settings' | 'seo' }) {
  const { adminToken, refreshStorefront, showToast } = useStore();
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [subscribers, setSubscribers] = useState<any[]>([]);
  const [flwEnvConfigured, setFlwEnvConfigured] = useState(false);
  const [flwCadEnvVerified, setFlwCadEnvVerified] = useState(false);
  const [sqServerConfigured, setSqServerConfigured] = useState(false);
  const [sqLocationConfigured, setSqLocationConfigured] = useState(false);
  const [uploadingOg, setUploadingOg] = useState(false);

  useEffect(() => {
    fetch(apiUrl('/api/admin/settings'), { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => r.json())
      .then((d) => {
        setSettings(d.settings);
        setSubscribers(d.subscribers || []);
        setFlwEnvConfigured(Boolean(d.flutterwaveServerConfigured));
        setFlwCadEnvVerified(Boolean(d.flutterwaveCadEnvVerified));
        setSqServerConfigured(Boolean(d.squareServerConfigured));
        setSqLocationConfigured(Boolean(d.squareLocationConfigured));
      });
  }, [adminToken]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const res = await fetch(apiUrl('/api/admin/settings'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ settings }),
    });
    if (res.ok) {
      showToast('Settings saved.', 'success');
      refreshStorefront();
    } else {
      showToast('Failed to save settings', 'error');
    }
  };

  if (!settings) return <div className="text-sm text-neutral-500">Loading settings...</div>;

  if (mode === 'seo') {
    return (
      <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-xl font-bold">SEO Settings</h1>
          <p className="text-xs text-neutral-500">
            Manage default metadata, Open Graph tags, sitemap.xml, and robots.txt.
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Default Meta Title</label>
            <input
              type="text"
              value={settings.seo_default_title}
              onChange={(e) => setSettings({ ...settings, seo_default_title: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Default Meta Description</label>
            <textarea
              rows={3}
              value={settings.seo_default_description}
              onChange={(e) =>
                setSettings({ ...settings, seo_default_description: e.target.value })
              }
              className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold">Open Graph Share Image URL</label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4145A] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingOg ? 'Uploading...' : 'Upload OG Image'}</span>
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  disabled={uploadingOg}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || !adminToken || !settings) return;
                    setUploadingOg(true);
                    try {
                      const asset = await uploadAdminImage(file, adminToken, {
                        folder: 'seo',
                        altText: 'CBJ Open Graph Share Image',
                      });
                      setSettings((prev) => (prev ? { ...prev, seo_og_image: asset.url } : prev));
                      showToast('OG image uploaded. Click Save SEO Settings to publish.', 'success');
                    } catch (err: any) {
                      showToast(err?.message || 'Upload failed', 'error');
                    } finally {
                      setUploadingOg(false);
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              value={settings.seo_og_image}
              onChange={(e) => setSettings({ ...settings, seo_og_image: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-black/15 text-sm"
            />
          </div>
          <div className="flex gap-4 text-xs pt-2">
            <a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className="text-[#D4145A] underline">
              Inspect /sitemap.xml
            </a>
            <a href="/robots.txt" target="_blank" rel="noopener noreferrer" className="text-[#D4145A] underline">
              Inspect /robots.txt
            </a>
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold">
            Save SEO Settings
          </button>
        </div>
      </form>
    );
  }

  const addShippingZone = () => {
    const newZone: ShippingZone = {
      id: `ship_${Date.now()}`,
      country: 'CA',
      country_name: 'Canada',
      method_name: 'Standard Shipping',
      rate_cents: 1500,
      free_threshold_cents: 20000,
      description: 'Tracked parcel delivery',
      estimated_delivery: '',
      is_active: true,
    };
    setSettings({ ...settings, shipping_zones: [...settings.shipping_zones, newZone] });
  };

  const addTaxRule = () => {
    const newRule: TaxRule = {
      id: `tax_${Date.now()}`,
      country: 'CA',
      region_code: 'ON',
      region_name: 'Ontario',
      rate_basis_points: 1300,
      label: 'HST 13%',
      is_active: true,
    };
    setSettings({ ...settings, tax_rules: [...settings.tax_rules, newRule] });
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Website Settings</h1>
          <p className="text-xs text-neutral-500">
            Configure store contact, WhatsApp, social links, shipping zones, tax rules, and payments.
          </p>
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
        >
          <Save className="w-4 h-4" />
          <span>Save All Settings</span>
        </button>
      </div>

      {/* Contact & WhatsApp */}
      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
        <h2 className="text-sm font-bold">Contact, WhatsApp & Social Links</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="email"
            placeholder="Store Contact Email"
            value={settings.contact_email}
            onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <input
            type="tel"
            placeholder="Store Phone Number"
            value={settings.contact_phone}
            onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <input
            type="tel"
            placeholder="WhatsApp Number with country code (e.g. +14165550199)"
            value={settings.whatsapp_number}
            onChange={(e) => setSettings({ ...settings, whatsapp_number: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <input
            type="text"
            placeholder="Business Address"
            value={settings.business_address}
            onChange={(e) => setSettings({ ...settings, business_address: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-sm"
          />
          <input
            type="text"
            placeholder="WhatsApp Intro Message"
            value={settings.whatsapp_intro_message}
            onChange={(e) =>
              setSettings({ ...settings, whatsapp_intro_message: e.target.value })
            }
            className="px-3.5 py-2 rounded-lg border border-black/15 text-sm sm:col-span-2"
          />
          <input
            type="url"
            placeholder="Instagram URL"
            value={settings.social_instagram}
            onChange={(e) => setSettings({ ...settings, social_instagram: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-xs"
          />
          <input
            type="url"
            placeholder="Facebook URL"
            value={settings.social_facebook}
            onChange={(e) => setSettings({ ...settings, social_facebook: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-xs"
          />
          <input
            type="url"
            placeholder="TikTok URL"
            value={settings.social_tiktok}
            onChange={(e) => setSettings({ ...settings, social_tiktok: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-xs"
          />
          <input
            type="url"
            placeholder="YouTube URL"
            value={settings.social_youtube}
            onChange={(e) => setSettings({ ...settings, social_youtube: e.target.value })}
            className="px-3.5 py-2 rounded-lg border border-black/15 text-xs"
          />
        </div>
      </div>

      {/* Shipping Zones */}
      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Shipping Zones & CAD Rates</h2>
          <button
            type="button"
            onClick={addShippingZone}
            className="text-xs font-semibold text-[#D4145A] hover:underline"
          >
            + Add Shipping Zone
          </button>
        </div>
        {settings.shipping_zones.length === 0 ? (
          <p className="text-xs text-neutral-500">
            No shipping zones configured yet. Add Canada or USA shipping methods to calculate
            rates automatically at checkout.
          </p>
        ) : (
          <div className="space-y-3">
            {settings.shipping_zones.map((z, idx) => (
              <div key={z.id} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center bg-[#F8F8F8] p-3 rounded-xl text-xs">
                <select
                  value={z.country}
                  onChange={(e) => {
                    const next = [...settings.shipping_zones];
                    next[idx] = {
                      ...z,
                      country: e.target.value as 'CA' | 'US',
                      country_name: e.target.value === 'US' ? 'United States' : 'Canada',
                    };
                    setSettings({ ...settings, shipping_zones: next });
                  }}
                  className="px-2 py-1.5 rounded border bg-white"
                >
                  <option value="CA">Canada</option>
                  <option value="US">USA</option>
                </select>
                <input
                  type="text"
                  value={z.method_name}
                  onChange={(e) => {
                    const next = [...settings.shipping_zones];
                    next[idx] = { ...z, method_name: e.target.value };
                    setSettings({ ...settings, shipping_zones: next });
                  }}
                  placeholder="Method Name"
                  className="px-2 py-1.5 rounded border bg-white"
                />
                <input
                  type="text"
                  value={centsToInputDollars(z.rate_cents)}
                  onChange={(e) => {
                    const next = [...settings.shipping_zones];
                    next[idx] = { ...z, rate_cents: dollarsToCents(e.target.value) };
                    setSettings({ ...settings, shipping_zones: next });
                  }}
                  placeholder="Rate CAD"
                  className="px-2 py-1.5 rounded border bg-white tabular-nums"
                />
                <input
                  type="text"
                  value={z.free_threshold_cents ? centsToInputDollars(z.free_threshold_cents) : ''}
                  onChange={(e) => {
                    const next = [...settings.shipping_zones];
                    next[idx] = {
                      ...z,
                      free_threshold_cents: e.target.value ? dollarsToCents(e.target.value) : null,
                    };
                    setSettings({ ...settings, shipping_zones: next });
                  }}
                  placeholder="Free over CAD"
                  className="px-2 py-1.5 rounded border bg-white tabular-nums"
                />
                <input
                  type="text"
                  value={z.estimated_delivery}
                  onChange={(e) => {
                    const next = [...settings.shipping_zones];
                    next[idx] = { ...z, estimated_delivery: e.target.value };
                    setSettings({ ...settings, shipping_zones: next });
                  }}
                  placeholder="Est. window"
                  className="px-2 py-1.5 rounded border bg-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      shipping_zones: settings.shipping_zones.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-red-600 font-semibold"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tax Rules */}
      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Tax Rules (Canada & USA)</h2>
          <button
            type="button"
            onClick={addTaxRule}
            className="text-xs font-semibold text-[#D4145A] hover:underline"
          >
            + Add Tax Rule
          </button>
        </div>
        {settings.tax_rules.length === 0 ? (
          <p className="text-xs text-neutral-500">
            No tax rules configured yet. Add province/state tax rates (e.g. ON · 13% HST) as needed.
          </p>
        ) : (
          <div className="space-y-2">
            {settings.tax_rules.map((t, idx) => (
              <div key={t.id} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center bg-[#F8F8F8] p-3 rounded-xl text-xs">
                <select
                  value={t.country}
                  onChange={(e) => {
                    const next = [...settings.tax_rules];
                    next[idx] = { ...t, country: e.target.value as 'CA' | 'US' };
                    setSettings({ ...settings, tax_rules: next });
                  }}
                  className="px-2 py-1.5 rounded border bg-white"
                >
                  <option value="CA">Canada</option>
                  <option value="US">USA</option>
                </select>
                <input
                  type="text"
                  value={t.region_code}
                  onChange={(e) => {
                    const next = [...settings.tax_rules];
                    next[idx] = { ...t, region_code: e.target.value };
                    setSettings({ ...settings, tax_rules: next });
                  }}
                  placeholder="Code (ON or *)"
                  className="px-2 py-1.5 rounded border bg-white"
                />
                <input
                  type="text"
                  value={t.label}
                  onChange={(e) => {
                    const next = [...settings.tax_rules];
                    next[idx] = { ...t, label: e.target.value };
                    setSettings({ ...settings, tax_rules: next });
                  }}
                  placeholder="Label (HST 13%)"
                  className="px-2 py-1.5 rounded border bg-white"
                />
                <input
                  type="number"
                  step="0.01"
                  value={(t.rate_basis_points / 100).toFixed(2)}
                  onChange={(e) => {
                    const next = [...settings.tax_rules];
                    next[idx] = {
                      ...t,
                      rate_basis_points: Math.round(Number(e.target.value || 0) * 100),
                    };
                    setSettings({ ...settings, tax_rules: next });
                  }}
                  placeholder="Rate %"
                  className="px-2 py-1.5 rounded border bg-white tabular-nums"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      tax_rules: settings.tax_rules.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-red-600 font-semibold"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Flutterwave Configuration & CAD Eligibility */}
      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
        <h2 className="text-sm font-bold">Flutterwave Payment Gateway (CAD Compliance)</h2>
        <div
          className={`p-4 rounded-xl border text-xs flex items-start gap-3 ${
            flwEnvConfigured && flwCadEnvVerified
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {flwEnvConfigured && flwCadEnvVerified ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-semibold">
              {flwEnvConfigured && flwCadEnvVerified
                ? 'Server environment confirmed: FLUTTERWAVE_SECRET_KEY & FLUTTERWAVE_CAD_VERIFIED=true'
                : 'Live Flutterwave CAD checkout is currently disabled.'}
            </p>
            <p className="mt-1">
              To activate online CAD payments, confirm your Flutterwave merchant account supports
              CAD settlement in Canada, then set <code>FLUTTERWAVE_SECRET_KEY</code>,{' '}
              <code>FLUTTERWAVE_WEBHOOK_HASH</code>, and <code>FLUTTERWAVE_CAD_VERIFIED=true</code>{' '}
              in your server environment variables. Secret keys are never stored in the browser.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-6 text-xs font-medium">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.flutterwave_enabled}
              onChange={(e) =>
                setSettings({ ...settings, flutterwave_enabled: e.target.checked })
              }
            />
            <span>Enable Flutterwave Checkout (when server CAD verified)</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!flwCadEnvVerified}
              checked={settings.flutterwave_cad_verified}
              onChange={(e) =>
                setSettings({ ...settings, flutterwave_cad_verified: e.target.checked })
              }
            />
            <span>Merchant CAD Currency & Settlement Confirmed</span>
          </label>
        </div>
      </div>

      {/* Square Payments Integration */}
      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-4">
        <h2 className="text-sm font-bold">Square Payments Gateway (Canada / CAD)</h2>
        <div
          className={`p-4 rounded-xl border text-xs flex items-start gap-3 ${
            sqServerConfigured && sqLocationConfigured
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {sqServerConfigured && sqLocationConfigured ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-semibold">
              {sqServerConfigured && sqLocationConfigured
                ? `Square server credentials confirmed (${settings.square_environment || 'sandbox'})`
                : 'Square card checkout is currently disabled or missing server credentials.'}
            </p>
            <p className="mt-1">
              To accept secure card payments with Square Web Payments SDK, configure{' '}
              <code>SQUARE_ACCESS_TOKEN</code>, <code>SQUARE_APPLICATION_ID</code>,{' '}
              <code>SQUARE_LOCATION_ID</code>, and <code>SQUARE_ENVIRONMENT</code> (sandbox or production)
              in your server environment variables. Secret access tokens are never exposed to the browser.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Square Application ID</label>
            <input
              type="text"
              value={settings.square_application_id || ''}
              onChange={(e) =>
                setSettings({ ...settings, square_application_id: e.target.value })
              }
              placeholder="sandbox-sq0idb-..."
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Square Location ID</label>
            <input
              type="text"
              value={settings.square_location_id || ''}
              onChange={(e) =>
                setSettings({ ...settings, square_location_id: e.target.value })
              }
              placeholder="L..."
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Square Environment</label>
            <select
              value={settings.square_environment || 'sandbox'}
              onChange={(e) =>
                setSettings({ ...settings, square_environment: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs bg-white"
            >
              <option value="sandbox">Sandbox (Testing)</option>
              <option value="production">Production (Live)</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-6 text-xs font-medium pt-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={Boolean(settings.square_enabled)}
              onChange={(e) =>
                setSettings({ ...settings, square_enabled: e.target.checked })
              }
            />
            <span>Enable Square Card Checkout</span>
          </label>
        </div>
      </div>

      {/* Newsletter Subscribers */}
      <div className="bg-white rounded-2xl border border-black/8 p-6 space-y-3">
        <h2 className="text-sm font-bold">Newsletter Subscribers ({subscribers.length})</h2>
        {subscribers.length === 0 ? (
          <p className="text-xs text-neutral-500">No newsletter subscribers yet.</p>
        ) : (
          <div className="divide-y divide-black/6 text-xs">
            {subscribers.map((s) => (
              <div key={s.id} className="py-2 flex justify-between">
                <span>{s.email}</span>
                <span className="text-neutral-500">
                  {new Date(s.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </form>
  );
}

export function AdminUsersModule() {
  const { adminToken, admin, showToast } = useStore();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    role: 'Store Manager' as AdminRole,
    password: '',
  });

  const load = async () => {
    if (!adminToken) return;
    const [uRes, lRes] = await Promise.all([
      fetch(apiUrl('/api/admin/users'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      fetch(apiUrl('/api/admin/audit-logs'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    ]);
    if (uRes.ok) setUsers((await uRes.json()).users || []);
    if (lRes.ok) setLogs((await lRes.json()).logs || []);
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(apiUrl('/api/admin/users'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(newUser),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'Failed to add admin user', 'error');
      return;
    }
    showToast('Admin user created.', 'success');
    setNewUser({ name: '', email: '', role: 'Store Manager', password: '' });
    load();
  };

  const handleUpdateUser = async (userId: string, role: AdminRole, isActive: boolean) => {
    const res = await fetch(apiUrl(`/api/admin/users/${userId}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ role, is_active: isActive }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'Failed to update admin user', 'error');
      return;
    }
    showToast('Staff access updated.', 'success');
    load();
  };

  if (admin?.role !== 'Super Admin') {
    return (
      <div className="bg-white rounded-2xl border border-black/8 p-8 text-center">
        <Shield className="w-8 h-8 text-[#D4145A] mx-auto mb-2" />
        <h1 className="text-lg font-bold">Super Admin Access Required</h1>
        <p className="text-xs text-neutral-500 mt-1">
          Only Super Admin accounts can create or modify administrator roles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Admin Users, Roles & Audit Logs</h1>
        <p className="text-xs text-neutral-500">
          Manage role-based access control. Public admin signup is disabled.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-black/8 p-5 space-y-3">
          <h2 className="text-sm font-bold">Staff Accounts</h2>
          <div className="divide-y divide-black/6 text-xs">
            {users.map((u) => (
              <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">
                    {u.name}{' '}
                    {!u.is_active && (
                      <span className="text-[10px] text-red-600 font-semibold">(Disabled)</span>
                    )}
                  </div>
                  <div className="text-neutral-500">{u.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={u.role}
                    onChange={(e) => handleUpdateUser(u.id, e.target.value as AdminRole, u.is_active)}
                    className="px-2.5 py-1 rounded border border-black/15 bg-white font-semibold"
                  >
                    {[
                      'Super Admin',
                      'Store Manager',
                      'Product Manager',
                      'Order Manager',
                      'Content Manager',
                    ].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  {u.id !== admin?.id && (
                    <button
                      type="button"
                      onClick={() => handleUpdateUser(u.id, u.role, !u.is_active)}
                      className="text-[#D4145A] font-semibold hover:underline"
                    >
                      {u.is_active ? 'Disable' : 'Activate'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 bg-white rounded-2xl border border-black/8 p-5 space-y-3"
        >
          <h2 className="text-sm font-bold">Invite Staff Admin</h2>
          <input
            type="text"
            required
            placeholder="Full Name"
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
          />
          <input
            type="email"
            required
            placeholder="Staff Email"
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value as AdminRole })}
            className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
          >
            {['Super Admin', 'Store Manager', 'Product Manager', 'Order Manager', 'Content Manager'].map(
              (r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              )
            )}
          </select>
          <input
            type="password"
            required
            minLength={8}
            placeholder="Temporary Password (min 8 chars)"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-black/15 text-xs"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            Create Staff Account
          </button>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-black/8 p-5">
        <h2 className="text-sm font-bold mb-3">Security & Action Audit Log</h2>
        <div className="space-y-2 text-xs max-h-64 overflow-y-auto tabular-nums">
          {logs.map((l) => (
            <div key={l.id} className="flex justify-between gap-4 py-1.5 border-b border-black/6">
              <span>
                <strong>{l.action}</strong> · {l.actor_email} ({l.resource_type}: {l.resource_id})
              </span>
              <span className="text-neutral-400 whitespace-nowrap">
                {new Date(l.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
