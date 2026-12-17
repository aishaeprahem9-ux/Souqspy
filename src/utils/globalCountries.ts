import { ARAB_COUNTRIES, type ArabCountry } from './arabCountries';

export type GlobalRegionId =
  | 'popular_arab'
  | 'middle_east'
  | 'africa'
  | 'europe'
  | 'asia'
  | 'north_america'
  | 'south_america'
  | 'oceania';

export interface GlobalCountry {
  code: string;
  flag: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  region: GlobalRegionId;
  isArab?: boolean;
  isEurozone?: boolean;
  dialect?: ArabCountry['dialect'];
}

export const REGION_LABELS: Record<GlobalRegionId, Record<string, string>> = {
  popular_arab: {
    ar: 'الأكثر طلباً (الدول العربية 22)',
    en: 'Most Popular (22 Arab Countries)',
    fr: 'Les plus populaires (22 pays arabes)',
    es: 'Más populares (22 países árabes)',
    pt: 'Mais populares (22 países árabes)',
    tr: 'En Popüler (22 Arap Ülkesi)',
    de: 'Am beliebtesten (22 arabische Länder)',
    it: 'Più popolari (22 paesi arabi)',
    nl: 'Meest populair (22 Arabische landen)',
    pl: 'Najpopularniejsze (22 kraje arabskie)',
    ru: 'Популярные (22 арабские страны)',
    hi: 'सबसे लोकप्रिय (22 अरब देश)',
    bn: 'সবচেয়ে জনপ্রিয় (২২টি আরব দেশ)',
    id: 'Paling Populer (22 Negara Arab)',
    vi: 'Phổ biến nhất (22 quốc gia Ả Rập)',
    th: 'ยอดนิยม (22 ประเทศอาหรับ)',
    ja: '人気（アラブ22か国）',
    ko: '가장 인기 (아랍 22개국)',
    zh: '最受欢迎（22个阿拉伯国家）',
    ur: 'سب سے زیادہ مقبول (22 عرب ممالک)',
    fa: 'محبوب‌ترین (۲۲ کشور عربی)',
    sw: 'Maarufu Zaidi (Nchi 22 za Kiarabu)',
  },
  middle_east: {
    ar: 'الشرق الأوسط',
    en: 'Middle East',
    fr: 'Moyen-Orient',
    es: 'Medio Oriente',
    pt: 'Oriente Médio',
    tr: 'Orta Doğu',
    de: 'Naher Osten',
    it: 'Medio Oriente',
    nl: 'Midden-Oosten',
    pl: 'Bliski Wschód',
    ru: 'Ближний Восток',
    hi: 'मध्य पूर्व',
    bn: 'মধ্যপ্রাচ্য',
    id: 'Timur Tengah',
    vi: 'Trung Đông',
    th: 'ตะวันออกกลาง',
    ja: '中東',
    ko: '중동',
    zh: '中东',
    ur: 'مشرقِ وسطیٰ',
    fa: 'خاورمیانه',
    sw: 'Mashariki ya Kati',
  },
  africa: {
    ar: 'أفريقيا',
    en: 'Africa',
    fr: 'Afrique',
    es: 'África',
    pt: 'África',
    tr: 'Afrika',
    de: 'Afrika',
    it: 'Africa',
    nl: 'Afrika',
    pl: 'Afryka',
    ru: 'Африка',
    hi: 'अफ़्रीका',
    bn: 'আফ্রিকা',
    id: 'Afrika',
    vi: 'Châu Phi',
    th: 'แอฟริกา',
    ja: 'アフリカ',
    ko: '아프리카',
    zh: '非洲',
    ur: 'افریقہ',
    fa: 'آفریقا',
    sw: 'Afrika',
  },
  europe: {
    ar: 'أوروبا',
    en: 'Europe',
    fr: 'Europe',
    es: 'Europa',
    pt: 'Europa',
    tr: 'Avrupa',
    de: 'Europa',
    it: 'Europa',
    nl: 'Europa',
    pl: 'Europa',
    ru: 'Европа',
    hi: 'यूरोप',
    bn: 'ইউরোপ',
    id: 'Eropa',
    vi: 'Châu Âu',
    th: 'ยุโรป',
    ja: 'ヨーロッパ',
    ko: '유럽',
    zh: '欧洲',
    ur: 'یورپ',
    fa: 'اروپا',
    sw: 'Ulaya',
  },
  asia: {
    ar: 'آسيا',
    en: 'Asia',
    fr: 'Asie',
    es: 'Asia',
    pt: 'Ásia',
    tr: 'Asya',
    de: 'Asien',
    it: 'Asia',
    nl: 'Azië',
    pl: 'Azja',
    ru: 'Азия',
    hi: 'एशिया',
    bn: 'এশিয়া',
    id: 'Asia',
    vi: 'Châu Á',
    th: 'เอเชีย',
    ja: 'アジア',
    ko: '아시아',
    zh: '亚洲',
    ur: 'ایشیا',
    fa: 'آسیا',
    sw: 'Asia',
  },
  north_america: {
    ar: 'أمريكا الشمالية',
    en: 'North America',
    fr: 'Amérique du Nord',
    es: 'América del Norte',
    pt: 'América do Norte',
    tr: 'Kuzey Amerika',
    de: 'Nordamerika',
    it: 'Nord America',
    nl: 'Noord-Amerika',
    pl: 'Ameryka Północna',
    ru: 'Северная Америка',
    hi: 'उत्तरी अमेरिका',
    bn: 'উত্তর আমেরিকা',
    id: 'Amerika Utara',
    vi: 'Bắc Mỹ',
    th: 'อเมริกาเหนือ',
    ja: '北アメリカ',
    ko: '북아메리카',
    zh: '北美洲',
    ur: 'شمالی امریکہ',
    fa: 'آمریکای شمالی',
    sw: 'Amerika Kaskazini',
  },
  south_america: {
    ar: 'أمريكا الجنوبية',
    en: 'South America',
    fr: 'Amérique du Sud',
    es: 'América del Sur',
    pt: 'América do Sul',
    tr: 'Güney Amerika',
    de: 'Südamerika',
    it: 'Sud America',
    nl: 'Zuid-Amerika',
    pl: 'Ameryka Południowa',
    ru: 'Южная Америка',
    hi: 'दक्षिणी अमेरिका',
    bn: 'দক্ষিণ আমেরিকা',
    id: 'Amerika Selatan',
    vi: 'Nam Mỹ',
    th: 'อเมริกาใต้',
    ja: '南アメリカ',
    ko: '남아메리카',
    zh: '南美洲',
    ur: 'جنوبی امریکہ',
    fa: 'آمریکای جنوبی',
    sw: 'Amerika Kusini',
  },
  oceania: {
    ar: 'أوقيانوسيا',
    en: 'Oceania',
    fr: 'Océanie',
    es: 'Oceanía',
    pt: 'Oceania',
    tr: 'Okyanusya',
    de: 'Ozeanien',
    it: 'Oceania',
    nl: 'Oceanië',
    pl: 'Oceania',
    ru: 'Океания',
    hi: 'ओशिनिया',
    bn: 'ওশেনিয়া',
    id: 'Oseania',
    vi: 'Châu Đại Dương',
    th: 'โอเชียเนีย',
    ja: 'オセアニア',
    ko: '오세아니아',
    zh: '大洋洲',
    ur: 'اوشیانا',
    fa: 'اقیانوسیه',
    sw: 'Oceania',
  },
};

