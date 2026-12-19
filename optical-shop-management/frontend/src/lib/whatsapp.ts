import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type { Invoice, Prescription, RxType } from '@/types/api';

export interface WhatsAppShopInfo {
  shopName: string;
  watermarkText?: string | null;
  signatureText?: string | null;
  phone?: string | null;
  alternatePhone?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
}

export interface EyeMeasurement {
  sph: string;
  cyl: string;
  axis: string;
  va: string;
}

export interface ShareablePrescription {
  prescriptionCode?: string | null;
  prescriptionDate?: string | null;
  rxType?: RxType | string | null;
  doctorName?: string | null;
  odDv: EyeMeasurement;
  odNv: EyeMeasurement;
  odAdd: string;
  osDv: EyeMeasurement;
  osNv: EyeMeasurement;
  osAdd: string;
  pd: string;
  nearPd: string;
  odPd?: string;
  osPd?: string;
  lensRecommendation?: string | null;
  notes?: string | null;
}

export interface RxGridValues {
  rxType: RxType;
  odDvSph: string;
  odDvCyl: string;
  odDvAxis: string;
  odDvVa: string;
  odNvSph: string;
  odNvCyl: string;
  odNvAxis: string;
  odNvVa: string;
  odAdd: string;
  osDvSph: string;
  osDvCyl: string;
  osDvAxis: string;
  osDvVa: string;
  osNvSph: string;
  osNvCyl: string;
  osNvAxis: string;
  osNvVa: string;
  osAdd: string;
  pd: string;
  nearPd: string;
  notes: string;
}

export function formatWhatsAppPhone(
  rawPhone?: string | null
): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  let normalized = digits;
  if (digits.length === 11 && digits.startsWith('0')) {
    normalized = `91${digits.slice(1)}`;
  } else if (digits.length === 10) {
    normalized = `91${digits}`;
  } else if (digits.length === 12 && digits.startsWith('91')) {
    normalized = digits;
  }
  return /^91[6-9]\d{9}$/.test(normalized) ? normalized : null;
}

