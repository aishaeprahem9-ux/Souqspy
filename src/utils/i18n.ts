import ar from '../locales/ar.json';
import en from '../locales/en.json';
import fr from '../locales/fr.json';
import es from '../locales/es.json';
import pt from '../locales/pt.json';
import tr from '../locales/tr.json';
import de from '../locales/de.json';
import it from '../locales/it.json';
import nl from '../locales/nl.json';
import pl from '../locales/pl.json';
import ru from '../locales/ru.json';
import hi from '../locales/hi.json';
import bn from '../locales/bn.json';
import id from '../locales/id.json';
import vi from '../locales/vi.json';
import th from '../locales/th.json';
import ja from '../locales/ja.json';
import ko from '../locales/ko.json';
import zh from '../locales/zh.json';
import ur from '../locales/ur.json';
import fa from '../locales/fa.json';
import sw from '../locales/sw.json';
import type { Language } from '../types';

export type LocaleDict = typeof ar;

export const LOCALE_STORAGE_KEY = 'souqspy_lang';

export const LOCALES: Record<Language, LocaleDict> = {
  ar,
  en,
  fr,
  es,
  pt,
  tr,
  de,
  it,
  nl,
  pl,
  ru,
  hi,
  bn,
  id,
  vi,
  th,
  ja,
  ko,
  zh,
  ur,
  fa,
  sw,
};

export interface LanguageOption {
  code: Language;
  flag: string;
  label: string;
  nativeName: string;
  englishName: string;
  dir: 'rtl' | 'ltr';
  fontFamily: string;
  variants: ReadonlyArray<{ id: string; label: string }>;
}

