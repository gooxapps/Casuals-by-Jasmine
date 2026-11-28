import React from 'react';
import { MessageCircle } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useStore } from '../context/StoreContext';

export function WhatsAppFloat() {
  const { storefront } = useStore();
  const location = useLocation();

  if (location.pathname.startsWith('/admin') || location.pathname === '/checkout') {
    return null;
  }

  const rawNumber = storefront.settings?.whatsapp_number || '';
  const digits = rawNumber.replace(/\D/g, '');
  if (!digits) return null;

  const intro =
    storefront.settings?.whatsapp_intro_message ||
    'Hello Casuals by Jasmine! I would like to inquire about an outfit.';
  const href = `https://wa.me/${digits}?text=${encodeURIComponent(intro)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with Casuals by Jasmine on WhatsApp"
      className="fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-30 flex items-center gap-2 px-4 py-3 rounded-full bg-[#D4145A] hover:bg-[#B0104A] text-white shadow-lg transition-transform hover:scale-105"
    >
      <MessageCircle className="w-5 h-5" />
      <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">
        Order on WhatsApp
      </span>
    </a>
  );
}