function codeToFlag(code: string): string {
  const upper = code.toUpperCase();
  if (upper.length !== 2) return '🌍';
  const a = 0x1f1e6 + upper.charCodeAt(0) - 65;
  const b = 0x1f1e6 + upper.charCodeAt(1) - 65;
  return String.fromCodePoint(a, b);
}

const EUROZONE_CODES = new Set([
  'AT', 'BE', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES',
]);

// All 22 Arab countries at the top as "Most Popular"
const POPULAR_ARAB_COUNTRIES: GlobalCountry[] = ARAB_COUNTRIES.map((c) => ({
  code: c.code,
  flag: c.flag,
  nameAr: c.nameAr,
  nameEn: c.nameEn,
  currency: c.currency,
  region: 'popular_arab',
  isArab: true,
  dialect: c.dialect,
}));

// Tuple format: [ISO2, English Name, Arabic Name, Currency, Region]
const REST_OF_WORLD_TUPLES: ReadonlyArray<[string, string, string, string, GlobalRegionId]> = [
  // Middle East (non-Arab League)
  ['TR', 'Turkey', 'تركيا', 'USD', 'middle_east'],
  ['IR', 'Iran', 'إيران', 'USD', 'middle_east'],
  ['CY', 'Cyprus', 'قبرص', 'EUR', 'middle_east'],
  ['IL', 'Israel', 'إسرائيل', 'USD', 'middle_east'],
  ['GE', 'Georgia', 'جورجيا', 'USD', 'middle_east'],
  ['AM', 'Armenia', 'أرمينيا', 'USD', 'middle_east'],
  ['AZ', 'Azerbaijan', 'أذربيجان', 'USD', 'middle_east'],

  // Africa (non-Arab League)
  ['NG', 'Nigeria', 'نيجيريا', 'USD', 'africa'],
  ['ZA', 'South Africa', 'جنوب أفريقيا', 'USD', 'africa'],
  ['KE', 'Kenya', 'كينيا', 'USD', 'africa'],
  ['GH', 'Ghana', 'غانا', 'USD', 'africa'],
  ['ET', 'Ethiopia', 'إثيوبيا', 'USD', 'africa'],
  ['TZ', 'Tanzania', 'تنزانيا', 'USD', 'africa'],
  ['UG', 'Uganda', 'أوغندا', 'USD', 'africa'],
  ['SN', 'Senegal', 'السنغال', 'USD', 'africa'],
  ['CI', 'Ivory Coast', 'ساحل العاج', 'USD', 'africa'],
  ['CM', 'Cameroon', 'الكاميرون', 'USD', 'africa'],
  ['AO', 'Angola', 'أنغولا', 'USD', 'africa'],
  ['MZ', 'Mozambique', 'موزمبيق', 'USD', 'africa'],
  ['ZW', 'Zimbabwe', 'زيمبابوي', 'USD', 'africa'],
  ['ZM', 'Zambia', 'زامبيا', 'USD', 'africa'],
  ['RW', 'Rwanda', 'رواندا', 'USD', 'africa'],
  ['BI', 'Burundi', 'بوروندي', 'USD', 'africa'],
  ['CD', 'DR Congo', 'الكونغو الديمقراطية', 'USD', 'africa'],
  ['CG', 'Republic of the Congo', 'الكونغو', 'USD', 'africa'],
  ['GA', 'Gabon', 'الغابون', 'USD', 'africa'],
  ['GQ', 'Equatorial Guinea', 'غينيا الاستوائية', 'USD', 'africa'],
  ['CF', 'Central African Republic', 'أفريقيا الوسطى', 'USD', 'africa'],
  ['TD', 'Chad', 'تشاد', 'USD', 'africa'],
  ['NE', 'Niger', 'النيجر', 'USD', 'africa'],
  ['ML', 'Mali', 'مالي', 'USD', 'africa'],
  ['BF', 'Burkina Faso', 'بوركينا فاسو', 'USD', 'africa'],
  ['GN', 'Guinea', 'غينيا', 'USD', 'africa'],
  ['GW', 'Guinea-Bissau', 'غينيا بيساو', 'USD', 'africa'],
  ['SL', 'Sierra Leone', 'سيراليون', 'USD', 'africa'],
  ['LR', 'Liberia', 'ليبيريا', 'USD', 'africa'],
  ['TG', 'Togo', 'توغو', 'USD', 'africa'],
  ['BJ', 'Benin', 'بنين', 'USD', 'africa'],
  ['GM', 'Gambia', 'غامبيا', 'USD', 'africa'],
  ['CV', 'Cape Verde', 'الرأس الأخضر', 'USD', 'africa'],
  ['ST', 'Sao Tome and Principe', 'ساو تومي وبرينسيبي', 'USD', 'africa'],
  ['ER', 'Eritrea', 'إريتريا', 'USD', 'africa'],
  ['SS', 'South Sudan', 'جنوب السودان', 'USD', 'africa'],
  ['MW', 'Malawi', 'ملاوي', 'USD', 'africa'],
  ['NA', 'Namibia', 'ناميبيا', 'USD', 'africa'],
  ['BW', 'Botswana', 'بوتسوانا', 'USD', 'africa'],
  ['LS', 'Lesotho', 'ليسوتو', 'USD', 'africa'],
  ['SZ', 'Eswatini', 'إسواتيني', 'USD', 'africa'],
  ['MG', 'Madagascar', 'مدغشقر', 'USD', 'africa'],
  ['MU', 'Mauritius', 'موريشيوس', 'USD', 'africa'],
  ['SC', 'Seychelles', 'سيشل', 'USD', 'africa'],

  // Europe
  ['GB', 'United Kingdom', 'المملكة المتحدة', 'USD', 'europe'],
  ['FR', 'France', 'فرنسا', 'EUR', 'europe'],
  ['DE', 'Germany', 'ألمانيا', 'EUR', 'europe'],
  ['ES', 'Spain', 'إسبانيا', 'EUR', 'europe'],
  ['IT', 'Italy', 'إيطاليا', 'EUR', 'europe'],
  ['NL', 'Netherlands', 'هولندا', 'EUR', 'europe'],
  ['BE', 'Belgium', 'بلجيكا', 'EUR', 'europe'],
  ['PT', 'Portugal', 'البرتغال', 'EUR', 'europe'],
  ['PL', 'Poland', 'بولندا', 'USD', 'europe'],
  ['SE', 'Sweden', 'السويد', 'USD', 'europe'],
  ['NO', 'Norway', 'النرويج', 'USD', 'europe'],
  ['DK', 'Denmark', 'الدنمارك', 'USD', 'europe'],
  ['FI', 'Finland', 'فنلندا', 'EUR', 'europe'],
  ['CH', 'Switzerland', 'سويسرا', 'USD', 'europe'],
  ['AT', 'Austria', 'النمسا', 'EUR', 'europe'],
  ['IE', 'Ireland', 'أيرلندا', 'EUR', 'europe'],
  ['GR', 'Greece', 'اليونان', 'EUR', 'europe'],
  ['RO', 'Romania', 'رومانيا', 'USD', 'europe'],
  ['CZ', 'Czechia', 'التشيك', 'USD', 'europe'],
  ['HU', 'Hungary', 'المجر', 'USD', 'europe'],
  ['SK', 'Slovakia', 'سلوفاكيا', 'EUR', 'europe'],
  ['BG', 'Bulgaria', 'بلغاريا', 'USD', 'europe'],
  ['HR', 'Croatia', 'كرواتيا', 'EUR', 'europe'],
  ['SI', 'Slovenia', 'سلوفينيا', 'EUR', 'europe'],
  ['RS', 'Serbia', 'صربيا', 'USD', 'europe'],
  ['BA', 'Bosnia and Herzegovina', 'البوسنة والهرسك', 'USD', 'europe'],
  ['ME', 'Montenegro', 'الجبل الأسود', 'EUR', 'europe'],
  ['MK', 'North Macedonia', 'مقدونيا الشمالية', 'USD', 'europe'],
  ['AL', 'Albania', 'ألبانيا', 'USD', 'europe'],
  ['XK', 'Kosovo', 'كوسوفو', 'EUR', 'europe'],
  ['UA', 'Ukraine', 'أوكرانيا', 'USD', 'europe'],
  ['BY', 'Belarus', 'بيلاروسيا', 'USD', 'europe'],
  ['RU', 'Russia', 'روسيا', 'USD', 'europe'],
  ['MD', 'Moldova', 'مولدوفا', 'USD', 'europe'],
  ['EE', 'Estonia', 'إستونيا', 'EUR', 'europe'],
  ['LV', 'Latvia', 'لاتفيا', 'EUR', 'europe'],
  ['LT', 'Lithuania', 'ليتوانيا', 'EUR', 'europe'],
  ['LU', 'Luxembourg', 'لوكسمبورغ', 'EUR', 'europe'],
  ['MT', 'Malta', 'مالطا', 'EUR', 'europe'],
  ['IS', 'Iceland', 'آيسلندا', 'USD', 'europe'],
  ['AD', 'Andorra', 'أندورا', 'EUR', 'europe'],
  ['MC', 'Monaco', 'موناكو', 'EUR', 'europe'],
  ['LI', 'Liechtenstein', 'ليختنشتاين', 'USD', 'europe'],
  ['SM', 'San Marino', 'سان مارينو', 'EUR', 'europe'],
  ['VA', 'Vatican City', 'الفاتيكان', 'EUR', 'europe'],

  // Asia
  ['CN', 'China', 'الصين', 'USD', 'asia'],
  ['IN', 'India', 'الهند', 'USD', 'asia'],
  ['ID', 'Indonesia', 'إندونيسيا', 'USD', 'asia'],
  ['PK', 'Pakistan', 'باكستان', 'USD', 'asia'],
  ['BD', 'Bangladesh', 'بنغلاديش', 'USD', 'asia'],
  ['JP', 'Japan', 'اليابان', 'USD', 'asia'],
  ['KR', 'South Korea', 'كوريا الجنوبية', 'USD', 'asia'],
  ['KP', 'North Korea', 'كوريا الشمالية', 'USD', 'asia'],
  ['VN', 'Vietnam', 'فيتنام', 'USD', 'asia'],
  ['TH', 'Thailand', 'تايلاند', 'USD', 'asia'],
  ['MY', 'Malaysia', 'ماليزيا', 'USD', 'asia'],
  ['PH', 'Philippines', 'الفلبين', 'USD', 'asia'],
  ['SG', 'Singapore', 'سنغافورة', 'USD', 'asia'],
  ['TW', 'Taiwan', 'تايوان', 'USD', 'asia'],
  ['HK', 'Hong Kong', 'هونغ كونغ', 'USD', 'asia'],
  ['MM', 'Myanmar', 'ميانمار', 'USD', 'asia'],
  ['KH', 'Cambodia', 'كمبوديا', 'USD', 'asia'],
  ['LA', 'Laos', 'لاوس', 'USD', 'asia'],
  ['BN', 'Brunei', 'بروناي', 'USD', 'asia'],
  ['LK', 'Sri Lanka', 'سريلانكا', 'USD', 'asia'],
  ['NP', 'Nepal', 'نيبال', 'USD', 'asia'],
  ['BT', 'Bhutan', 'بوتان', 'USD', 'asia'],
  ['MV', 'Maldives', 'المالديف', 'USD', 'asia'],
  ['AF', 'Afghanistan', 'أفغانستان', 'USD', 'asia'],
  ['KZ', 'Kazakhstan', 'كازاخستان', 'USD', 'asia'],
  ['UZ', 'Uzbekistan', 'أوزبكستان', 'USD', 'asia'],
  ['TM', 'Turkmenistan', 'تركمانستان', 'USD', 'asia'],
  ['KG', 'Kyrgyzstan', 'قيرغيزستان', 'USD', 'asia'],
  ['TJ', 'Tajikistan', 'طاجيكستان', 'USD', 'asia'],
  ['MN', 'Mongolia', 'منغوليا', 'USD', 'asia'],
  ['TL', 'Timor-Leste', 'تيمور الشرقية', 'USD', 'asia'],

  // North America
  ['US', 'United States', 'الولايات المتحدة', 'USD', 'north_america'],
  ['CA', 'Canada', 'كندا', 'USD', 'north_america'],
  ['MX', 'Mexico', 'المكسيك', 'USD', 'north_america'],
  ['GT', 'Guatemala', 'غواتيمالا', 'USD', 'north_america'],
  ['BZ', 'Belize', 'بليز', 'USD', 'north_america'],
  ['HN', 'Honduras', 'هندوراس', 'USD', 'north_america'],
  ['SV', 'El Salvador', 'السلفادور', 'USD', 'north_america'],
  ['NI', 'Nicaragua', 'نيكاراغوا', 'USD', 'north_america'],
  ['CR', 'Costa Rica', 'كوستاريكا', 'USD', 'north_america'],
  ['PA', 'Panama', 'بنما', 'USD', 'north_america'],
  ['CU', 'Cuba', 'كوبا', 'USD', 'north_america'],
  ['JM', 'Jamaica', 'جامايكا', 'USD', 'north_america'],
  ['HT', 'Haiti', 'هايتي', 'USD', 'north_america'],
  ['DO', 'Dominican Republic', 'جمهورية الدومينيكان', 'USD', 'north_america'],
  ['BS', 'Bahamas', 'الباهاما', 'USD', 'north_america'],
  ['BB', 'Barbados', 'بربادوس', 'USD', 'north_america'],
  ['TT', 'Trinidad and Tobago', 'ترينيداد وتوباغو', 'USD', 'north_america'],
  ['LC', 'Saint Lucia', 'سانت لوسيا', 'USD', 'north_america'],
  ['GD', 'Grenada', 'غرينادا', 'USD', 'north_america'],
  ['VC', 'Saint Vincent and the Grenadines', 'سانت فنسنت', 'USD', 'north_america'],
  ['AG', 'Antigua and Barbuda', 'أنتيغوا وباربودا', 'USD', 'north_america'],
  ['DM', 'Dominica', 'دومينيكا', 'USD', 'north_america'],
  ['KN', 'Saint Kitts and Nevis', 'سانت كيتس ونيفيس', 'USD', 'north_america'],

  // South America
  ['BR', 'Brazil', 'البرازيل', 'USD', 'south_america'],
  ['AR', 'Argentina', 'الأرجنتين', 'USD', 'south_america'],
  ['CO', 'Colombia', 'كولومبيا', 'USD', 'south_america'],
  ['CL', 'Chile', 'تشيلي', 'USD', 'south_america'],
  ['PE', 'Peru', 'بيرو', 'USD', 'south_america'],
  ['VE', 'Venezuela', 'فنزويلا', 'USD', 'south_america'],
  ['EC', 'Ecuador', 'الإكوادور', 'USD', 'south_america'],
  ['BO', 'Bolivia', 'بوليفيا', 'USD', 'south_america'],
  ['PY', 'Paraguay', 'باراغواي', 'USD', 'south_america'],
  ['UY', 'Uruguay', 'أوروغواي', 'USD', 'south_america'],
  ['GY', 'Guyana', 'غيانا', 'USD', 'south_america'],
  ['SR', 'Suriname', 'سورينام', 'USD', 'south_america'],

  // Oceania
  ['AU', 'Australia', 'أستراليا', 'USD', 'oceania'],
  ['NZ', 'New Zealand', 'نيوزيلندا', 'USD', 'oceania'],
  ['PG', 'Papua New Guinea', 'بابوا غينيا الجديدة', 'USD', 'oceania'],
  ['FJ', 'Fiji', 'فيجي', 'USD', 'oceania'],
  ['SB', 'Solomon Islands', 'جزر سليمان', 'USD', 'oceania'],
  ['VU', 'Vanuatu', 'فانواتو', 'USD', 'oceania'],
  ['WS', 'Samoa', 'ساموا', 'USD', 'oceania'],
  ['TO', 'Tonga', 'تونغا', 'USD', 'oceania'],
  ['KI', 'Kiribati', 'كيريباتي', 'USD', 'oceania'],
  ['FM', 'Micronesia', 'ميكرونيزيا', 'USD', 'oceania'],
  ['MH', 'Marshall Islands', 'جزر مارشال', 'USD', 'oceania'],
  ['PW', 'Palau', 'بالاو', 'USD', 'oceania'],
  ['NR', 'Nauru', 'ناورو', 'USD', 'oceania'],
  ['TV', 'Tuvalu', 'توفالو', 'USD', 'oceania'],
];

