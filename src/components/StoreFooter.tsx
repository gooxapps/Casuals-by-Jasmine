import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SafeImage } from './SafeImage';

export function StoreFooter() {
  const { storefront } = useStore();
  const settings = storefront.settings;
  const rawLogoUrl = settings?.logo_url;
  const logoUrl =
    !rawLogoUrl || rawLogoUrl === '/assets/aistudio/image_55b8d6d3.png'
      ? '/assets/cbj-crest.png'
      : rawLogoUrl;

  const shopLinks = storefront.navigation.filter(
    (n) => n.location === 'footer_shop' && n.is_visible
  );
  const supportLinks = storefront.navigation.filter(
    (n) => n.location === 'footer_support' && n.is_visible
  );

  const whatsappDigits = (settings?.whatsapp_number || '').replace(/\D/g, '');

  return (
    <footer className="bg-[#111111] text-white mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-24 lg:pb-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand Column */}
          <div className="space-y-4">
            <Link to="/" className="flex items-center gap-3">
              <SafeImage
                src={logoUrl}
                alt="Casuals by Jasmine Logo"
                className="w-14 h-14 rounded-full object-contain bg-white p-0.5"
              />
              <div>
                <div className="font-editorial text-lg font-semibold text-white">
                  {settings?.store_name || 'Casuals by Jasmine'}
                </div>
                <div className="text-xs text-pink-300">
                  {settings?.tagline || 'Elegance. Confidence. Comfort.'}
                </div>
              </div>
            </Link>
            <p className="text-sm text-neutral-300 leading-relaxed">
              Canadian-based African-inspired ready-to-wear fashion established in 2020. Making
              timeless African fashion accessible across Canada and the United States.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              {settings?.social_instagram && (
                <a
                  href={settings.social_instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-neutral-300 hover:text-[#D4145A] underline underline-offset-4"
                >
                  Instagram
                </a>
              )}
              {settings?.social_facebook && (
                <a
                  href={settings.social_facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-neutral-300 hover:text-[#D4145A] underline underline-offset-4"
                >
                  Facebook
                </a>
              )}
              {settings?.social_tiktok && (
                <a
                  href={settings.social_tiktok}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-neutral-300 hover:text-[#D4145A] underline underline-offset-4"
                >
                  TikTok
                </a>
              )}
              {settings?.social_youtube && (
                <a
                  href={settings.social_youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-neutral-300 hover:text-[#D4145A] underline underline-offset-4"
                >
                  YouTube
                </a>
              )}
            </div>
          </div>

          {/* Shop Categories */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">
              Shop Collections
            </h3>
            <ul className="space-y-2.5 text-sm text-neutral-300">
              {(shopLinks.length > 0
                ? shopLinks
                : [
                    { id: 's1', label: 'Shop All Outfits', url: '/shop' },
                    { id: 's2', label: 'Boubous', url: '/collections/boubous' },
                    { id: 's3', label: 'Two-Piece Sets', url: '/collections/two-piece-sets' },
                    { id: 's4', label: 'Ankara Dresses', url: '/collections/ankara-dresses' },
                    { id: 's5', label: 'Adire', url: '/collections/adire' },
                    { id: 's6', label: 'Aso Oke', url: '/collections/aso-oke' },
                  ]
              ).map((link) => (
                <li key={link.id}>
                  <Link to={link.url} className="hover:text-[#D4145A] transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer Support & Policies */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">
              Customer Care
            </h3>
            <ul className="space-y-2.5 text-sm text-neutral-300">
              {(supportLinks.length > 0
                ? supportLinks
                : [
                    { id: 'c1', label: 'FAQ', url: '/faq' },
                    { id: 'c_contact', label: 'Contact Us', url: '/contact' },
                    { id: 'c2', label: 'Shipping Info', url: '/pages/shipping-policy' },
                    { id: 'c3', label: 'Returns Policy', url: '/pages/returns-policy' },
                    { id: 'c4', label: 'Privacy Policy', url: '/pages/privacy-policy' },
                    { id: 'c5', label: 'Terms & Conditions', url: '/pages/terms-conditions' },
                  ]
              ).map((link) => (
                <li key={link.id}>
                  <Link to={link.url} className="hover:text-[#D4145A] transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/account" className="hover:text-[#D4145A] transition-colors">
                  Customer Account
                </Link>
              </li>
              <li>
                <Link to="/admin" className="text-neutral-400 hover:text-white transition-colors">
                  Admin Portal
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact Information */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">
              Store Contact
            </h3>
            <div className="space-y-3 text-sm text-neutral-300">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#D4145A] shrink-0 mt-0.5" />
                <span>{settings?.business_address || 'Canada (Serving Canada & USA)'}</span>
              </div>
              {settings?.contact_email ? (
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#D4145A] shrink-0" />
                  <a
                    href={`mailto:${settings.contact_email}`}
                    className="hover:text-white break-all"
                  >
                    {settings.contact_email}
                  </a>
                </div>
              ) : (
                <div className="text-xs text-neutral-400">
                  Contact email configurable in Admin Website Settings.
                </div>
              )}
              {settings?.contact_phone && (
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-[#D4145A] shrink-0" />
                  <span>{settings.contact_phone}</span>
                </div>
              )}
              {whatsappDigits && (
                <div className="pt-1">
                  <a
                    href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
                      settings?.whatsapp_intro_message || ''
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Order on WhatsApp</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-400">
          <p>
            &copy; {new Date().getFullYear()} {settings?.store_name || 'Casuals by Jasmine'}. All
            rights reserved. Prices in CAD.
          </p>
          <p className="text-[11px] text-neutral-500">
            Developed by Emmanuel Kenny | StaySafelite
          </p>
        </div>
      </div>
    </footer>
  );
}
