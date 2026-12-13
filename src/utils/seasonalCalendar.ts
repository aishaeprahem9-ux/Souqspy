export interface SeasonEvent {
  id: string;
  nameAr: string;
  nameEn: string;
  eventDate: string;
  launchDate: string;
  countries: string;
  bestProductsAr: string[];
  bestAnglesAr: string[];
}

export const ARAB_SEASONAL_CALENDAR: SeasonEvent[] = [
  {
    id: 'ramadan',
    nameAr: 'موسم رمضان',
    nameEn: 'Ramadan',
    eventDate: '2027-02-08',
    launchDate: '2027-01-25',
    countries: '22 دولة عربية',
    bestProductsAr: ['أجهزة المطبخ الذكية', 'إضاءات وديكورات رمضانية', 'عطور وبخور فاخر', 'أطقم صلاة وهدايا'],
    bestAnglesAr: ['توفير الوقت قبل الإفطار', 'هدية فاخرة للعيلة', 'ضمان التوصيل قبل رمضان'],
  },
  {
    id: 'eid',
    nameAr: 'عيد الفطر وعيد الأضحى',
    nameEn: 'Eid Al-Fitr & Adha',
    eventDate: '2027-03-10',
    launchDate: '2027-02-24',
    countries: '22 دولة عربية',
    bestProductsAr: ['عبايات وملابس العيد', 'أدوات العناية الشخصية وتصفيف الشعر', 'توزيعات وهدايا الأطفال'],
    bestAnglesAr: ['إطلالة العيد الجاهزة', 'شحن سريع في 48 ساعة', 'عروض 2+1 للعائلة'],
  },
  {
    id: 'saudi_national_day',
    nameAr: 'اليوم الوطني السعودي',
    nameEn: 'Saudi National Day',
    eventDate: '2027-09-23',
    launchDate: '2027-09-09',
    countries: 'السعودية 🇸🇦',
    bestProductsAr: ['إكسسوارات السيارات', 'مستلزمات الرحلات والكشتات', 'عطور وهدايا تراثية'],
    bestAnglesAr: ['خصومات اليوم الوطني 97', 'توصيل فوري للمدن السعودية', 'الدفع عند الاستلام عبر مدى/كاش'],
  },
  {
    id: 'back_to_school',
    nameAr: 'العودة للمدارس',
    nameEn: 'Back to School',
    eventDate: '2027-09-01',
    launchDate: '2027-08-18',
    countries: '22 دولة عربية',
    bestProductsAr: ['حقائب ظهر ذكية ضد الماء', 'منظمات مكتب وشنط طعام حرارية', 'ساعات ذكية للأولاد'],
    bestAnglesAr: ['راحة وظهر صحي للطفل', 'متانة تدوم طوال العام', 'تجهيز شامل بخصم باقة'],
  },
  {
    id: 'white_friday',
    nameAr: 'الجمعة البيضاء (Black Friday)',
    nameEn: 'White / Black Friday',
    eventDate: '2027-11-26',
    launchDate: '2027-11-12',
    countries: '22 دولة عربية',
    bestProductsAr: ['إلكترونيات منزلية ذكية', 'أجهزة تجميل وعناية بالبشرة', 'ملابس شتوية'],
    bestAnglesAr: ['أقوى عرض في السنة لفترة محدودة', 'الكمية محدودة', 'شحن مجاني + دفع عند الاستلام'],
  },
  {
    id: 'uae_national_day',
    nameAr: 'عيد الاتحاد الإماراتي',
    nameEn: 'UAE National Day',
    eventDate: '2027-12-02',
    launchDate: '2027-11-18',
    countries: 'الإمارات 🇦🇪',
    bestProductsAr: ['مستحضرات عناية فاخرة', 'أجهزة ذكية للمنزل', 'عطور إماراتية فاخرة'],
    bestAnglesAr: ['توصيل بنفس اليوم في دبي وأبوظبي', 'عروض حصرية لعيد الاتحاد'],
  },
];

export interface ArabSupplierSource {
  id: string;
  nameAr: string;
  nameEn: string;
  region: string;
  deliveryDays: string;
  moq: string;
  currency: string;
  whatsapp: string;
  portalUrl: string;
  specialtyAr: string;
}

export const ARAB_SUPPLIER_DIRECTORY: ArabSupplierSource[] = [
  {
    id: 'toggaar_eg',
    nameAr: 'تجار مصر (Toggaar Egypt)',
    nameEn: 'Toggaar Egypt',
    region: 'مصر 🇪🇬',
    deliveryDays: '2 - 3 أيام',
    moq: '1 قطعة (دروبشيبينغ COD)',
    currency: 'EGP',
    whatsapp: 'https://wa.me/201000000001',
    portalUrl: 'https://toggaar.com',
    specialtyAr: 'أدوات منزلية، تجميل، إلكترونيات وتخزين محلي مع تحصيل COD',
  },
  {
    id: 'local_eg_wholesale',
    nameAr: 'مستودعات الجملة المحلية — القاهرة والعتبة',
    nameEn: 'Local Egypt Warehouses',
    region: 'مصر 🇪🇬',
    deliveryDays: '2 - 3 أيام',
    moq: '12 - 25 قطعة',
    currency: 'EGP',
    whatsapp: 'https://wa.me/201000000002',
    portalUrl: 'https://www.facebook.com/ads/library/?country=EG',
    specialtyAr: 'أعلى هامش ربح للشراء بالجملة وتجهيز الشحن مع بوسطة أو أرامكس',
  },
  {
    id: 'salla_zid_sa',
    nameAr: 'موردو سلة وزد المعتمدون — السعودية',
    nameEn: 'Saudi Salla / Zid Suppliers',
    region: 'السعودية 🇸🇦',
    deliveryDays: '1 - 3 أيام',
    moq: '1 - 10 قطع',
    currency: 'SAR',
    whatsapp: 'https://wa.me/966500000001',
    portalUrl: 'https://salla.com',
    specialtyAr: 'مستودعات الرياض وجدة المتوافقة مع الدفع عند الاستلام وربط سلة/زد',
  },
  {
    id: 'morocco_local_cod',
    nameAr: 'موزعو الكاش أون ديليفري — الدار البيضاء وطنجة',
    nameEn: 'Morocco Local COD Suppliers',
    region: 'المغرب 🇲🇦',
    deliveryDays: '24 - 48 ساعة',
    moq: '5 - 20 قطعة',
    currency: 'MAD',
    whatsapp: 'https://wa.me/212600000001',
    portalUrl: 'https://www.cod.network',
    specialtyAr: 'مخزون جاهز داخل المغرب مع شركات توصيل COD متخصصة',
  },
  {
    id: 'alibaba_direct',
    nameAr: 'علي بابا — شحن مباشر للمستودعات العربية',
    nameEn: 'Alibaba Direct Sourcing',
    region: 'الصين -> 22 دولة عربية',
    deliveryDays: '7 - 14 يوم شحن جوي',
    moq: '20 - 100 قطعة',
    currency: 'USD',
    whatsapp: 'https://wa.me/861300000000',
    portalUrl: 'https://www.alibaba.com',
    specialtyAr: 'أقل تكلفة مصنع عند التوسع + تخصيص التغليف والعلامة التجارية',
  },
];