export const LANGUAGE_OPTIONS: ReadonlyArray<LanguageOption> = [
  {
    code: 'ar',
    flag: '🇪🇬',
    label: 'عربي',
    nativeName: 'العربية',
    englishName: 'Arabic',
    dir: 'rtl',
    fontFamily: "'Cairo', system-ui, sans-serif",
    variants: [
      { id: 'egyptian', label: 'مصري (Egyptian)' },
      { id: 'gulf', label: 'خليجي (Gulf)' },
      { id: 'moroccan', label: 'مغربي (Moroccan)' },
      { id: 'levantine', label: 'شامي (Levantine)' },
      { id: 'msa', label: 'فصحى (Formal)' },
    ],
  },
  {
    code: 'en',
    flag: '🇺🇸',
    label: 'EN',
    nativeName: 'English',
    englishName: 'English',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [
      { id: 'en-US', label: 'English (US)' },
      { id: 'en-GB', label: 'English (UK)' },
    ],
  },
  {
    code: 'fr',
    flag: '🇫🇷',
    label: 'FR',
    nativeName: 'Français',
    englishName: 'French',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [
      { id: 'fr-FR', label: 'Français (FR)' },
      { id: 'fr-CA', label: 'Français (CA)' },
    ],
  },
  {
    code: 'es',
    flag: '🇪🇸',
    label: 'ES',
    nativeName: 'Español',
    englishName: 'Spanish',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [
      { id: 'es-ES', label: 'Español (ES)' },
      { id: 'es-MX', label: 'Español (MX)' },
    ],
  },
  {
    code: 'pt',
    flag: '🇧🇷',
    label: 'PT',
    nativeName: 'Português',
    englishName: 'Portuguese',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [
      { id: 'pt-BR', label: 'Português (BR)' },
      { id: 'pt-PT', label: 'Português (PT)' },
    ],
  },
  {
    code: 'tr',
    flag: '🇹🇷',
    label: 'TR',
    nativeName: 'Türkçe',
    englishName: 'Turkish',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'tr-TR', label: 'Türkçe (Formal)' }],
  },
  {
    code: 'de',
    flag: '🇩🇪',
    label: 'DE',
    nativeName: 'Deutsch',
    englishName: 'German',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [
      { id: 'de-DE', label: 'Deutsch (DE)' },
      { id: 'de-AT', label: 'Deutsch (AT/CH)' },
    ],
  },
  {
    code: 'it',
    flag: '🇮🇹',
    label: 'IT',
    nativeName: 'Italiano',
    englishName: 'Italian',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'it-IT', label: 'Italiano (Standard)' }],
  },
  {
    code: 'nl',
    flag: '🇳🇱',
    label: 'NL',
    nativeName: 'Nederlands',
    englishName: 'Dutch',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'nl-NL', label: 'Nederlands (NL)' }],
  },
  {
    code: 'pl',
    flag: '🇵🇱',
    label: 'PL',
    nativeName: 'Polski',
    englishName: 'Polish',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'pl-PL', label: 'Polski (Standard)' }],
  },
  {
    code: 'ru',
    flag: '🇷🇺',
    label: 'RU',
    nativeName: 'Русский',
    englishName: 'Russian',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'ru-RU', label: 'Русский (Стандарт)' }],
  },
  {
    code: 'hi',
    flag: '🇮🇳',
    label: 'HI',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'hi-IN', label: 'हिन्दी (Standard)' }],
  },
  {
    code: 'bn',
    flag: '🇧🇩',
    label: 'BN',
    nativeName: 'বাংলা',
    englishName: 'Bengali',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'bn-BD', label: 'বাংলা (Standard)' }],
  },
  {
    code: 'id',
    flag: '🇮🇩',
    label: 'ID',
    nativeName: 'Bahasa Indonesia',
    englishName: 'Indonesian',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'id-ID', label: 'Indonesia (Formal)' }],
  },
  {
    code: 'vi',
    flag: '🇻🇳',
    label: 'VI',
    nativeName: 'Tiếng Việt',
    englishName: 'Vietnamese',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'vi-VN', label: 'Tiếng Việt (Standard)' }],
  },
  {
    code: 'th',
    flag: '🇹🇭',
    label: 'TH',
    nativeName: 'ไทย',
    englishName: 'Thai',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'th-TH', label: 'ไทย (Standard)' }],
  },
  {
    code: 'ja',
    flag: '🇯🇵',
    label: 'JA',
    nativeName: '日本語',
    englishName: 'Japanese',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'ja-JP', label: '日本語 (標準)' }],
  },
  {
    code: 'ko',
    flag: '🇰🇷',
    label: 'KO',
    nativeName: '한국어',
    englishName: 'Korean',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'ko-KR', label: '한국어 (표준)' }],
  },
  {
    code: 'zh',
    flag: '🇨🇳',
    label: 'ZH',
    nativeName: '中文',
    englishName: 'Chinese',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [
      { id: 'zh-CN', label: '简体中文 (CN)' },
      { id: 'zh-TW', label: '繁體中文 (TW)' },
    ],
  },
  {
    code: 'ur',
    flag: '🇵🇰',
    label: 'UR',
    nativeName: 'اردو',
    englishName: 'Urdu',
    dir: 'rtl',
    fontFamily: "'Cairo', system-ui, sans-serif",
    variants: [{ id: 'ur-PK', label: 'اردو (معیاری)' }],
  },
  {
    code: 'fa',
    flag: '🇮🇷',
    label: 'FA',
    nativeName: 'فارسی',
    englishName: 'Persian',
    dir: 'rtl',
    fontFamily: "'Cairo', system-ui, sans-serif",
    variants: [{ id: 'fa-IR', label: 'فارسی (معیار)' }],
  },
  {
    code: 'sw',
    flag: '🇰🇪',
    label: 'SW',
    nativeName: 'Kiswahili',
    englishName: 'Swahili',
    dir: 'ltr',
    fontFamily: "'Inter', system-ui, sans-serif",
    variants: [{ id: 'sw-KE', label: 'Kiswahili (Standard)' }],
  },
];

export function isSupportedLanguage(value: unknown): value is Language {
  return typeof value === 'string' && value in LOCALES;
}