export const GLOBAL_COUNTRIES: readonly GlobalCountry[] = [
  ...POPULAR_ARAB_COUNTRIES,
  ...REST_OF_WORLD_TUPLES.map(([code, nameEn, nameAr, currency, region]) => ({
    code,
    flag: codeToFlag(code),
    nameEn,
    nameAr,
    currency,
    region,
    isArab: false,
    isEurozone: EUROZONE_CODES.has(code),
  })),
];

export const GLOBAL_COUNTRY_MAP = new Map<string, GlobalCountry>(
  GLOBAL_COUNTRIES.map((c) => [c.code, c])
);

export const REGION_ORDER: readonly GlobalRegionId[] = [
  'popular_arab',
  'middle_east',
  'africa',
  'europe',
  'asia',
  'north_america',
  'south_america',
  'oceania',
];

export function isValidIsoCountryCode(code: string): boolean {
  const upper = (code || '').trim().toUpperCase();
  return GLOBAL_COUNTRY_MAP.has(upper);
}

export function getGlobalCountry(code: string): GlobalCountry {
  const upper = (code || '').trim().toUpperCase();
  return GLOBAL_COUNTRY_MAP.get(upper) || GLOBAL_COUNTRIES[0];
}

export function getGlobalCountriesGrouped(): Array<{ region: GlobalRegionId; countries: GlobalCountry[] }> {
  return REGION_ORDER.map((region) => ({
    region,
    countries: GLOBAL_COUNTRIES.filter((c) => c.region === region),
  })).filter((g) => g.countries.length > 0);
}

