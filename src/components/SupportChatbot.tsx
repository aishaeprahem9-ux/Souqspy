import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X, ExternalLink, Headphones } from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { notifyOwnerWhatsApp } from '../services/apiClient';
import { OWNER_WHATSAPP_INTL } from '../utils/paymentVerification';
import { generateSupportBotReply } from '../utils/supportBot';
import type { CurrencyCode, PlanRecord } from '../utils/pricing';
import type { Language, PaymentMethodDoc, UserProfile } from '../types';

interface SupportChatbotProps {
  lang: Language;
  currency: CurrencyCode;
  plans: PlanRecord[];
  paymentMethods: PaymentMethodDoc[];
  user: UserProfile | null;
}

interface ChatMessageItem {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  whatsappUrl?: string;
}

export const SupportChatbot: React.FC<SupportChatbotProps> = ({
  lang,
  currency,
  plans,
  paymentMethods,
  user,
}) => {
  const isRtl = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>(() => [
    {
      id: 'welcome',
      sender: 'bot',
      text:
        lang === 'ar'
          ? 'أهلاً بك في خدمة عملاء SouqSpy! اسألني عن الأسعار، الباقات، طريقة الدفع، إزاي تلاقي إعلان، أو إزاي تقارن إعلانك.'
          : 'Welcome to SouqSpy Support! Ask about pricing, plans, payment methods, finding ads, or comparing your ad.',
    },
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  const quickQuestions = isRtl
    ? [
        'الأسعار',
        'الباقات',
        'طريقة الدفع',
        'إزاي ألاقي إعلان',
        'إزاي أقارن إعلاني',
      ]
    : ['Prices', 'Plans', 'Payment methods', 'Find ads', 'Compare my ad'];

  const handleSend = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessageItem = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const nowIso = new Date().toISOString();
      const result = generateSupportBotReply({
        message: trimmed,
        lang,
        currency,
        plans,
        paymentMethods,
        userName: user?.name || (isRtl ? 'زائر الموقع' : 'Website Visitor'),
        userId: user?.user_id || (isRtl ? 'غير مسجل بعد' : 'Not signed in'),
        userPlan: user?.plan || 'NONE',
        nowIso,
      });

      let finalWaUrl = result.whatsappUrl;

      if (result.escalateToOwner) {
        if (user && auth.currentUser && auth.currentUser.uid === user.uid) {
          try {
            await addDoc(collection(db, 'support_tickets'), {
              uid: user.uid,
              user_id: (user.user_id || 'SOUQ-USER').slice(0, 32),
              user_name: (user.name || 'User').slice(0, 120),
              ...(user.gmail ? { user_gmail: user.gmail.slice(0, 200) } : {}),
              plan: (user.plan || 'NONE').slice(0, 20),
              message: trimmed.slice(0, 1000),
              escalated_to_owner: true,
              owner_whatsapp: OWNER_WHATSAPP_INTL,
              created_at_iso: nowIso,
              created_at: serverTimestamp(),
            });
          } catch {
            // Non-blocking: WhatsApp alert still executes
          }
        }

        try {
          const waRes = await notifyOwnerWhatsApp({
            type: 'complaint',
            message: result.whatsappMessage || trimmed,
            metadata: {
              uid: user?.uid || null,
              user_id: user?.user_id || null,
              user_name: user?.name || 'زائر',
              plan: user?.plan || 'NONE',
              complaint: trimmed,
              created_at_iso: nowIso,
            },
          });
          if (waRes.waUrl) {
            finalWaUrl = waRes.waUrl;
          }
        } catch {
          // Fallback to locally generated wa.me link
        }
      }

      const botMsg: ChatMessageItem = {
        id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sender: 'bot',
        text: result.reply,
        whatsappUrl: result.escalateToOwner ? finalWaUrl : undefined,
      };
      setMessages((prev) => [...prev, botMsg]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleSend(input);
  };

  return (
    <div
      className={`fixed bottom-5 ${isRtl ? 'left-5' : 'right-5'} z-50 flex flex-col ${
        isRtl ? 'items-start' : 'items-end'
      }`}
    >
      {open && (
        <div
          data-testid="support-chatbot-drawer"
          className="mb-3 w-[calc(100vw-2.5rem)] max-w-sm bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden flex flex-col"
          style={{ maxHeight: '72vh' }}
        >
          {/* Header */}
          <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-emerald-400" />
              <div>
                <div className="text-sm font-bold leading-tight">
                  {isRtl ? 'خدمة عملاء SouqSpy' : 'SouqSpy Support'}
                </div>
                <div className="text-[11px] text-slate-300">
                  {isRtl ? 'رد فوري وتحويل مباشر للمالك للشكاوى' : 'Instant answers & owner escalation'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={isRtl ? 'إغلاق المحادثة' : 'Close chat'}
              className="p-1 text-slate-300 hover:text-white rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50 min-h-[220px] max-h-[340px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-line ${
                    msg.sender === 'user'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  {msg.text}
                </div>
                {msg.whatsappUrl && (
                  <a
                    href={msg.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                  >
                    <span>{isRtl ? 'إرسال مباشر على واتساب المالك' : 'Send on Owner WhatsApp'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ))}
            <div ref={listEndRef} />
          </div>

          {/* Quick Questions */}
          <div className="px-3 py-2 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
            {quickQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void handleSend(q)}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2">
            <input
              data-testid="support-chatbot-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isRtl ? 'اكتب سؤالك أو مشكلتك...' : 'Ask a question or report an issue...'}
              className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              data-testid="support-chatbot-send"
              type="submit"
              disabled={sending || !input.trim()}
              aria-label={isRtl ? 'إرسال' : 'Send'}
              className="p-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      <button
        data-testid="support-chatbot-toggle"
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 px-4 py-3 bg-slate-900 text-white text-sm font-bold rounded-xl shadow-lg hover:bg-slate-800 transition-colors"
      >
        <MessageSquare className="w-4 h-4 text-emerald-400" />
        <span>{isRtl ? 'خدمة العملاء' : 'Support Chat'}</span>
      </button>
    </div>
  );
};
