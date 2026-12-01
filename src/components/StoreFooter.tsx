import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { getSavedAdminPath, useStore } from '../context/StoreContext';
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
  const addressLabel =
    settings?.business_address && settings.business_address.trim() !== 'Canada'
      ? settings.business_address
      : 'Canada · Serving Canada & USA';

  const socialItems = [
    {
      name: 'Instagram',
      url: settings?.social_instagram,
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current" strokeWidth="1.9">
          <rect x="2" y="2" width="20" height="20" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
        </svg>
      ),
    },
    {
      name: 'Facebook',
      url: settings?.social_facebook,
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current">
          <path d="M13.5 21v-7.5H16l.5-3h-3V8.8c0-.9.3-1.5 1.6-1.5h1.5V4.6c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 4v2H8v3h2.5V21h3z" />
        </svg>
      ),
    },
    {
      name: 'TikTok',
      url: settings?.social_tiktok,
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current">
          <path d="M16.6 5.8A4.2 4.2 0 0 0 19.5 7v2.7a6.8 6.8 0 0 1-3-.8v5.4a5.2 5.2 0 1 1-4.5-5.1v2.7a2.5 2.5 0 1 0 1.8 2.4V3h2.7c0 1 .1 2 .1 2.8z" />
        </svg>
      ),
    },
    {
      name: 'YouTube',
      url: settings?.social_youtube,
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current">
          <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28.4 28.4 0 0 0 2 12a28.4 28.4 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28.4 28.4 0 0 0 22 12a28.4 28.4 0 0 0-.4-4.8zM10 15V9l5.2 3-5.2 3z" />
        </svg>
      ),
    },
  ];

  return (
    <footer className="bg-[#111111] text-white mt-20">
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-24 lg:pb-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand Column */}
          <div className="space-y-4">
            <Link to="/" className="flex items-center gap-3">
              <SafeImage
                src={logoUrl}
                alt="Casuals by Jasmine Logo"
                className="w-14 h-14 rounded-full object-contain bg-white p-0.5 shrink-0"
              />
              <div>
                <div className="font-editorial text-lg font-semibold text-white">
                  {settings?.store_name || 'Casuals by Jasmine'}
                </div>
                <div className="font-editorial italic text-xs text-pink-300">
                  {settings?.tagline || 'Elegance. Confidence. Comfort.'}
                </div>
              </div>
            </Link>
            <p className="text-sm text-neutral-300 leading-relaxed">
              Canadian-based African-inspired ready-to-wear fashion established in 2020. Making
              timeless African fashion accessible across Canada and the United States.
            </p>
            <div className="flex items-center gap-2.5 pt-1">
              {socialItems.map((s) =>
                s.url ? (
                  <a
                    key={s.name}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.name}
                    className="w-9 h-9 rounded-full bg-white/8 border border-white/10 flex items-center justify-center text-neutral-300 hover:bg-[#D4145A] hover:border-[#D4145A] hover:text-white transition-colors"
                  >
                    {s.icon}
                  </a>
                ) : (
                  <Link
                    key={s.name}
                    to="/contact"
                    aria-label={s.name}
                    className="w-9 h-9 rounded-full bg-white/8 border border-white/10 flex items-center justify-center text-neutral-300 hover:bg-[#D4145A] hover:border-[#D4145A] hover:text-white transition-colors"
                  >
                    {s.icon}
                  </Link>
                )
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
                <Link
                  to={getSavedAdminPath()}
                  className="text-neutral-400 hover:text-white transition-colors"
                >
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
                <span>{addressLabel}</span>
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
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#D4145A] shrink-0" />
                  <Link to="/contact" className="hover:text-[#D4145A] transition-colors">
                    Online Inquiry Concierge
                  </Link>
                </div>
              )}

              {settings?.contact_phone && (
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-[#D4145A] shrink-0" />
                  <a href={`tel:${settings.contact_phone}`} className="hover:text-white">
                    {settings.contact_phone}
                  </a>
                </div>
              )}

              <div className="flex items-center gap-2.5 text-neutral-400 text-xs">
                <Clock className="w-4 h-4 text-[#D4145A] shrink-0" />
                <span>Mon – Fri · 9:00 AM – 6:00 PM EST</span>
              </div>

              <div className="pt-2">
                {whatsappDigits ? (
                  <a
                    href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
                      settings?.whatsapp_intro_message || ''
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Order on WhatsApp</span>
                  </a>
                ) : (
                  <Link
                    to="/contact"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold transition-colors"
                  >
                    <span>Message Our Team</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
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
