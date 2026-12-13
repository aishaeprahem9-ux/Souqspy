import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  buildArabicPdfReportHtml,
  formatArabicPdfFilename,
  type ArabicPdfReportData,
} from './agencyBilling';

export interface GeneratedArabicPdfResult {
  blob: Blob;
  blobUrl: string;
  filename: string;
  byteLength: number;
}

export async function exportArabicReportToRealPdf(
  data: ArabicPdfReportData,
  options?: { date?: Date; autoDownload?: boolean }
): Promise<GeneratedArabicPdfResult> {
  const filename = formatArabicPdfFilename(data.agencyTitle, options?.date ?? new Date());
  const html = buildArabicPdfReportHtml(data);

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = '794px';
  host.style.zIndex = '-1';
  host.style.background = '#ffffff';
  host.setAttribute('aria-hidden', 'true');
  host.innerHTML = html;
  document.body.appendChild(host);

  try {
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    }

    const target = (host.firstElementChild as HTMLElement) || host;
    const canvas = await html2canvas(target, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      windowWidth: 794,
    });

    if (!canvas || canvas.width === 0 || canvas.height === 0) {
      throw new Error('CANVAS_RENDER_EMPTY');
    }

    const imgData = canvas.toDataURL('image/png', 1.0);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const marginMm = 8;
    const usableWidthMm = pageWidthMm - marginMm * 2;
    const imgHeightMm = (canvas.height * usableWidthMm) / canvas.width;

    let heightLeft = imgHeightMm;
    let positionY = marginMm;

    pdf.addImage(imgData, 'PNG', marginMm, positionY, usableWidthMm, imgHeightMm, undefined, 'FAST');
    heightLeft -= pageHeightMm - marginMm * 2;

    while (heightLeft > 0) {
      pdf.addPage();
      positionY = marginMm - (imgHeightMm - heightLeft);
      pdf.addImage(imgData, 'PNG', marginMm, positionY, usableWidthMm, imgHeightMm, undefined, 'FAST');
      heightLeft -= pageHeightMm - marginMm * 2;
    }

    pdf.setProperties({
      title: filename.replace(/\.pdf$/i, ''),
      author: data.agencyTitle || 'SouqSpy Agency',
      subject: 'تقرير تحليل السوق والمنافسين التنفيذي',
      creator: data.agencyTitle || 'SouqSpy Agency',
    });

    const blob = pdf.output('blob');
    if (!blob || blob.size === 0) {
      throw new Error('PDF_BLOB_EMPTY');
    }

    const blobUrl = URL.createObjectURL(blob);

    if (options?.autoDownload !== false) {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    return {
      blob,
      blobUrl,
      filename,
      byteLength: blob.size,
    };
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}