export function getLocale(lang: Language): LocaleDict {
  return LOCALES[lang] || LOCALES.ar;
}

export function getLanguageMeta(lang: Language): LanguageOption {
  return LANGUAGE_OPTIONS.find((opt) => opt.code === lang) || LANGUAGE_OPTIONS[0];
}

export function getLanguageEnglishName(lang: Language): string {
  return getLanguageMeta(lang).englishName;
}

export function readSavedLanguage(): Language {
  try {
    if (typeof window === 'undefined') return 'ar';
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isSupportedLanguage(saved)) return saved;
    const browserLangs =
      typeof navigator !== 'undefined'
        ? [navigator.language, ...(navigator.languages || [])].filter(Boolean)
        : [];
    for (const raw of browserLangs) {
      const code = raw.toLowerCase().slice(0, 2);
      if (isSupportedLanguage(code)) return code;
    }
  } catch {
    // ignore storage errors
  }
  return 'ar';
}

export function saveLanguage(lang: Language): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, lang);
    }
  } catch {
    // ignore storage errors
  }
}

export function applyLanguageToDocument(lang: Language): void {
  if (typeof document === 'undefined') return;
  const meta = getLanguageMeta(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = meta.dir;
  document.documentElement.style.fontFamily = meta.fontFamily;
}

export interface LandingTextEntry {
  goToDashboard: string;
  goToAdmin: string;
  loading: string;
  signInGoogle: string;
  navFeatures: string;
  navAbout: string;
  navHow: string;
  navPricing: string;
  countryLabel: string;
  noFreeNotice: string;
  currencyLabel: string;
  subscribeWhatsapp: string;
}

const DEFAULT_EN_TEXT: LandingTextEntry = {
  goToDashboard: 'Open Dashboard',
  goToAdmin: 'Admin Panel',
  loading: 'Loading...',
  signInGoogle: 'Sign in with Google',
  navFeatures: 'Features & Tools',
  navAbout: 'About',
  navHow: 'How It Works',
  navPricing: 'Pricing',
  countryLabel: 'Country',
  noFreeNotice: '100% real updated ads data — zero fake data',
  currencyLabel: 'Currency',
  subscribeWhatsapp: 'Subscribe via WhatsApp',
};

export const TEXT_MAP: Record<Language, LandingTextEntry> = {
  ar: {
    goToDashboard: 'دخول لوحة التحكم',
    goToAdmin: 'لوحة الأدمن',
    loading: 'جاري التحميل...',
    signInGoogle: 'الدخول بحساب Google',
    navFeatures: 'الأدوات والمميزات',
    navAbout: 'من نحن',
    navHow: 'كيف يعمل',
    navPricing: 'الباقات والأسعار',
    countryLabel: 'الدولة',
    noFreeNotice: 'بيانات إعلانات حقيقية ومحدثة — بدون بيانات وهمية',
    currencyLabel: 'العملة',
    subscribeWhatsapp: 'اشترك عبر واتساب',
  },
  en: DEFAULT_EN_TEXT,
  fr: {
    goToDashboard: 'Tableau de bord',
    goToAdmin: 'Admin',
    loading: 'Chargement...',
    signInGoogle: 'Continuer avec Google',
    navFeatures: 'Fonctionnalités',
    navAbout: 'À propos',
    navHow: 'Comment ça marche',
    navPricing: 'Tarifs',
    countryLabel: 'Pays',
    noFreeNotice: 'Données publicitaires réelles et à jour — zéro fausse donnée',
    currencyLabel: 'Devise',
    subscribeWhatsapp: 'S’abonner via WhatsApp',
  },
  es: {
    goToDashboard: 'Ir al Panel',
    goToAdmin: 'Admin',
    loading: 'Cargando...',
    signInGoogle: 'Iniciar con Google',
    navFeatures: 'Funciones',
    navAbout: 'Acerca de',
    navHow: 'Cómo funciona',
    navPricing: 'Precios',
    countryLabel: 'País',
    noFreeNotice: 'Datos reales y actualizados de anuncios — sin datos falsos',
    currencyLabel: 'Moneda',
    subscribeWhatsapp: 'Suscribirse por WhatsApp',
  },
  pt: {
    goToDashboard: 'Abrir Painel',
    goToAdmin: 'Admin',
    loading: 'Carregando...',
    signInGoogle: 'Entrar com Google',
    navFeatures: 'Recursos',
    navAbout: 'Sobre',
    navHow: 'Como funciona',
    navPricing: 'Preços',
    countryLabel: 'País',
    noFreeNotice: 'Dados reais e atualizados de anúncios — zero dados falsos',
    currencyLabel: 'Moeda',
    subscribeWhatsapp: 'Assinar via WhatsApp',
  },
  tr: {
    goToDashboard: 'Panele Git',
    goToAdmin: 'Yönetici',
    loading: 'Yükleniyor...',
    signInGoogle: 'Google ile giriş yap',
    navFeatures: 'Özellikler',
    navAbout: 'Hakkımızda',
    navHow: 'Nasıl Çalışır',
    navPricing: 'Fiyatlar',
    countryLabel: 'Ülke',
    noFreeNotice: 'Gerçek ve güncel reklam verileri — sahte veri yok',
    currencyLabel: 'Para Birimi',
    subscribeWhatsapp: 'WhatsApp ile Abone Ol',
  },
  de: {
    goToDashboard: 'Dashboard öffnen',
    goToAdmin: 'Admin-Bereich',
    loading: 'Wird geladen...',
    signInGoogle: 'Mit Google anmelden',
    navFeatures: 'Funktionen',
    navAbout: 'Über uns',
    navHow: 'So funktioniert es',
    navPricing: 'Preise',
    countryLabel: 'Land',
    noFreeNotice: 'Echte und aktuelle Anzeigendaten — keine Fake-Daten',
    currencyLabel: 'Währung',
    subscribeWhatsapp: 'Per WhatsApp abonnieren',
  },
  it: {
    goToDashboard: 'Apri Pannello',
    goToAdmin: 'Admin',
    loading: 'Caricamento...',
    signInGoogle: 'Accedi con Google',
    navFeatures: 'Funzionalità',
    navAbout: 'Chi siamo',
    navHow: 'Come funziona',
    navPricing: 'Prezzi',
    countryLabel: 'Paese',
    noFreeNotice: 'Dati reali e aggiornati — zero dati falsi',
    currencyLabel: 'Valuta',
    subscribeWhatsapp: 'Abbonati via WhatsApp',
  },
  nl: {
    goToDashboard: 'Open Dashboard',
    goToAdmin: 'Admin',
    loading: 'Laden...',
    signInGoogle: 'Inloggen met Google',
    navFeatures: 'Functies',
    navAbout: 'Over ons',
    navHow: 'Hoe het werkt',
    navPricing: 'Prijzen',
    countryLabel: 'Land',
    noFreeNotice: 'Echte en actuele advertentiedata — geen nepdata',
    currencyLabel: 'Valuta',
    subscribeWhatsapp: 'Abonneren via WhatsApp',
  },
  pl: {
    goToDashboard: 'Otwórz Panel',
    goToAdmin: 'Admin',
    loading: 'Ładowanie...',
    signInGoogle: 'Zaloguj przez Google',
    navFeatures: 'Funkcje',
    navAbout: 'O nas',
    navHow: 'Jak to działa',
    navPricing: 'Cennik',
    countryLabel: 'Kraj',
    noFreeNotice: 'Prawdziwe i aktualne dane reklam — zero fałszywych danych',
    currencyLabel: 'Waluta',
    subscribeWhatsapp: 'Subskrybuj przez WhatsApp',
  },
  ru: {
    goToDashboard: 'Открыть панель',
    goToAdmin: 'Админ',
    loading: 'Загрузка...',
    signInGoogle: 'Войти через Google',
    navFeatures: 'Функции',
    navAbout: 'О нас',
    navHow: 'Как это работает',
    navPricing: 'Цены',
    countryLabel: 'Страна',
    noFreeNotice: 'Реальные и актуальные данные рекламы — без фейков',
    currencyLabel: 'Валюта',
    subscribeWhatsapp: 'Подписка через WhatsApp',
  },
  hi: {
    goToDashboard: 'डैशबोर्ड खोलें',
    goToAdmin: 'एडमिन पैनल',
    loading: 'लोड हो रहा है...',
    signInGoogle: 'Google से साइन इन करें',
    navFeatures: 'सुविधाएँ और टूल',
    navAbout: 'हमारे बारे में',
    navHow: 'यह कैसे काम करता है',
    navPricing: 'मूल्य निर्धारण',
    countryLabel: 'देश',
    noFreeNotice: '100% असली और ताज़ा विज्ञापन डेटा — कोई नकली डेटा नहीं',
    currencyLabel: 'मुद्रा',
    subscribeWhatsapp: 'WhatsApp के ज़रिए जुड़ें',
  },
  bn: {
    goToDashboard: 'ড্যাশবোর্ড খুলুন',
    goToAdmin: 'অ্যাডমিন প্যানেল',
    loading: 'লোড হচ্ছে...',
    signInGoogle: 'Google দিয়ে লগ ইন',
    navFeatures: 'বৈশিষ্ট্য ও টুল',
    navAbout: 'আমাদের সম্পর্কে',
    navHow: 'কিভাবে কাজ করে',
    navPricing: 'মূল্য তালিকা',
    countryLabel: 'দেশ',
    noFreeNotice: '১০০% আসল ও আপডেটেড বিজ্ঞাপন ডেটা — কোনো ভুয়া ডেটা নেই',
    currencyLabel: 'মুদ্রা',
    subscribeWhatsapp: 'WhatsApp-এর মাধ্যমে সাবস্ক্রাইব করুন',
  },
  id: {
    goToDashboard: 'Buka Dasbor',
    goToAdmin: 'Panel Admin',
    loading: 'Memuat...',
    signInGoogle: 'Masuk dengan Google',
    navFeatures: 'Fitur & Alat',
    navAbout: 'Tentang',
    navHow: 'Cara Kerja',
    navPricing: 'Harga',
    countryLabel: 'Negara',
    noFreeNotice: '100% data iklan asli dan terbaru — tanpa data palsu',
    currencyLabel: 'Mata Uang',
    subscribeWhatsapp: 'Langganan via WhatsApp',
  },
  vi: {
    goToDashboard: 'Mở bảng điều khiển',
    goToAdmin: 'Trang quản trị',
    loading: 'Đang tải...',
    signInGoogle: 'Đăng nhập bằng Google',
    navFeatures: 'Tính năng & Công cụ',
    navAbout: 'Giới thiệu',
    navHow: 'Cách hoạt động',
    navPricing: 'Bảng giá',
    countryLabel: 'Quốc gia',
    noFreeNotice: '100% dữ liệu quảng cáo thật và cập nhật — không dữ liệu giả',
    currencyLabel: 'Tiền tệ',
    subscribeWhatsapp: 'Đăng ký qua WhatsApp',
  },
  th: {
    goToDashboard: 'เปิดแดชบอร์ด',
    goToAdmin: 'แผงผู้ดูแล',
    loading: 'กำลังโหลด...',
    signInGoogle: 'เข้าสู่ระบบด้วย Google',
    navFeatures: 'ฟีเจอร์และเครื่องมือ',
    navAbout: 'เกี่ยวกับเรา',
    navHow: 'วิธีการทำงาน',
    navPricing: 'ราคาและแพ็กเกจ',
    countryLabel: 'ประเทศ',
    noFreeNotice: 'ข้อมูลโฆษณาจริงและอัปเดตล่าสุด 100% — ไม่มีข้อมูลปลอม',
    currencyLabel: 'สกุลเงิน',
    subscribeWhatsapp: 'สมัครผ่าน WhatsApp',
  },
  ja: {
    goToDashboard: 'ダッシュボードを開く',
    goToAdmin: '管理パネル',
    loading: '読み込み中...',
    signInGoogle: 'Googleでログイン',
    navFeatures: '機能とツール',
    navAbout: 'SouqSpyについて',
    navHow: '利用方法',
    navPricing: '料金プラン',
    countryLabel: '国',
    noFreeNotice: '100%実際の最新広告データのみ — 偽データなし',
    currencyLabel: '通貨',
    subscribeWhatsapp: 'WhatsAppで申し込む',
  },
  ko: {
    goToDashboard: '대시보드 열기',
    goToAdmin: '관리자 패널',
    loading: '로딩 중...',
    signInGoogle: 'Google로 로그인',
    navFeatures: '기능 및 도구',
    navAbout: '소개',
    navHow: '이용 방법',
    navPricing: '요금제',
    countryLabel: '국가',
    noFreeNotice: '100% 실제 최신 광고 데이터만 제공 — 가짜 데이터 없음',
    currencyLabel: '통화',
    subscribeWhatsapp: 'WhatsApp으로 구독하기',
  },
  zh: {
    goToDashboard: '打开控制台',
    goToAdmin: '管理后台',
    loading: '加载中...',
    signInGoogle: '使用 Google 登录',
    navFeatures: '功能与工具',
    navAbout: '关于我们',
    navHow: '使用方法',
    navPricing: '方案与价格',
    countryLabel: '国家',
    noFreeNotice: '100% 真实更新广告数据 — 绝无虚假数据',
    currencyLabel: '货币',
    subscribeWhatsapp: '通过 WhatsApp 订阅',
  },
  ur: {
    goToDashboard: 'ڈیش بورڈ کھولیں',
    goToAdmin: 'ایڈمن پینل',
    loading: 'لوڈ ہو رہا ہے...',
    signInGoogle: 'Google کے ساتھ سائن ان',
    navFeatures: 'خصوصیات اور ٹولز',
    navAbout: 'ہمارے بارے میں',
    navHow: 'یہ کیسے کام کرتا ہے',
    navPricing: 'قیمتیں اور پلانز',
    countryLabel: 'ملک',
    noFreeNotice: '100% حقیقی اور تازہ ترین اشتہاری ڈیٹا — کوئی جعلی ڈیٹا نہیں',
    currencyLabel: 'کرنسی',
    subscribeWhatsapp: 'WhatsApp کے ذریعے سبسکرائب کریں',
  },
  fa: {
    goToDashboard: 'باز کردن داشبورد',
    goToAdmin: 'پنل مدیریت',
    loading: 'در حال بارگذاری...',
    signInGoogle: 'ورود با گوگل',
    navFeatures: 'امکانات و ابزارها',
    navAbout: 'درباره ما',
    navHow: 'نحوه عملکرد',
    navPricing: 'پلن‌ها و قیمت‌ها',
    countryLabel: 'کشور',
    noFreeNotice: '۱۰۰٪ داده‌های تبلیغاتی واقعی و به‌روز — بدون داده جعلی',
    currencyLabel: 'ارز',
    subscribeWhatsapp: 'اشتراک از طریق واتساپ',
  },
  sw: {
    goToDashboard: 'Fungua Dashibodi',
    goToAdmin: 'Jopo la Msimamizi',
    loading: 'Inapakia...',
    signInGoogle: 'Ingia na Google',
    navFeatures: 'Vipengele na Zana',
    navAbout: 'Kuhusu',
    navHow: 'Inavyofanya Kazi',
    navPricing: 'Bei na Mipango',
    countryLabel: 'Nchi',
    noFreeNotice: 'Data halisi ya matangazo kwa 100% — hakuna data za uongo',
    currencyLabel: 'Sarafu',
    subscribeWhatsapp: 'Jiunge kupitia WhatsApp',
  },
};