export function formatDateDDMMYYYY(rawDate?: string | null): string {
  if (!rawDate) return '';
  const datePart = rawDate.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatNumberPct(raw: number): string {
  const rounded = Math.round((raw + Number.EPSILON) * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatDiopterString(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return trimmed;
  if (parsed === 0) return '0.00';
  return parsed > 0 ? `+${parsed.toFixed(2)}` : parsed.toFixed(2);
}

function computeNvSphString(dvRaw: string, addRaw: string): string {
  if (!dvRaw || !addRaw) return '';
  const dv = Number(dvRaw);
  const add = Number(addRaw);
  if (!Number.isFinite(dv) || !Number.isFinite(add)) return '';
  const sum = Math.round((dv + add + Number.EPSILON) * 100) / 100;
  if (sum === 0) return '0.00';
  return sum > 0 ? `+${sum.toFixed(2)}` : sum.toFixed(2);
}

function splitVaParts(va: string | null | undefined): { dv: string; nv: string } {
  if (!va) return { dv: '', nv: '' };
  const parts = va.split('·').map((s) => s.trim());
  if (parts.length >= 2) {
    return { dv: parts[0] ?? '', nv: parts[1] ?? '' };
  }
  return { dv: va.trim(), nv: '' };
}

export function prescriptionToShareable(
  rx: Prescription
): ShareablePrescription {
  const odVaParts = splitVaParts(rx.odVa);
  const osVaParts = splitVaParts(rx.osVa);
  const isReadingOnly =
    rx.rxType === 'READING' && rx.odAdd === null && rx.osAdd === null;

  const odDvSph = isReadingOnly ? '' : formatDiopterString(rx.odSph);
  const odDvCyl = isReadingOnly ? '' : formatDiopterString(rx.odCyl);
  const odDvAxis = isReadingOnly
    ? ''
    : rx.odAxis !== null && rx.odAxis !== undefined
      ? String(rx.odAxis)
      : '';
  const odAdd = formatDiopterString(rx.odAdd);
  const odNvSph = isReadingOnly
    ? formatDiopterString(rx.odSph)
    : computeNvSphString(odDvSph, odAdd);

  const osDvSph = isReadingOnly ? '' : formatDiopterString(rx.osSph);
  const osDvCyl = isReadingOnly ? '' : formatDiopterString(rx.osCyl);
  const osDvAxis = isReadingOnly
    ? ''
    : rx.osAxis !== null && rx.osAxis !== undefined
      ? String(rx.osAxis)
      : '';
  const osAdd = formatDiopterString(rx.osAdd);
  const osNvSph = isReadingOnly
    ? formatDiopterString(rx.osSph)
    : computeNvSphString(osDvSph, osAdd);

  return {
    prescriptionCode: rx.prescriptionCode,
    prescriptionDate: rx.prescriptionDate,
    rxType: rx.rxType,
    doctorName: rx.doctorName,
    odDv: {
      sph: odDvSph,
      cyl: odDvCyl,
      axis: odDvAxis,
      va: odVaParts.dv,
    },
    odNv: {
      sph: odNvSph,
      cyl: odNvSph ? (isReadingOnly ? formatDiopterString(rx.odCyl) : odDvCyl) : '',
      axis: odNvSph
        ? isReadingOnly
          ? rx.odAxis !== null && rx.odAxis !== undefined
            ? String(rx.odAxis)
            : ''
          : odDvAxis
        : '',
      va: odVaParts.nv,
    },
    odAdd,
    osDv: {
      sph: osDvSph,
      cyl: osDvCyl,
      axis: osDvAxis,
      va: osVaParts.dv,
    },
    osNv: {
      sph: osNvSph,
      cyl: osNvSph ? (isReadingOnly ? formatDiopterString(rx.osCyl) : osDvCyl) : '',
      axis: osNvSph
        ? isReadingOnly
          ? rx.osAxis !== null && rx.osAxis !== undefined
            ? String(rx.osAxis)
            : ''
          : osDvAxis
        : '',
      va: osVaParts.nv,
    },
    osAdd,
    pd: rx.pd ? String(rx.pd) : '',
    nearPd: rx.nearPd ? String(rx.nearPd) : '',
    odPd: rx.odPd ? String(rx.odPd) : '',
    osPd: rx.osPd ? String(rx.osPd) : '',
    lensRecommendation: rx.lensRecommendation,
    notes: rx.notes,
  };
}

export function counterGridToShareable(
  rx: RxGridValues,
  date: string,
  prescriptionCode?: string | null
): ShareablePrescription {
  return {
    prescriptionCode: prescriptionCode ?? null,
    prescriptionDate: date,
    rxType: rx.rxType,
    odDv: {
      sph: rx.odDvSph.trim(),
      cyl: rx.odDvCyl.trim(),
      axis: rx.odDvAxis.trim(),
      va: rx.odDvVa.trim(),
    },
    odNv: {
      sph: rx.odNvSph.trim(),
      cyl: rx.odNvCyl.trim(),
      axis: rx.odNvAxis.trim(),
      va: rx.odNvVa.trim(),
    },
    odAdd: rx.odAdd.trim(),
    osDv: {
      sph: rx.osDvSph.trim(),
      cyl: rx.osDvCyl.trim(),
      axis: rx.osDvAxis.trim(),
      va: rx.osDvVa.trim(),
    },
    osNv: {
      sph: rx.osNvSph.trim(),
      cyl: rx.osNvCyl.trim(),
      axis: rx.osNvAxis.trim(),
      va: rx.osNvVa.trim(),
    },
    osAdd: rx.osAdd.trim(),
    pd: rx.pd.trim(),
    nearPd: rx.nearPd.trim(),
    notes: rx.notes.trim() || null,
  };
}

function hasEyeMeasurement(eye: EyeMeasurement): boolean {
  return Boolean(eye.sph || eye.cyl || eye.axis || eye.va);
}

export function hasShareableRxData(rx: ShareablePrescription): boolean {
  return (
    hasEyeMeasurement(rx.odDv) ||
    hasEyeMeasurement(rx.odNv) ||
    hasEyeMeasurement(rx.osDv) ||
    hasEyeMeasurement(rx.osNv) ||
    Boolean(rx.odAdd || rx.osAdd || rx.pd || rx.nearPd || rx.notes)
  );
}

function isShareablePrescription(
  input: Prescription | ShareablePrescription
): input is ShareablePrescription {
  return 'odDv' in input;
}

export function resolveShopPhones(
  shopInfo?: WhatsAppShopInfo | null
): string {
  if (!shopInfo) return '';
  return [shopInfo.phone, shopInfo.alternatePhone]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' / ');
}

export function resolveShopAddress(
  shopInfo?: WhatsAppShopInfo | null
): string {
  if (!shopInfo) return '';
  return [
    shopInfo.addressLine1,
    shopInfo.addressLine2,
    shopInfo.city,
    shopInfo.pincode ? `${shopInfo.state ?? ''} ${shopInfo.pincode}`.trim() : shopInfo.state,
  ]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(', ');
}

export function buildInvoiceWhatsAppMessage(
  invoice: Invoice,
  shopInfo?: WhatsAppShopInfo | null
): string {
  const snapshot = invoice.shopSnapshot;
  const shopName = (
    shopInfo?.shopName ||
    snapshot.shopName ||
    'VISION + OPTICIAN'
  )
    .trim()
    .toUpperCase();
  const shopPhone = resolveShopPhones({
    shopName,
    phone: shopInfo?.phone ?? snapshot.phone,
    alternatePhone: shopInfo?.alternatePhone ?? snapshot.alternatePhone,
  });

  const lines: string[] = [`*${shopName}*`];
  if (shopPhone) {
    lines.push(`Phone: ${shopPhone}`);
  }
  lines.push('');
  lines.push(`Invoice No: *${invoice.invoiceNumber}*`);
  lines.push(`Date: ${formatDateDDMMYYYY(invoice.invoiceDate)}`);
  lines.push(`Customer: ${invoice.customerSnapshot.name}`);

  const items = invoice.items ?? [];
  if (items.length > 0) {
    lines.push('');
    lines.push('*Items:*');
    items.forEach((item, idx) => {
      const desc = item.description.replace(/\s*\n\s*/g, ' ').trim();
      const pctNum = Number(item.discountPercent ?? 0);
      const discText =
        Number.isFinite(pctNum) && pctNum > 0
          ? ` (${formatNumberPct(pctNum)}% off)`
          : '';
      lines.push(
        `${idx + 1}. ${desc} (x${item.quantity}) - ₹${item.lineTotal}${discText}`
      );
    });
  }

  lines.push('');
  lines.push(`*Total: ₹${invoice.totalAmount}*`);
  lines.push(`Paid: ₹${invoice.amountPaid}`);
  lines.push(`*Due Amt: ₹${invoice.balanceDue}*`);

  const deliveryRaw = invoice.deliveryDate ?? invoice.dueDate;
  if (deliveryRaw) {
    lines.push(`Delivery Date: ${formatDateDDMMYYYY(deliveryRaw)}`);
  }

  const remark = (invoice.remark ?? invoice.notes)?.trim();
  if (remark) {
    lines.push(`Remark: ${remark}`);
  }

  lines.push('');
  lines.push(`Thank you for visiting ${shopName}!`);
  return lines.join('\n');
}

function formatEyePowerLine(
  label: 'DV' | 'NV',
  eye: EyeMeasurement
): string | null {
  const parts: string[] = [];
  if (eye.sph) parts.push(`SPH ${eye.sph}`);
  if (eye.cyl) parts.push(`CYL ${eye.cyl}`);
  if (eye.axis) parts.push(`AXIS ${eye.axis}°`);
  if (eye.va) parts.push(`VA ${eye.va}`);
  if (parts.length === 0) return null;
  return `${label}: ${parts.join(' | ')}`;
}

export function buildPrescriptionWhatsAppMessage(
  rxInput: Prescription | ShareablePrescription,
  customer: { name: string; phone?: string | null },
  shopInfo?: WhatsAppShopInfo | null
): string {
  const rx = isShareablePrescription(rxInput)
    ? rxInput
    : prescriptionToShareable(rxInput);
  const shopName = (shopInfo?.shopName || 'VISION + OPTICIAN')
    .trim()
    .toUpperCase();
  const shopPhone = resolveShopPhones(shopInfo);

  const lines: string[] = [`*${shopName}* — *Eye Prescription*`];
  if (shopPhone) {
    lines.push(`Phone: ${shopPhone}`);
  }

  lines.push('');
  const metaParts = [`Customer: ${customer.name}`];
  if (rx.prescriptionCode) {
    metaParts.push(`Rx No: ${rx.prescriptionCode}`);
  }
  const formattedDate = formatDateDDMMYYYY(rx.prescriptionDate);
  if (formattedDate) {
    metaParts.push(`Date: ${formattedDate}`);
  }
  lines.push(metaParts.join(' | '));

  if (rx.rxType) {
    lines.push(`Type: ${rx.rxType}`);
  }

  const reLines = [
    formatEyePowerLine('DV', rx.odDv),
    formatEyePowerLine('NV', rx.odNv),
  ].filter((v): v is string => v !== null);
  if (reLines.length > 0) {
    lines.push('');
    lines.push('*Right Eye (RE / OD):*');
    lines.push(...reLines);
  }

  const leLines = [
    formatEyePowerLine('DV', rx.osDv),
    formatEyePowerLine('NV', rx.osNv),
  ].filter((v): v is string => v !== null);
  if (leLines.length > 0) {
    lines.push('');
    lines.push('*Left Eye (LE / OS):*');
    lines.push(...leLines);
  }

  const addParts: string[] = [];
  if (rx.odAdd) addParts.push(`RE ${rx.odAdd}`);
  if (rx.osAdd) addParts.push(`LE ${rx.osAdd}`);
  if (addParts.length > 0) {
    lines.push('');
    lines.push(`ADD: ${addParts.join(' / ')}`);
  }

  const pdParts: string[] = [];
  if (rx.pd) pdParts.push(`PD: ${rx.pd} mm`);
  if (rx.nearPd) pdParts.push(`Near PD: ${rx.nearPd} mm`);
  if (pdParts.length > 0) {
    lines.push(pdParts.join(' | '));
  }

  const lensRec = rx.lensRecommendation?.trim();
  if (lensRec) {
    lines.push(`Lens: ${lensRec}`);
  }

  const notes = rx.notes?.trim();
  if (notes) {
    lines.push(`Notes: ${notes}`);
  }

  lines.push('');
  lines.push(`Thank you for visiting ${shopName}!`);
  return lines.join('\n');
}

export function openWhatsAppChat(
  phone: string,
  message?: string | null
): Window | null {
  const digits = phone.replace(/\D/g, '');
  if (!digits) {
    return null;
  }
  const url = message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`;
  return window.open(url, '_blank', 'noopener,noreferrer');
}

export function waitForNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

export type PdfShareStatus =
  | 'shared'
  | 'cancelled'
  | 'gesture_expired'
  | 'downloaded_only';

export async function shareExistingPdfFile(
  pdfFile: File,
  title: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    !navigator.canShare?.({ files: [pdfFile] })
  ) {
    return 'unsupported';
  }

  try {
    await navigator.share({ files: [pdfFile], title });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export async function shareOrDownloadCardPdf(
  element: HTMLElement,
  fileBaseName: string,
  phone?: string | null,
  caption?: string
): Promise<{
  status: PdfShareStatus;
  file: File;
}> {
  const dataUrl = await toPng(element, {
    pixelRatio: 1.75,
    backgroundColor: '#ffffff',
    cacheBust: true,
  });

  if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
    throw new Error('Could not render PNG snapshot for PDF export.');
  }

  const probe = new jsPDF({ unit: 'mm', format: 'a4' });
  const props = probe.getImageProperties(dataUrl);
  const imgWidth = props.width || element.offsetWidth || 680;
  const imgHeight = props.height || element.offsetHeight || 460;

  const pageWidthMm = 210;
  const marginMm = 6;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const contentHeightMm = (contentWidthMm * imgHeight) / imgWidth;
  const pageHeightMm = Math.max(contentHeightMm + marginMm * 2, 40);
  const orientation = pageWidthMm > pageHeightMm ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [pageWidthMm, pageHeightMm],
    compress: true,
  });

  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageWidthMm, pageHeightMm, 'F');
  pdf.addImage(
    dataUrl,
    'PNG',
    marginMm,
    marginMm,
    contentWidthMm,
    contentHeightMm,
    undefined,
    'FAST'
  );

  const rawBlob = pdf.output('blob');
  const pdfBlob =
    rawBlob.type === 'application/pdf'
      ? rawBlob
      : new Blob([rawBlob], { type: 'application/pdf' });

  const safeName = fileBaseName.replace(/[^a-zA-Z0-9_-]+/g, '-');
  const fileName = `${safeName}.pdf`;
  const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

  const objectUrl = URL.createObjectURL(pdfBlob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  const shareData: ShareData = { files: [pdfFile], title: safeName };
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    navigator.canShare?.({ files: [pdfFile] })
  ) {
    try {
      await navigator.share(shareData);
      return { status: 'shared', file: pdfFile };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'cancelled', file: pdfFile };
      }
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return { status: 'gesture_expired', file: pdfFile };
      }
    }
  }

  const validPhone = formatWhatsAppPhone(phone);
  if (validPhone) {
    openWhatsAppChat(validPhone, caption);
  }

  return { status: 'downloaded_only', file: pdfFile };
}