export function searchGlobalCountries(query: string): GlobalCountry[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return [...GLOBAL_COUNTRIES];
  return GLOBAL_COUNTRIES.filter(
    (c) =>
      c.code.toLowerCase().includes(q) ||
      c.nameEn.toLowerCase().includes(q) ||
      c.nameAr.includes(q)
  );
}

// =========================================================================
// Display-Only Currency Conversion (NEVER mutates database prices)
// =========================================================================
export type DisplayCurrency = 'EGP' | 'USD' | 'EUR';

export const DISPLAY_FX_RATES_EGP = {
  EGP: 1,
  USD: 48, // 1 USD = 48 EGP
  EUR: 52, // 1 EUR = 52 EGP
} as const;

export function getAutoDisplayCurrency(countryCode: string): DisplayCurrency {
  const country = getGlobalCountry(countryCode);
  if (country.isArab || country.code === 'EG') return 'EGP';
  if (country.isEurozone || country.currency === 'EUR') return 'EUR';
  return 'USD';
}

export function convertDisplayAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: DisplayCurrency
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const from = (fromCurrency || 'EGP').toUpperCase();
  if (from === toCurrency) return Math.round(amount * 100) / 100;

  let amountInEgp = amount;
  if (from === 'USD') amountInEgp = amount * DISPLAY_FX_RATES_EGP.USD;
  else if (from === 'EUR') amountInEgp = amount * DISPLAY_FX_RATES_EGP.EUR;
  else if (from === 'SAR') amountInEgp = amount * (DISPLAY_FX_RATES_EGP.USD / 3.75);
  else if (from === 'AED') amountInEgp = amount * (DISPLAY_FX_RATES_EGP.USD / 3.67);

  if (toCurrency === 'EGP') return Math.round(amountInEgp);
  if (toCurrency === 'USD') return Math.round((amountInEgp / DISPLAY_FX_RATES_EGP.USD) * 100) / 100;
  return Math.round((amountInEgp / DISPLAY_FX_RATES_EGP.EUR) * 100) / 100;
}

