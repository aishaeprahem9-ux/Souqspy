export const WHITE_LABEL_ACTIVATION_CREDIT_COST = 1;
export const ARABIC_PDF_EXPORT_CREDIT_COST = 0.5;

export function roundAgencyCredits(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export function formatAgencyCredit(value: number): string {
  const rounded = roundAgencyCredits(value);
  return Number.isInteger(rounded) ? `${rounded}.0` : String(rounded);
}

export function buildWhiteLabelInsufficientMessage(): string {
  return 'رصيدك مش كفاية، محتاج 1 كريديت لتفعيل White Label';
}

export function buildWhiteLabelAdminMessage(): string {
  return 'أنت ADMIN - مجاني لك - لو كنت مستخدم عادي كانت هتكلف 1 كريديت';
}

export function buildWhiteLabelSuccessMessage(params: {
  isAlreadyActivated: boolean;
  isAdminOrUnlimited: boolean;
  remainingCredits: number;
}): string {
  if (params.isAlreadyActivated) {
    return 'تم تحديث اسم وكالتك مجاناً (مفعّل مسبقاً — لم يتم خصم أي كريديت).';
  }
  if (params.isAdminOrUnlimited) {
    return buildWhiteLabelAdminMessage();
  }
  return `تم تفعيل وضع White Label وخصم ${WHITE_LABEL_ACTIVATION_CREDIT_COST} كريديت - رصيدك الحالي: ${formatAgencyCredit(params.remainingCredits)}`;
}

export function buildPdfInsufficientMessage(): string {
  return 'رصيدك مش كفاية';
}

export function buildPdfAdminMessage(): string {
  return 'أنت ADMIN - مجاني لك - لو كنت مستخدم عادي كانت هتكلف 0.5 كريديت';
}

export function buildPdfExportSuccessMessage(params: {
  isAdminOrUnlimited: boolean;
  remainingCredits: number;
}): string {
  if (params.isAdminOrUnlimited) {
    return buildPdfAdminMessage();
  }
  return `تم تنزيل تقرير PDF وخصم ${ARABIC_PDF_EXPORT_CREDIT_COST} كريديت - رصيدك الحالي: ${formatAgencyCredit(params.remainingCredits)}`;
}

export function formatArabicPdfFilename(agencyName: string, date: Date = new Date()): string {
  const rawName = String(agencyName || 'SouqSpy Agency')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  const safeAgency = rawName || 'SouqSpy-Agency';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `تقرير-${safeAgency}-${dd}-${mm}-${yyyy}.pdf`;
}

export function escapePdfHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ArabicPdfTopAdRow {
  advertiserName: string;
  countryLabel: string;
  platform: string;
  daysRunning: number;
  priceText: string;
}

export interface ArabicPdfReportData {
  lang?: string;
  agencyTitle: string;
  clientName?: string;
  recommendation?: string;
  userIdentifier: string;
  dateLabel: string;
  validUntilLabel?: string;
  analyzedAdsCount: number;
  favoritesCount: number;
  competitorsCount: number;
  connectedStoresCount: number;
  subscriptionsCount: number;
  topAds: ArabicPdfTopAdRow[];
}

interface PdfLabels {
  dir: 'rtl' | 'ltr';
  title: string;
  preparedFor: string;
  date: string;
  validUntil: string;
  analyzedAds: string;
  favorites: string;
  competitors: string;
  connectedStores: string;
  recommendationTitle: string;
  emptyAds: string;
  daysUnit: string;
}

const PDF_LABELS_BY_LANG: Record<string, PdfLabels> = {
  ar: {
    dir: 'rtl',
    title: 'تقرير تحليل السوق والمنافسين التنفيذي',
    preparedFor: 'مُعد خصيصاً لـ',
    date: 'التاريخ',
    validUntil: 'صالح حتى',
    analyzedAds: 'الإعلانات المحللة',
    favorites: 'المفضلة المحفوظة',
    competitors: 'المنافسون المراقبون',
    connectedStores: 'المتاجر المتصلة',
    recommendationTitle: 'توصية الوكالة',
    emptyAds: 'لا توجد إعلانات مسحوبة بعد لإدراجها في التقرير.',
    daysUnit: 'يوم',
  },
  de: {
    dir: 'ltr',
    title: 'Markt- und Wettbewerbsanalysebericht',
    preparedFor: 'Erstellt für',
    date: 'Datum',
    validUntil: 'Gültig bis',
    analyzedAds: 'Analysierte Anzeigen',
    favorites: 'Gespeicherte Favoriten',
    competitors: 'Beobachtete Wettbewerber',
    connectedStores: 'Verbundene Shops',
    recommendationTitle: 'Agentur-Empfehlung',
    emptyAds: 'Noch keine Anzeigen für diesen Bericht verfügbar.',
    daysUnit: 'Tage',
  },
  fr: {
    dir: 'ltr',
    title: 'Rapport Exécutif d’Analyse du Marché',
    preparedFor: 'Préparé pour',
    date: 'Date',
    validUntil: 'Valide jusqu’au',
    analyzedAds: 'Annonces analysées',
    favorites: 'Favoris enregistrés',
    competitors: 'Concurrents suivis',
    connectedStores: 'Boutiques connectées',
    recommendationTitle: 'Recommandation',
    emptyAds: 'Aucune annonce disponible pour ce rapport.',
    daysUnit: 'jours',
  },
  es: {
    dir: 'ltr',
    title: 'Informe Ejecutivo de Mercado y Competencia',
    preparedFor: 'Preparado para',
    date: 'Fecha',
    validUntil: 'Válido hasta',
    analyzedAds: 'Anuncios analizados',
    favorites: 'Favoritos guardados',
    competitors: 'Competidores seguidos',
    connectedStores: 'Tiendas conectadas',
    recommendationTitle: 'Recomendación',
    emptyAds: 'Aún no hay anuncios para incluir en el informe.',
    daysUnit: 'días',
  },
  pt: {
    dir: 'ltr',
    title: 'Relatório Executivo de Mercado e Concorrência',
    preparedFor: 'Preparado para',
    date: 'Data',
    validUntil: 'Válido até',
    analyzedAds: 'Anúncios analisados',
    favorites: 'Favoritos salvos',
    competitors: 'Concorrentes monitorados',
    connectedStores: 'Lojas conectadas',
    recommendationTitle: 'Recomendação',
    emptyAds: 'Nenhum anúncio disponível para este relatório.',
    daysUnit: 'dias',
  },
  tr: {
    dir: 'ltr',
    title: 'Pazar ve Rakip Analizi Raporu',
    preparedFor: 'Hazırlanan',
    date: 'Tarih',
    validUntil: 'Geçerlilik',
    analyzedAds: 'Analiz edilen reklamlar',
    favorites: 'Favoriler',
    competitors: 'Takip edilen rakipler',
    connectedStores: 'Bağlı mağazalar',
    recommendationTitle: 'Ajans Önerisi',
    emptyAds: 'Rapor için henüz reklam bulunamadı.',
    daysUnit: 'gün',
  },
  en: {
    dir: 'ltr',
    title: 'Executive Market & Competitor Analysis Report',
    preparedFor: 'Prepared for',
    date: 'Date',
    validUntil: 'Valid until',
    analyzedAds: 'Analyzed Ads',
    favorites: 'Saved Favorites',
    competitors: 'Tracked Competitors',
    connectedStores: 'Connected Stores',
    recommendationTitle: 'Agency Recommendation',
    emptyAds: 'No ads available yet for this report.',
    daysUnit: 'days',
  },
};

/**
 * Generates an inline-styled (pure hex/rgb, zero oklch) HTML fragment for
 * high-DPI html2canvas -> jsPDF export in any supported language.
 */
export function buildArabicPdfReportHtml(data: ArabicPdfReportData): string {
  const code = (data.lang || 'ar').toLowerCase();
  const labels = PDF_LABELS_BY_LANG[code] || (code === 'ur' || code === 'fa' ? PDF_LABELS_BY_LANG.ar : PDF_LABELS_BY_LANG.en);
  const textAlign = labels.dir === 'rtl' ? 'right' : 'left';
  const oppAlign = labels.dir === 'rtl' ? 'left' : 'right';
  const agency = escapePdfHtml(data.agencyTitle || 'SouqSpy Agency');
  const client = data.clientName?.trim() ? escapePdfHtml(data.clientName.trim()) : '';
  const rec = data.recommendation?.trim() ? escapePdfHtml(data.recommendation.trim()) : '';
  const userId = escapePdfHtml(data.userIdentifier);
  const dateLabel = escapePdfHtml(data.dateLabel);
  const validUntil = data.validUntilLabel?.trim() ? escapePdfHtml(data.validUntilLabel.trim()) : '';

  const rowsHtml =
    data.topAds.length === 0
      ? `<tr><td colspan="5" style="padding:18px;text-align:center;color:#64748b;font-size:13px;">${labels.emptyAds}</td></tr>`
      : data.topAds
          .map(
            (row, idx) => `
          <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};border-bottom:1px solid #e2e8f0;">
            <td style="padding:10px 12px;text-align:${textAlign};font-weight:700;color:#0f172a;font-size:12px;">${escapePdfHtml(row.advertiserName)}</td>
            <td style="padding:10px 12px;text-align:${textAlign};color:#475569;font-size:12px;">${escapePdfHtml(row.countryLabel)}</td>
            <td style="padding:10px 12px;text-align:${textAlign};color:#475569;font-size:12px;">${escapePdfHtml(row.platform)}</td>
            <td style="padding:10px 12px;text-align:${oppAlign};font-weight:700;color:#047857;font-size:12px;direction:ltr;">${escapePdfHtml(`${row.daysRunning} ${labels.daysUnit}`)}</td>
            <td style="padding:10px 12px;text-align:${oppAlign};font-weight:600;color:#0f172a;font-size:12px;direction:ltr;">${escapePdfHtml(row.priceText)}</td>
          </tr>`
          )
          .join('');

  return `
<div dir="${labels.dir}" lang="${code}" style="width:794px;background:#ffffff;color:#0f172a;font-family:'Cairo','Inter','Segoe UI',Tahoma,Arial,sans-serif;padding:38px 40px;box-sizing:border-box;line-height:1.55;">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:20px;border-bottom:2px solid #0f172a;margin-bottom:24px;">
    <div>
      <div style="font-size:13px;font-weight:800;color:#047857;margin-bottom:6px;">${agency}</div>
      <div style="font-size:24px;font-weight:800;color:#0f172a;margin:0;">${labels.title}</div>
      ${client ? `<div style="font-size:14px;font-weight:600;color:#334155;margin-top:8px;">${labels.preparedFor}: ${client}</div>` : ''}
    </div>
    <div style="text-align:${oppAlign};font-size:12px;color:#475569;line-height:1.7;">
      <div style="font-family:monospace;font-weight:700;color:#0f172a;">${userId}</div>
      <div>${labels.date}: ${dateLabel}</div>
      ${validUntil ? `<div>${labels.validUntil}: ${validUntil}</div>` : ''}
    </div>
  </div>

  <table style="width:100%;border-collapse:separate;border-spacing:10px 0;margin:0 -10px 24px -10px;">
    <tr>
      <td style="width:25%;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px;text-align:${textAlign};vertical-align:top;">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:6px;">${labels.analyzedAds}</div>
        <div style="font-size:26px;font-weight:800;color:#0f172a;font-family:monospace;">${data.analyzedAdsCount}</div>
      </td>
      <td style="width:25%;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px;text-align:${textAlign};vertical-align:top;">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:6px;">${labels.favorites}</div>
        <div style="font-size:26px;font-weight:800;color:#0f172a;font-family:monospace;">${data.favoritesCount}</div>
      </td>
      <td style="width:25%;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px;text-align:${textAlign};vertical-align:top;">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:6px;">${labels.competitors}</div>
        <div style="font-size:26px;font-weight:800;color:#0f172a;font-family:monospace;">${data.competitorsCount}</div>
      </td>
      <td style="width:25%;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px;text-align:${textAlign};vertical-align:top;">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:6px;">${labels.connectedStores}</div>
        <div style="font-size:26px;font-weight:800;color:#0f172a;font-family:monospace;">${data.connectedStoresCount}</div>
      </td>
    </tr>
  </table>

  ${
    rec
      ? `<div style="background:#ecfdf5;border:1px solid #6ee7b7;border-radius:10px;padding:16px;margin-bottom:24px;">
          <div style="font-size:12px;font-weight:800;color:#065f46;margin-bottom:6px;">${labels.recommendationTitle}</div>
          <div style="font-size:13px;color:#0f172a;line-height:1.7;">${rec}</div>
        </div>`
      : ''
  }

  <div style="margin-bottom:26px;">
    <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:12px;">أقوى الإعلانات المرصودة حسب مدة التشغيل</div>
    <table style="width:100%;border-collapse:collapse;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;">
      <thead>
        <tr style="background:#f1f5f9;border-bottom:1px solid #cbd5e1;">
          <th style="padding:10px 12px;text-align:right;font-size:12px;font-weight:800;color:#334155;">المعلن</th>
          <th style="padding:10px 12px;text-align:right;font-size:12px;font-weight:800;color:#334155;">الدولة</th>
          <th style="padding:10px 12px;text-align:right;font-size:12px;font-weight:800;color:#334155;">المنصة</th>
          <th style="padding:10px 12px;text-align:left;font-size:12px;font-weight:800;color:#334155;">أيام التشغيل</th>
          <th style="padding:10px 12px;text-align:left;font-size:12px;font-weight:800;color:#334155;">السعر</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  </div>

  <div style="padding-top:16px;border-top:1px solid #cbd5e1;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#475569;font-weight:600;">
    <span>صادر عن ${agency}</span>
    <span>عدد الاشتراكات المسجلة: ${data.subscriptionsCount}</span>
  </div>
</div>
`.trim();
}
