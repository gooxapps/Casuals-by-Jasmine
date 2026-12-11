import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { CmsPage } from '../types/store';
import { apiUrl } from '../lib/apiBase';

const INQUIRY_TOPICS = [
  'Sizing & Fit',
  'Order & Shipping',
  'Styling & Events',
  'Wholesale & Partnerships',
  'General Inquiry',
];

const DEFAULT_CONTACT_INTRO =
  'We are based in Canada and proudly serve customers across Canada and the United States. Whether you need sizing guidance on a flowing Boubou, assistance with an existing order, or styling support for an upcoming celebration, our boutique team is delighted to help.';

export function ContactPage() {
  const { storefront, customer, showToast } = useStore();
  const [searchParams] = useSearchParams();
  const settings = storefront.settings;
  const whatsappDigits = (settings?.whatsapp_number || '').replace(/\D/g, '');
  const addressLabel =
    settings?.business_address && settings.business_address.trim() !== 'Canada'
      ? settings.business_address
      : 'Canada · Serving Canada & USA';

  const [cmsPage, setCmsPage] = useState<CmsPage | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState(INQUIRY_TOPICS[0]);
  const [orderReference, setOrderReference] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Contact Us — Casuals by Jasmine (CBJ)';
    fetch(apiUrl('/api/pages/contact'))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.page) {
          setCmsPage(d.page);
          if (d.page.seo_title) {
            document.title = d.page.seo_title;
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (customer) {
      setFullName((prev) => prev || customer.full_name || '');
      setEmail((prev) => prev || customer.email || '');
      setPhone((prev) => prev || customer.phone || '');
    }
  }, [customer]);

  useEffect(() => {
    const refParam = searchParams.get('ref');
    if (refParam) {
      setOrderReference(refParam);
      setSubject('Order & Shipping');
    }
  }, [searchParams]);

  const cleanCmsIntro =
    cmsPage?.content && !cmsPage.content.includes('once configured by our studio team')
      ? cmsPage.content
      : DEFAULT_CONTACT_INTRO;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');

    if (fullName.trim().length < 2) {
      setErrorText('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorText('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 10) {
      setErrorText('Please include at least 10 characters in your message.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          subject,
          order_reference: orderReference.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorText(data.error || 'Could not send your message. Please try again.');
        return;
      }
      setSubmittedRef(data.inquiry?.reference_code || 'RECEIVED');
      setMessage('');
      setOrderReference('');
      showToast('Your message has been sent to Casuals by Jasmine.', 'success');
    } catch {
      setErrorText('Network error while sending your message. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white">
      {/* Blush Editorial Header matching CBJ Storefront */}
      <section className="relative overflow-hidden border-b border-black/6 bg-[#FCECF3]">
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 220"
          preserveAspectRatio="none"
          className="hidden sm:block absolute inset-0 w-full h-full pointer-events-none opacity-55"
        >
          <path
            d="M0,70 C280,10 520,170 860,100 C1120,45 1290,140 1440,55 L1440,0 L0,0 Z"
            fill="#FFFFFF"
            fillOpacity="0.55"
          />
        </svg>

        <div className="relative z-10 max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <p className="font-script text-[26px] sm:text-[30px] text-[#111111] leading-none mb-2">
            We&apos;d love to hear from you
          </p>
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold text-[#111111]">
            Contact <span className="text-[#D4145A]">Casuals by Jasmine</span>
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#111111]/80 max-w-2xl leading-relaxed whitespace-pre-line">
            {cleanCmsIntro}
          </p>
        </div>
      </section>

      {/* Main Split Content */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Column: Direct Store Channels & Quick Links */}
          <div className="lg:col-span-5 space-y-7">
            <div className="space-y-4">
              <h2 className="font-editorial text-2xl font-bold text-[#111111]">
                Boutique <span className="text-[#D4145A]">Channels</span>
              </h2>

              <div className="divide-y divide-black/8 border-y border-black/8">
                <div className="py-4 flex items-start gap-3.5">
                  <MapPin className="w-5 h-5 text-[#D4145A] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                      Boutique Base &amp; Shipping Region
                    </div>
                    <div className="text-sm font-medium text-[#111111] mt-0.5">
                      {addressLabel}
                    </div>
                  </div>
                </div>

                {settings?.contact_email && (
                  <div className="py-4 flex items-start gap-3.5">
                    <Mail className="w-5 h-5 text-[#D4145A] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Customer Care Email
                      </div>
                      <a
                        href={`mailto:${settings.contact_email}`}
                        className="text-sm font-medium text-[#111111] hover:text-[#D4145A] mt-0.5 inline-block break-all"
                      >
                        {settings.contact_email}
                      </a>
                    </div>
                  </div>
                )}

                {settings?.contact_phone && (
                  <div className="py-4 flex items-start gap-3.5">
                    <Phone className="w-5 h-5 text-[#D4145A] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Boutique Phone
                      </div>
                      <a
                        href={`tel:${settings.contact_phone}`}
                        className="text-sm font-medium text-[#111111] hover:text-[#D4145A] mt-0.5 inline-block"
                      >
                        {settings.contact_phone}
                      </a>
                    </div>
                  </div>
                )}

                <div className="py-4 flex items-start gap-3.5">
                  <Clock className="w-5 h-5 text-[#D4145A] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                      Customer Care Hours
                    </div>
                    <div className="text-sm font-medium text-[#111111] mt-0.5">
                      Monday – Friday · 9:00 AM – 6:00 PM EST
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Typical reply within 1 business day.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {whatsappDigits ? (
              <div className="rounded-2xl bg-gradient-to-br from-[#FBE5EF] via-[#FFF4F8] to-white border border-[#D4145A]/15 p-6 space-y-3">
                <div className="font-editorial italic text-sm font-semibold text-[#D4145A]">
                  Instant Concierge
                </div>
                <h3 className="font-editorial text-xl font-bold text-[#111111]">
                  Prefer WhatsApp Styling Help?
                </h3>
                <p className="text-sm text-neutral-700">
                  Chat with Casuals by Jasmine directly on WhatsApp for quick outfit availability,
                  sizing advice, or pending order follow-up.
                </p>
                <a
                  href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
                    settings?.whatsapp_intro_message ||
                      'Hello Casuals by Jasmine! I would like to ask about an outfit.'
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Message Us on WhatsApp</span>
                </a>
              </div>
            ) : (
              <div className="rounded-2xl bg-gradient-to-br from-[#FBE5EF] via-[#FFF4F8] to-white border border-[#D4145A]/15 p-6 space-y-3">
                <div className="flex items-center gap-2 text-[#D4145A] font-editorial italic text-sm font-semibold">
                  <Sparkles className="w-4 h-4" />
                  <span>Personalized Styling &amp; Sizing</span>
                </div>
                <h3 className="font-editorial text-xl font-bold text-[#111111]">
                  Need Help Choosing Your Fit?
                </h3>
                <p className="text-sm text-neutral-700">
                  Share your event date, preferred silhouette, or order number in the form and our
                  Canadian styling team will guide you smoothly.
                </p>
                <Link
                  to="/collections"
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white text-xs font-semibold transition-colors"
                >
                  <span>Explore Collections</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Helpful Store Links
              </h3>
              <div className="divide-y divide-black/8 border-y border-black/8">
                {[
                  { label: 'Track Orders & Invoices', to: '/account' },
                  { label: 'Shipping Across Canada & USA', to: '/pages/shipping-policy' },
                  { label: 'Returns & Exchanges Policy', to: '/pages/returns-policy' },
                  { label: 'Frequently Asked Questions', to: '/faq' },
                ].map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="py-3 flex items-center justify-between text-sm font-medium text-[#111111] hover:text-[#D4145A] transition-colors group"
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="w-4 h-4 text-neutral-400 group-hover:text-[#D4145A] group-hover:translate-x-0.5 transition-all" />
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Inquiry Form */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-black/10 bg-white p-6 sm:p-8 shadow-sm">
              {submittedRef ? (
                <div className="py-8 text-center space-y-4">
                  <div className="w-14 h-14 rounded-full bg-[#FFF1F6] text-[#D4145A] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#D4145A]">
                      Inquiry Received
                    </p>
                    <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#111111]">
                      Thank You, {fullName}
                    </h2>
                  </div>
                  <p className="text-sm text-neutral-600 max-w-md mx-auto">
                    We have logged your message under reference{' '}
                    <span className="font-mono font-semibold text-[#111111]">{submittedRef}</span>.
                    Our boutique team will reply to <span className="font-medium">{email}</span>{' '}
                    within 1 business day.
                  </p>
                  <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSubmittedRef(null)}
                      className="px-6 py-2.5 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white text-sm font-semibold transition-colors"
                    >
                      Send Another Inquiry
                    </button>
                    <Link
                      to="/shop"
                      className="px-6 py-2.5 rounded-full border border-black/15 text-sm font-semibold text-[#111111] hover:border-[#D4145A] hover:text-[#D4145A] transition-colors"
                    >
                      Continue Shopping
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div>
                    <h2 className="font-editorial text-2xl font-bold text-[#111111]">
                      Send Us a <span className="text-[#D4145A]">Message</span>
                    </h2>
                    <p className="text-sm text-neutral-500 mt-1">
                      Select a topic below and share how our styling or support team can assist you.
                    </p>
                  </div>

                  {/* Interactive Topic Selector */}
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 mb-2">
                      Inquiry Topic
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {INQUIRY_TOPICS.map((topic) => {
                        const active = subject === topic;
                        return (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => setSubject(topic)}
                            className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors border ${
                              active
                                ? 'bg-[#D4145A] text-white border-[#D4145A]'
                                : 'bg-white text-[#111111] border-black/12 hover:border-[#D4145A]/50 hover:text-[#D4145A]'
                            }`}
                          >
                            {topic}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-semibold mb-1.5">
                        Full Name <span className="text-[#D4145A]">*</span>
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                      />
                    </div>

                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-semibold mb-1.5">
                        Email Address <span className="text-[#D4145A]">*</span>
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        maxLength={180}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-phone" className="block text-xs font-semibold mb-1.5">
                        Phone / WhatsApp (Optional)
                      </label>
                      <input
                        id="contact-phone"
                        type="tel"
                        maxLength={40}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 (416) 555-0192"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 text-sm focus:outline-none focus:border-[#D4145A]"
                      />
                    </div>

                    <div>
                      <label htmlFor="contact-order-ref" className="block text-xs font-semibold mb-1.5">
                        Order Reference (Optional)
                      </label>
                      <input
                        id="contact-order-ref"
                        type="text"
                        maxLength={60}
                        value={orderReference}
                        onChange={(e) => setOrderReference(e.target.value)}
                        placeholder="CBJ-2026-XXXX"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 text-sm font-mono focus:outline-none focus:border-[#D4145A]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="contact-message" className="block text-xs font-semibold">
                        How Can We Help? <span className="text-[#D4145A]">*</span>
                      </label>
                      <span className="text-[11px] text-neutral-400 tabular-nums">
                        {message.length}/3000
                      </span>
                    </div>
                    <textarea
                      id="contact-message"
                      required
                      minLength={10}
                      maxLength={3000}
                      rows={5}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Tell us about the outfit, sizing question, event date, or order inquiry..."
                      className="w-full px-3.5 py-3 rounded-xl border border-black/15 text-sm focus:outline-none focus:border-[#D4145A] resize-y"
                    />
                  </div>

                  {errorText && (
                    <div
                      role="alert"
                      className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700"
                    >
                      {errorText}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-neutral-500">
                      Protected inquiry form · Prices &amp; orders handled in CAD.
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full bg-[#D4145A] hover:bg-[#B0104A] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                    >
                      <Send className="w-4 h-4" />
                      <span>{submitting ? 'Sending Message...' : 'Send Message'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