export function formatDisplayPrice(
  amount: number,
  fromCurrency: string,
  targetCurrency: DisplayCurrency
): string {
  const converted = convertDisplayAmount(amount, fromCurrency, targetCurrency);
  return `${converted.toLocaleString('en-US')} ${targetCurrency}`;
}

export function getRegionLabel(region: GlobalRegionId, lang: string): string {
  const entry = REGION_LABELS[region];
  return entry[lang] || entry.en;
}

export const GLOBAL_FX_PER_USD: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  EGP: 48,
  SAR: 3.75,
  AED: 3.67,
  KWD: 0.31,
  QAR: 3.64,
  BHD: 0.38,
  OMR: 0.38,
  MAD: 10.0,
  DZD: 135,
  TND: 3.1,
  JOD: 0.71,
  IQD: 1310,
  TRY: 34,
  BRL: 5.7,
  CAD: 1.38,
  AUD: 1.52,
  MXN: 19.5,
  ARS: 980,
  CLP: 940,
  COP: 4200,
  PEN: 3.75,
  INR: 84,
  IDR: 15800,
  PKR: 278,
  BDT: 120,
  PHP: 58,
  VND: 25300,
  THB: 34,
  MYR: 4.4,
  SGD: 1.33,
  JPY: 153,
  KRW: 1380,
  CNY: 7.2,
  NGN: 1650,
  ZAR: 18,
  KES: 129,
  GHS: 16,
  CHF: 0.88,
  SEK: 10.6,
  NOK: 10.9,
  DKK: 6.86,
  PLN: 4.0,
  CZK: 23.2,
  HUF: 370,
  RON: 4.6,
  RUB: 96,
  NZD: 1.66,
};

