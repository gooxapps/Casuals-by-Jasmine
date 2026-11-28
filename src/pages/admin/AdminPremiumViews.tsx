import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  Gift,
  Lock,
  Mail,
  Megaphone,
  Send,
  Settings,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react';
import type { PremiumEntitlement } from '../../types/store';

const EMAIL_AUTOMATION_TABS = [
  { key: 'overview', label: 'Email & Automation Overview', icon: Sparkles },
  { key: 'order_confirm', label: 'Automated Order Confirmation', icon: Mail },
  { key: 'payment_confirm', label: 'Payment Confirmation Emails', icon: CreditCard },
  { key: 'unpaid_reminders', label: 'Unpaid Order Reminders', icon: Bell },
  { key: 'abandoned_cart', label: 'Abandoned Cart Recovery', icon: ShoppingCart },
  { key: 'shipping_notify', label: 'Shipping Notifications', icon: Truck },
  { key: 'delivery_notify', label: 'Delivery Notifications', icon: CheckCircle2 },
  { key: 'campaigns', label: 'Promotional Email Campaigns', icon: Megaphone },
  { key: 'customer_email', label: 'Customer Email Management', icon: Users },
  { key: 'templates', label: 'Email Templates', icon: Mail },
  { key: 'logs', label: 'Email Delivery Logs', icon: Send },
  { key: 'provider', label: 'Email Provider Settings', icon: Settings },
];

const TAB_DESCRIPTIONS: Record<string, { title: string; summary: string; benefits: string[] }> = {
  overview: {
    title: 'Unlock Professional Email Automation',
    summary:
      'Send branded order confirmations, payment notifications, unpaid order reminders, and customer updates automatically. (PDF Invoice Generation & Downloads are free and active under Core Admin → Invoices & PDF.)',
    benefits: [
      'Automated order confirmation emails',
      'Payment notifications',
      'Unpaid order reminders',
      'Abandoned cart recovery',
      'Promotional campaigns',
      'Professional branded emails',
    ],
  },
  order_confirm: {
    title: 'Automated Order Confirmation',
    summary:
      'Dispatch branded CBJ confirmation emails immediately when an online order is recorded, including item details and order reference.',
    benefits: ['Instant customer reassurance', 'Consistent CBJ crest branding', 'Itemized CAD summary'],
  },
  payment_confirm: {
    title: 'Payment Confirmation Emails',
    summary:
      'Send automatic payment receipts only after verified server-side payment confirmation.',
    benefits: ['Verified receipt dispatch', 'Clear CAD payment reference', 'Reduced support inquiries'],
  },
  unpaid_reminders: {
    title: 'Unpaid Order Reminders',
    summary:
      'Automatically remind customers with pending checkout or WhatsApp orders before stock holds expire.',
    benefits: ['Recover pending orders', 'Polite branded reminder copy', 'Configurable cadence'],
  },
  abandoned_cart: {
    title: 'Abandoned Cart Recovery',
    summary:
      'Re-engage shoppers who started checkout with gentle, personalized CBJ outfit reminders.',
    benefits: ['Higher checkout completion', 'Custom timing delays', 'Opt-in compliant'],
  },
  shipping_notify: {
    title: 'Shipping Notifications',
    summary:
      'Notify Canada & USA shoppers with carrier tracking details as soon as their parcel ships.',
    benefits: ['Tracking link inclusion', 'Automated status trigger', 'Fewer "Where is my order?" tickets'],
  },
  delivery_notify: {
    title: 'Delivery Notifications',
    summary:
      'Confirm delivery and invite verified customers to share a product review.',
    benefits: ['Delivery confirmation', 'Verified review invitation', 'Post-purchase delight'],
  },
  campaigns: {
    title: 'Promotional Email Campaigns',
    summary:
      'Announce new Boubou, Ankara, Adire, and Aso Oke collection drops to consented newsletter subscribers.',
    benefits: ['Subscriber segmentation', 'Collection showcase blocks', 'Consent-first sending'],
  },
  customer_email: {
    title: 'Customer Email Management',
    summary:
      'View subscriber consent status, bounce handling, and communication preferences per customer.',
    benefits: ['CASL & CAN-SPAM ready preferences', 'Clear opt-in history', 'Subscriber search'],
  },
  templates: {
    title: 'Email Templates',
    summary:
      'Customize CBJ header logo, pink/black styling, and transactional copy across every customer email.',
    benefits: ['Visual template preview', 'Brand-locked typography', 'Reusable footer links'],
  },
  logs: {
    title: 'Email Delivery Logs',
    summary:
      'Inspect real-time delivery, open, and bounce statuses once an email provider is activated.',
    benefits: ['Per-order delivery audit', 'Failure diagnostics', 'Retry visibility'],
  },
  provider: {
    title: 'Email Provider Settings',
    summary:
      'Connect an authenticated transactional email provider (such as Resend or SendGrid) after developer entitlement activation.',
    benefits: ['DKIM/SPF domain verification', 'Secure server-only credentials', 'Sender identity setup'],
  },
};

