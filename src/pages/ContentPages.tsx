import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, CheckCircle2, Mail, MapPin, MessageCircle, Phone, Star } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { CmsPage, Review, StoreEvent } from '../types/store';
import { SafeImage } from '../components/SafeImage';

export function CmsContentPage({ forcedSlug }: { forcedSlug?: string }) {
  const { slug: paramSlug } = useParams();
  const slug = forcedSlug || paramSlug || 'about';
  const { storefront } = useStore();
  const [page, setPage] = useState<CmsPage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/pages/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const pg = d?.page || null;
        setPage(pg);
        if (pg) {
          document.title = pg.seo_title || `${pg.title} — Casuals by Jasmine (CBJ)`;
        }
      })
      .catch(() => setPage(null))
      .finally(() => setLoading(false));
  }, [slug]);

  const settings = storefront.settings;
  const whatsappDigits = (settings?.whatsapp_number || '').replace(/\D/g, '');

  if (loading) {
    return <div className="max-w-4xl mx-auto px-4 py-16 text-sm text-neutral-500">Loading...</div>;
  }

  if (!page) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <h1 className="font-editorial text-3xl font-bold mb-2">Page Not Found</h1>
        <Link to="/" className="text-sm font-semibold text-[#D4145A] underline">
          Return Home
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="border-b border-black/8 pb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#D4145A] mb-2">
          Casuals by Jasmine
        </p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#111111]">
          {page.title}
        </h1>
      </div>

      <div className="prose prose-neutral max-w-none text-base leading-relaxed whitespace-pre-line text-neutral-700">
        {page.content}
      </div>

      {slug === 'contact' && (
        <div className="bg-[#FFF1F6]/60 rounded-2xl border border-[#D4145A]/15 p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-3 text-sm">
            <h2 className="font-editorial text-xl font-bold">Configured Store Channels</h2>
            <div className="flex items-center gap-2.5 text-neutral-700">
              <MapPin className="w-4 h-4 text-[#D4145A]" />
              <span>{settings?.business_address || 'Canada'}</span>
            </div>
            {settings?.contact_email && (
              <div className="flex items-center gap-2.5 text-neutral-700">
                <Mail className="w-4 h-4 text-[#D4145A]" />
                <a href={`mailto:${settings.contact_email}`} className="hover:text-[#D4145A]">
                  {settings.contact_email}
                </a>
              </div>
            )}
            {settings?.contact_phone && (
              <div className="flex items-center gap-2.5 text-neutral-700">
                <Phone className="w-4 h-4 text-[#D4145A]" />
                <span>{settings.contact_phone}</span>
              </div>
            )}
            {!settings?.contact_email && !settings?.contact_phone && !whatsappDigits && (
              <p className="text-xs text-neutral-500">
                Store email, phone, and WhatsApp details can be added in Admin &gt; Website
                Settings.
              </p>
            )}
          </div>

          <div className="flex flex-col justify-center items-start gap-3">
            {whatsappDigits ? (
              <a
                href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
                  settings?.whatsapp_intro_message || ''
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Message Us on WhatsApp</span>
              </a>
            ) : (
              <Link
                to="/shop"
                className="px-5 py-3 rounded-lg bg-[#111111] text-white text-sm font-semibold"
              >
                Browse Collections
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function EventsPage() {
  const [events, setEvents] = useState<StoreEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/events')
      .then((r) => r.json())
      .then((d) => setEvents(d.events || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-2xl mb-10">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#D4145A] mb-2">
          Showcases & Launches
        </p>
        <h1 className="font-editorial text-4xl font-bold text-[#111111]">
          CBJ Events & Pop-Up Showcases
        </h1>
        <p className="text-sm text-neutral-600 mt-2">
          Fashion showcases, seasonal collection launches, and pop-up shopping experiences across
          North America.
        </p>
      </div>

      {loading ? (
        <div className="text-sm text-neutral-500">Loading events...</div>
      ) : events.length === 0 ? (
        <div className="bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-12 text-center max-w-2xl mx-auto">
          <Calendar className="w-8 h-8 text-[#D4145A] mx-auto mb-3" />
          <h2 className="font-editorial text-2xl font-semibold">No Upcoming Events Listed</h2>
          <p className="text-sm text-neutral-600 mt-2">
            Events created and published by the CBJ team in the Admin Dashboard will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {events.map((ev) => (
            <article
              key={ev.id}
              className="bg-white rounded-2xl border border-black/8 overflow-hidden flex flex-col"
            >
              {ev.cover_image && (
                <div className="aspect-[16/10] bg-[#F8F8F8]">
                  <SafeImage
                    src={ev.cover_image}
                    alt={ev.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#D4145A] mb-1">{ev.event_date}</div>
                  <h2 className="font-editorial text-xl font-bold">{ev.title}</h2>
                  {ev.location && (
                    <p className="text-xs text-neutral-500 flex items-center gap-1 mt-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {ev.location}
                    </p>
                  )}
                  <p className="text-sm text-neutral-600 mt-3">{ev.description}</p>
                </div>
                {ev.registration_url && (
                  <a
                    href={ev.registration_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 inline-flex justify-center px-4 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
                  >
                    Event Information / RSVP
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReviewsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/reviews')
      .then((r) => r.json())
      .then((d) => setReviews(d.reviews || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-2xl mb-10">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#D4145A] mb-2">
          Community Feedback
        </p>
        <h1 className="font-editorial text-4xl font-bold text-[#111111]">Customer Reviews</h1>
        <p className="text-sm text-neutral-600 mt-2">
          Genuine reviews submitted by Casuals by Jasmine shoppers and moderated by our team.
        </p>
      </div>

      {loading ? (
        <div className="text-sm text-neutral-500">Loading reviews...</div>
      ) : reviews.length === 0 ? (
        <div className="bg-[#FFF1F6]/50 rounded-2xl border border-[#D4145A]/15 p-12 text-center max-w-2xl mx-auto">
          <Star className="w-8 h-8 text-[#D4145A] mx-auto mb-3" />
          <h2 className="font-editorial text-2xl font-semibold">No Reviews Published Yet</h2>
          <p className="text-sm text-neutral-600 mt-2 mb-5">
            Visit any product page while signed in to leave the first review.
          </p>
          <Link
            to="/shop"
            className="px-5 py-2.5 rounded-lg bg-[#D4145A] text-white text-xs font-semibold"
          >
            Browse Outfits
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {reviews.map((rev) => (
            <article
              key={rev.id}
              className="bg-white rounded-2xl border border-black/8 p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1 text-[#D4145A]">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="w-4 h-4 fill-current" />
                    ))}
                  </div>
                  {rev.is_verified_purchase && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified Buyer
                    </span>
                  )}
                </div>
                {rev.title && <h2 className="font-semibold text-base mb-1.5">{rev.title}</h2>}
                <p className="text-sm text-neutral-700 leading-relaxed">{rev.body}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-black/6 flex items-center justify-between text-xs text-neutral-500">
                <span className="font-semibold text-[#111111]">{rev.author_name}</span>
                {rev.product_slug && (
                  <Link
                    to={`/products/${rev.product_slug}`}
                    className="text-[#D4145A] hover:underline truncate max-w-[140px]"
                  >
                    {rev.product_name}
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