const COUNTRY_LOCAL_CURRENCY_OVERRIDE: Record<string, string> = {
  GB: 'GBP',
  BR: 'BRL',
  CA: 'CAD',
  AU: 'AUD',
  NZ: 'NZD',
  MX: 'MXN',
  AR: 'ARS',
  CL: 'CLP',
  CO: 'COP',
  PE: 'PEN',
  JP: 'JPY',
  KR: 'KRW',
  CN: 'CNY',
  IN: 'INR',
  ID: 'IDR',
  PK: 'PKR',
  BD: 'BDT',
  PH: 'PHP',
  VN: 'VND',
  TH: 'THB',
  MY: 'MYR',
  SG: 'SGD',
  TR: 'TRY',
  NG: 'NGN',
  ZA: 'ZAR',
  KE: 'KES',
  GH: 'GHS',
  CH: 'CHF',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
  RO: 'RON',
  RU: 'RUB',
};

export function getLocalCurrencyForCountry(countryCode: string): string {
  const upper = (countryCode || '').trim().toUpperCase();
  if (COUNTRY_LOCAL_CURRENCY_OVERRIDE[upper]) return COUNTRY_LOCAL_CURRENCY_OVERRIDE[upper];
  const country = getGlobalCountry(upper);
  return country.currency || 'USD';
}