export function EmailAutomationPreview({ entitlement }: { entitlement?: PremiumEntitlement }) {
  const [activeTab, setActiveTab] = useState('overview');
  const current = TAB_DESCRIPTIONS[activeTab] || TAB_DESCRIPTIONS.overview;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[#FFF1F6] flex items-center justify-center">
            <Mail className="w-5 h-5 text-[#D4145A]" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-[#111111]">Email & Automation</h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#D4145A] text-white text-[11px] font-semibold">
                <Lock className="w-3 h-3" />
                <span>Premium Feature</span>
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">
              Premium Features / Email & Automation ·{' '}
              {entitlement?.is_unlocked ? 'Unlocked' : 'Locked until developer activation'}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-xl border border-black/8">
        {EMAIL_AUTOMATION_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#D4145A] text-white'
                  : 'text-neutral-600 hover:bg-[#FFF1F6] hover:text-[#D4145A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Hero + Key Benefits matching UI Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-2xl bg-gradient-to-br from-[#FFF1F6] via-[#FCE6EE] to-white border border-[#D4145A]/15 p-6 sm:p-8 flex flex-col justify-between">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#111111] leading-tight">
              {current.title.includes('Email Automation') ? (
                <>
                  Unlock Professional{' '}
                  <span className="text-[#D4145A]">Email Automation</span>
                </>
              ) : (
                current.title
              )}
            </h2>
            <p className="text-sm text-neutral-700 mt-3 leading-relaxed">{current.summary}</p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled
              title="Locked until client payment and developer entitlement activation"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#D4145A]/50 text-white text-xs font-semibold cursor-not-allowed"
            >
              <Lock className="w-4 h-4" />
              <span>Unlock Premium Email & Invoice Tools (Locked)</span>
            </button>
            <span className="text-xs text-neutral-500">
              Requires developer entitlement activation after plan payment.
            </span>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-2xl bg-[#FFF1F6]/70 border border-[#D4145A]/15 p-6">
          <h3 className="text-sm font-bold text-[#111111] mb-3 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#D4145A]" />
            <span>Key Benefits</span>
          </h3>
          <ul className="space-y-2.5 text-xs text-neutral-700">
            {current.benefits.map((b) => (
              <li key={b} className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#D4145A] shrink-0" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* What's Included Grid + Illustrative Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-black/8 p-6">
          <h3 className="text-sm font-bold text-[#111111] mb-4 flex items-center gap-2">
            <Gift className="w-4 h-4 text-[#D4145A]" />
            <span>What&apos;s Included (Locked Modules)</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {EMAIL_AUTOMATION_TABS.slice(1).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className="relative p-3.5 rounded-xl border border-black/8 hover:border-[#D4145A]/40 text-center bg-white transition-colors"
                >
                  <Lock className="w-3.5 h-3.5 text-[#D4145A] absolute top-2.5 right-2.5" />
                  <Icon className="w-5 h-5 text-[#D4145A] mx-auto mb-2" />
                  <div className="text-[11px] font-semibold text-[#111111] leading-snug">
                    {item.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Illustrative Design Preview (Explicitly marked illustrative — NOT real transaction data) */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-black/8 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#D4145A] text-white">
              Email Preview
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
              Illustrative Sample Only
            </span>
          </div>

          <div className="rounded-xl border border-black/10 p-5 text-center space-y-3 bg-[#FAFAFA]">
            <img
              src="/assets/aistudio/image_55b8d6d3.png"
              alt="CBJ Crest"
              className="w-14 h-14 rounded-full mx-auto border border-black/10 bg-white"
            />
            <div className="text-sm font-bold text-[#D4145A]">Thank you for your order!</div>
            <p className="text-xs text-neutral-600">
              Sample transactional email layout showing how order confirmation messages appear
              once Email & Automation is unlocked. PDF invoices are already free and unlocked under
              Invoices &amp; PDF.
            </p>
            <button
              type="button"
              disabled
              className="px-4 py-2 rounded-lg bg-[#D4145A]/50 text-white text-xs font-semibold cursor-not-allowed"
            >
              View Order Details (Preview)
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Notice */}
      <div className="rounded-xl bg-[#FFF1F6] border border-[#D4145A]/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          <Lock className="w-5 h-5 text-[#D4145A] shrink-0" />
          <div>
            <strong className="text-[#111111]">This is a locked premium feature.</strong>{' '}
            <span className="text-neutral-600">
              Contact your website developer (Emmanuel Kenny | StaySafelite) to activate this
              entitlement after payment.
            </span>
          </div>
        </div>
        <button
          type="button"
          disabled
          className="px-4 py-2 rounded-lg bg-[#D4145A]/50 text-white text-xs font-semibold cursor-not-allowed whitespace-nowrap"
        >
          Upgrade Required
        </button>
      </div>
    </div>
  );
}

export function GenericLockedPremiumView({
  entitlement,
}: {
  entitlement: PremiumEntitlement;
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-full bg-[#FFF1F6] flex items-center justify-center">
          <Lock className="w-5 h-5 text-[#D4145A]" />
        </div>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-[#111111]">{entitlement.module_name}</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#D4145A] text-white text-[11px] font-semibold">
              <Lock className="w-3 h-3" />
              <span>PREMIUM</span>
            </span>
          </div>
          <p className="text-xs text-neutral-500 mt-0.5">
            Premium Features / {entitlement.module_name}
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-gradient-to-br from-[#FFF1F6] via-white to-[#FFF1F6]/40 border border-[#D4145A]/15 p-8 space-y-5">
        <h2 className="font-editorial text-2xl font-bold text-[#111111]">
          {entitlement.module_name}
        </h2>
        <p className="text-sm text-neutral-700 max-w-2xl leading-relaxed">
          {entitlement.description}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="bg-white rounded-xl border border-black/8 p-4">
            <div className="text-xs font-bold text-[#111111] mb-1">Entitlement Status</div>
            <div className="text-xs text-[#D4145A] font-semibold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>Locked Until Client Payment</span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-black/8 p-4">
            <div className="text-xs font-bold text-[#111111] mb-1">Activation Control</div>
            <div className="text-xs text-neutral-600">Developer-controlled server entitlement</div>
          </div>
          <div className="bg-white rounded-xl border border-black/8 p-4">
            <div className="text-xs font-bold text-[#111111] mb-1">Store Impact</div>
            <div className="text-xs text-neutral-600">Safely inactive until provisioned</div>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4145A]/50 text-white text-xs font-semibold cursor-not-allowed"
          >
            <Lock className="w-4 h-4" />
            <span>Activate {entitlement.module_name} (Locked)</span>
          </button>
          <span className="text-xs text-neutral-500">
            This module cannot be enabled from the browser without a developer entitlement key.
          </span>
        </div>
      </div>
    </div>
  );
}
