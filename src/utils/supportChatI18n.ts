import type { Language } from '../types';

export interface SupportChatUiCopy {
  buttonLabel: string;
  headerTitle: string;
  headerSubtitle: string;
  closeChatAria: string;
  welcome: string;
  quickQuestions: string[];
  placeholder: string;
  sendAria: string;
  sendWhatsapp: string;
  visitorLabel: string;
  notSignedInLabel: string;
}

const SUPPORT_CHAT_I18N: Record<Language, SupportChatUiCopy> = {
  ar: {
    buttonLabel: 'خدمة العملاء',
    headerTitle: 'خدمة عملاء SouqSpy',
    headerSubtitle: 'رد فوري وتحويل مباشر للمالك للشكاوى',
    closeChatAria: 'إغلاق المحادثة',
    welcome:
      'أهلاً بك في خدمة عملاء SouqSpy! اسألني عن الأسعار، الباقات، طريقة الدفع، إزاي تلاقي إعلان، أو إزاي تقارن إعلانك.',
    quickQuestions: ['الأسعار', 'الباقات', 'طريقة الدفع', 'إزاي ألاقي إعلان', 'إزاي أقارن إعلاني'],
    placeholder: 'اكتب سؤالك أو مشكلتك...',
    sendAria: 'إرسال',
    sendWhatsapp: 'إرسال مباشر على واتساب المالك',
    visitorLabel: 'زائر الموقع',
    notSignedInLabel: 'غير مسجل بعد',
  },
  en: {
    buttonLabel: 'Support Chat',
    headerTitle: 'SouqSpy Support',
    headerSubtitle: 'Instant answers & owner escalation',
    closeChatAria: 'Close chat',
    welcome:
      'Welcome to SouqSpy Support! Ask about pricing, plans, payment methods, finding ads, or comparing your ad.',
    quickQuestions: ['Prices', 'Plans', 'Payment methods', 'Find ads', 'Compare my ad'],
    placeholder: 'Ask a question or report an issue...',
    sendAria: 'Send',
    sendWhatsapp: 'Send on Owner WhatsApp',
    visitorLabel: 'Website Visitor',
    notSignedInLabel: 'Not signed in',
  },
  fr: {
    buttonLabel: 'Support Client',
    headerTitle: 'Support SouqSpy',
    headerSubtitle: 'Réponses instantanées et assistance directe',
    closeChatAria: 'Fermer le chat',
    welcome:
      'Bienvenue sur le support SouqSpy ! Posez vos questions sur les tarifs, forfaits, paiements ou annonces.',
    quickQuestions: ['Tarifs', 'Forfaits', 'Paiement', 'Trouver des pubs', 'Comparer ma pub'],
    placeholder: 'Posez votre question...',
    sendAria: 'Envoyer',
    sendWhatsapp: 'Envoyer sur WhatsApp',
    visitorLabel: 'Visiteur du site',
    notSignedInLabel: 'Non connecté',
  },
  es: {
    buttonLabel: 'Chat de Soporte',
    headerTitle: 'Soporte SouqSpy',
    headerSubtitle: 'Respuestas al instante y contacto directo',
    closeChatAria: 'Cerrar chat',
    welcome:
      '¡Bienvenido al soporte de SouqSpy! Pregunta sobre precios, planes, pagos o búsqueda de anuncios.',
    quickQuestions: ['Precios', 'Planes', 'Métodos de pago', 'Buscar anuncios', 'Comparar anuncio'],
    placeholder: 'Escribe tu pregunta o problema...',
    sendAria: 'Enviar',
    sendWhatsapp: 'Enviar por WhatsApp',
    visitorLabel: 'Visitante',
    notSignedInLabel: 'Sin sesión',
  },
  pt: {
    buttonLabel: 'Chat de Suporte',
    headerTitle: 'Suporte SouqSpy',
    headerSubtitle: 'Respostas imediatas e atendimento direto',
    closeChatAria: 'Fechar chat',
    welcome:
      'Bem-vindo ao suporte SouqSpy! Pergunte sobre preços, planos, pagamentos ou anúncios.',
    quickQuestions: ['Preços', 'Planos', 'Pagamento', 'Buscar anúncios', 'Comparar anúncio'],
    placeholder: 'Digite sua dúvida...',
    sendAria: 'Enviar',
    sendWhatsapp: 'Enviar no WhatsApp',
    visitorLabel: 'Visitante',
    notSignedInLabel: 'Não conectado',
  },
  tr: {
    buttonLabel: 'Canlı Destek',
    headerTitle: 'SouqSpy Destek',
    headerSubtitle: 'Anında yanıt ve doğrudan destek',
    closeChatAria: 'Sohbeti kapat',
    welcome:
      'SouqSpy Destek hattına hoş geldiniz! Fiyatlar, planlar, ödeme yöntemleri veya reklam arama hakkında sorun.',
    quickQuestions: ['Fiyatlar', 'Planlar', 'Ödeme', 'Reklam bul', 'Reklam karşılaştır'],
    placeholder: 'Sorunuzu yazın...',
    sendAria: 'Gönder',
    sendWhatsapp: 'WhatsApp ile Gönder',
    visitorLabel: 'Ziyaretçi',
    notSignedInLabel: 'Giriş yapılmadı',
  },
  de: {
    buttonLabel: 'Support-Chat',
    headerTitle: 'SouqSpy Support',
    headerSubtitle: 'Sofortige Antworten & direkter Kontakt',
    closeChatAria: 'Chat schließen',
    welcome:
      'Willkommen beim SouqSpy Support! Fragen Sie zu Preisen, Tarifen, Zahlungen oder Anzeigen.',
    quickQuestions: ['Preise', 'Tarife', 'Zahlung', 'Anzeigen finden', 'Anzeige vergleichen'],
    placeholder: 'Frage eingeben...',
    sendAria: 'Senden',
    sendWhatsapp: 'Über WhatsApp senden',
    visitorLabel: 'Besucher',
    notSignedInLabel: 'Nicht angemeldet',
  },
  it: {
    buttonLabel: 'Assistenza Chat',
    headerTitle: 'Supporto SouqSpy',
    headerSubtitle: 'Risposte rapide e contatto diretto',
    closeChatAria: 'Chiudi chat',
    welcome:
      'Benvenuto nel supporto SouqSpy! Chiedi informazioni su prezzi, piani, pagamenti o annunci.',
    quickQuestions: ['Prezzi', 'Piani', 'Pagamenti', 'Trova annunci', 'Confronta annuncio'],
    placeholder: 'Scrivi una domanda...',
    sendAria: 'Invia',
    sendWhatsapp: 'Invia su WhatsApp',
    visitorLabel: 'Visitatore',
    notSignedInLabel: 'Non connesso',
  },
  nl: {
    buttonLabel: 'Supportchat',
    headerTitle: 'SouqSpy Support',
    headerSubtitle: 'Direct antwoord & persoonlijke hulp',
    closeChatAria: 'Sluit chat',
    welcome:
      'Welkom bij SouqSpy Support! Stel vragen over prijzen, pakketten, betalingen of advertenties.',
    quickQuestions: ['Prijzen', 'Pakketten', 'Betaling', 'Zoek ads', 'Vergelijk ad'],
    placeholder: 'Stel uw vraag...',
    sendAria: 'Verzenden',
    sendWhatsapp: 'Stuur via WhatsApp',
    visitorLabel: 'Bezoeker',
    notSignedInLabel: 'Niet ingelogd',
  },
  pl: {
    buttonLabel: 'Czat Wsparcia',
    headerTitle: 'Wsparcie SouqSpy',
    headerSubtitle: 'Szybkie odpowiedzi i kontakt bezpośredni',
    closeChatAria: 'Zamknij czat',
    welcome:
      'Witamy w pomocy SouqSpy! Zapytaj o ceny, plany, płatności lub wyszukiwanie reklam.',
    quickQuestions: ['Ceny', 'Plany', 'Płatności', 'Znajdź reklamy', 'Porównaj reklamę'],
    placeholder: 'Wpisz pytanie...',
    sendAria: 'Wyślij',
    sendWhatsapp: 'Wyślij przez WhatsApp',
    visitorLabel: 'Gość',
    notSignedInLabel: 'Niezalogowany',
  },
  ru: {
    buttonLabel: 'Чат поддержки',
    headerTitle: 'Поддержка SouqSpy',
    headerSubtitle: 'Мгновенные ответы и связь с владельцем',
    closeChatAria: 'Закрыть чат',
    welcome:
      'Добро пожаловать в поддержку SouqSpy! Спросите о ценах, тарифах, оплате или поиске рекламы.',
    quickQuestions: ['Цены', 'Тарифы', 'Способы оплаты', 'Найти рекламу', 'Сравнить рекламу'],
    placeholder: 'Введите вопрос или проблему...',
    sendAria: 'Отправить',
    sendWhatsapp: 'Отправить в WhatsApp',
    visitorLabel: 'Посетитель',
    notSignedInLabel: 'Не выполнен вход',
  },
  hi: {
    buttonLabel: 'सहायता चैट',
    headerTitle: 'SouqSpy सहायता',
    headerSubtitle: 'तुरंत उत्तर और सीधा सहयोग',
    closeChatAria: 'चैट बंद करें',
    welcome:
      'SouqSpy सहायता में आपका स्वागत है! कीमतें, प्लान, भुगतान या विज्ञापन खोजने के बारे में पूछें।',
    quickQuestions: ['कीमतें', 'प्लान', 'भुगतान विधियाँ', 'विज्ञापन खोजें', 'तुलना करें'],
    placeholder: 'अपना प्रश्न लिखें...',
    sendAria: 'भेजें',
    sendWhatsapp: 'WhatsApp पर भेजें',
    visitorLabel: 'आगंतुक',
    notSignedInLabel: 'साइन इन नहीं',
  },
  bn: {
    buttonLabel: 'সহায়তা চ্যাট',
    headerTitle: 'SouqSpy সহায়তা',
    headerSubtitle: 'তাৎক্ষণিক উত্তর ও সরাসরি সহায়তা',
    closeChatAria: 'চ্যাট বন্ধ করুন',
    welcome:
      'SouqSpy সহায়তায় স্বাগতম! মূল্য, প্ল্যান, পেমেন্ট বা বিজ্ঞাপন খোঁজা সম্পর্কে জিজ্ঞাসা করুন।',
    quickQuestions: ['মূল্য', 'প্ল্যান', 'পেমেন্ট পদ্ধতি', 'বিজ্ঞাপন খুঁজুন', 'তুলনা করুন'],
    placeholder: 'আপনার প্রশ্ন লিখুন...',
    sendAria: 'পাঠান',
    sendWhatsapp: 'WhatsApp-এ পাঠান',
    visitorLabel: 'ভিজিটর',
    notSignedInLabel: 'সাইন ইন করা নেই',
  },
  id: {
    buttonLabel: 'Chat Bantuan',
    headerTitle: 'Dukungan SouqSpy',
    headerSubtitle: 'Jawaban instan & bantuan langsung',
    closeChatAria: 'Tutup chat',
    welcome:
      'Selamat datang di Dukungan SouqSpy! Tanyakan tentang harga, paket, pembayaran, atau cara mencari iklan.',
    quickQuestions: ['Harga', 'Paket', 'Metode pembayaran', 'Cari iklan', 'Bandingkan iklan'],
    placeholder: 'Tulis pertanyaan Anda...',
    sendAria: 'Kirim',
    sendWhatsapp: 'Kirim via WhatsApp',
    visitorLabel: 'Pengunjung',
    notSignedInLabel: 'Belum masuk',
  },
  vi: {
    buttonLabel: 'Chat Hỗ Trợ',
    headerTitle: 'Hỗ trợ SouqSpy',
    headerSubtitle: 'Trả lời tức thì & hỗ trợ trực tiếp',
    closeChatAria: 'Đóng chat',
    welcome:
      'Chào mừng bạn đến với Hỗ trợ SouqSpy! Hãy hỏi về giá, gói, thanh toán hoặc cách tìm quảng cáo.',
    quickQuestions: ['Bảng giá', 'Các gói', 'Thanh toán', 'Tìm quảng cáo', 'So sánh quảng cáo'],
    placeholder: 'Nhập câu hỏi của bạn...',
    sendAria: 'Gửi',
    sendWhatsapp: 'Gửi qua WhatsApp',
    visitorLabel: 'Khách',
    notSignedInLabel: 'Chưa đăng nhập',
  },
  th: {
    buttonLabel: 'แชทช่วยเหลือ',
    headerTitle: 'ฝ่ายสนับสนุน SouqSpy',
    headerSubtitle: 'คำตอบทันทีและติดต่อเจ้าของโดยตรง',
    closeChatAria: 'ปิดแชท',
    welcome:
      'ยินดีต้อนรับสู่ฝ่ายสนับสนุน SouqSpy! สอบถามเกี่ยวกับราคา แพ็กเกจ การชำระเงิน หรือการค้นหาโฆษณาได้เลย',
    quickQuestions: ['ราคา', 'แพ็กเกจ', 'วิธีชำระเงิน', 'ค้นหาโฆษณา', 'เปรียบเทียบโฆษณา'],
    placeholder: 'พิมพ์คำถามของคุณ...',
    sendAria: 'ส่ง',
    sendWhatsapp: 'ส่งทาง WhatsApp',
    visitorLabel: 'ผู้เยี่ยมชม',
    notSignedInLabel: 'ยังไม่ได้เข้าสู่ระบบ',
  },
  ja: {
    buttonLabel: 'サポートチャット',
    headerTitle: 'SouqSpy サポート',
    headerSubtitle: '即時回答・直接サポート対応',
    closeChatAria: 'チャットを閉じる',
    welcome:
      'SouqSpy サポートへようこそ！料金、プラン、お支払い方法、広告検索についてお気軽にご質問ください。',
    quickQuestions: ['料金', 'プラン', '支払い方法', '広告を探す', '広告を比較'],
    placeholder: '質問を入力してください...',
    sendAria: '送信',
    sendWhatsapp: 'WhatsAppで送信',
    visitorLabel: 'ゲスト',
    notSignedInLabel: '未ログイン',
  },
  ko: {
    buttonLabel: '고객 지원 채팅',
    headerTitle: 'SouqSpy 고객 지원',
    headerSubtitle: '즉시 답변 및 직접 지원 연결',
    closeChatAria: '채팅 닫기',
    welcome:
      'SouqSpy 고객 지원에 오신 것을 환영합니다! 요금제, 결제 방법, 광고 검색 및 비교에 대해 문의하세요.',
    quickQuestions: ['가격', '요금제', '결제 방법', '광고 찾기', '광고 비교'],
    placeholder: '질문이나 문의 내용을 입력하세요...',
    sendAria: '전송',
    sendWhatsapp: 'WhatsApp으로 보내기',
    visitorLabel: '방문자',
    notSignedInLabel: '로그인 안 됨',
  },
  zh: {
    buttonLabel: '在线客服',
    headerTitle: 'SouqSpy 客服支持',
    headerSubtitle: '即时回复与专员直连',
    closeChatAria: '关闭对话',
    welcome:
      '欢迎来到 SouqSpy 客服中心！请咨询价格、套餐、付款方式、查找广告或对比广告。',
    quickQuestions: ['价格', '套餐方案', '付款方式', '查找广告', '对比我的广告'],
    placeholder: '输入您的问题或反馈...',
    sendAria: '发送',
    sendWhatsapp: '通过 WhatsApp 发送',
    visitorLabel: '访客',
    notSignedInLabel: '未登录',
  },
  ur: {
    buttonLabel: 'سپورٹ چیٹ',
    headerTitle: 'SouqSpy سپورٹ',
    headerSubtitle: 'فوری جواب اور براہِ راست رہنمائی',
    closeChatAria: 'چیٹ بند کریں',
    welcome:
      'SouqSpy سپورٹ میں خوش آمدید! قیمتوں، پلانز، ادائیگی کے طریقوں یا اشتہارات تلاش کرنے کے بارے میں پوچھیں۔',
    quickQuestions: ['قیمتیں', 'پلانز', 'ادائیگی کا طریقہ', 'اشتہار تلاش کریں', 'اشتہار کا موازنہ'],
    placeholder: 'اپنا سوال یا مسئلہ لکھیں...',
    sendAria: 'بھیجیں',
    sendWhatsapp: 'WhatsApp پر بھیجیں',
    visitorLabel: 'وزٹر',
    notSignedInLabel: 'لاگ ان نہیں',
  },
  fa: {
    buttonLabel: 'چت پشتیبانی',
    headerTitle: 'پشتیبانی SouqSpy',
    headerSubtitle: 'پاسخ فوری و ارتباط مستقیم',
    closeChatAria: 'بستن گفتگو',
    welcome:
      'به پشتیبانی SouqSpy خوش آمدید! درباره قیمت‌ها، پلن‌ها، روش‌های پرداخت یا یافتن تبلیغات بپرسید.',
    quickQuestions: ['قیمت‌ها', 'پلن‌ها', 'روش پرداخت', 'یافتن تبلیغ', 'مقایسه تبلیغ'],
    placeholder: 'سوال یا مشکل خود را بنویسید...',
    sendAria: 'ارسال',
    sendWhatsapp: 'ارسال در واتساپ',
    visitorLabel: 'بازدیدکننده',
    notSignedInLabel: 'وارد نشده',
  },
  sw: {
    buttonLabel: 'Mazungumzo ya Msaada',
    headerTitle: 'Msaada wa SouqSpy',
    headerSubtitle: 'Majibu ya papo hapo na msaada wa moja kwa moja',
    closeChatAria: 'Funga mazungumzo',
    welcome:
      'Karibu kwenye Msaada wa SouqSpy! Uliza kuhusu bei, mipango, njia za malipo, au kutafuta matangazo.',
    quickQuestions: ['Bei', 'Mipango', 'Njia za malipo', 'Tafuta matangazo', 'Linganisha tangazo'],
    placeholder: 'Andika swali au tatizo lako...',
    sendAria: 'Tuma',
    sendWhatsapp: 'Tuma kupitia WhatsApp',
    visitorLabel: 'Mgeni',
    notSignedInLabel: 'Hujaingia',
  },
};

export function getSupportChatUiCopy(lang: Language): SupportChatUiCopy {
  return SUPPORT_CHAT_I18N[lang] || SUPPORT_CHAT_I18N.en;
}