export function convertGlobalCurrency(
  amount: number,
  fromCurrency: string,
  toCurrency: string
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const from = (fromCurrency || 'USD').toUpperCase();
  const to = (toCurrency || 'USD').toUpperCase();
  if (from === to) return Math.round(amount * 100) / 100;
  const fromRate = GLOBAL_FX_PER_USD[from] || 1;
  const toRate = GLOBAL_FX_PER_USD[to] || 1;
  const inUsd = amount / fromRate;
  return Math.round(inUsd * toRate * 100) / 100;
}

const REGION_DISPLAY_CACHE = new Map<string, Intl.DisplayNames | null>();

export function getLocalizedCountryName(
  country: { code: string; nameAr: string; nameEn: string },
  lang: string
): string {
  if (lang === 'ar') return country.nameAr;
  if (lang === 'en') return country.nameEn;
  const normalizedLang = lang === 'zh' ? 'zh-CN' : lang;
  try {
    let formatter = REGION_DISPLAY_CACHE.get(normalizedLang);
    if (formatter === undefined) {
      formatter =
        typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
          ? new Intl.DisplayNames([normalizedLang], { type: 'region' })
          : null;
      REGION_DISPLAY_CACHE.set(normalizedLang, formatter);
    }
    const localized = formatter?.of(country.code.toUpperCase());
    if (localized && localized.toUpperCase() !== country.code.toUpperCase()) {
      return localized;
    }
  } catch {
    // Fallback to English name if DisplayNames fails
  }
  return country.nameEn;
}
