import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  History,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { CounterPrintInvoiceModal } from '@/components/counter/CounterPrintInvoiceModal';
import { CustomerHistoryDrawer } from '@/components/counter/CustomerHistoryDrawer';
import {
  SmartAlphabetCombobox,
  type ComboboxOption,
} from '@/components/masters/SmartAlphabetCombobox';
import { PrescriptionShareCard } from '@/components/whatsapp/PrescriptionShareCard';
import { WhatsAppSendButton } from '@/components/whatsapp/WhatsAppSendButton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/useDebounce';
import { cn } from '@/lib/utils';
import {
  RX_FIELD_ORDER,
  advanceRxFocus,
  type RxFieldKey,
} from '@/lib/rxNavigation';
import {
  buildPrescriptionWhatsAppMessage,
  counterGridToShareable,
  hasShareableRxData,
} from '@/lib/whatsapp';
import { api, getApiErrorMessage } from '@/services/api';
import {
  checkoutCounter,
  counterQueryKeys,
  fetchCounterContext,
  lookupCounterCustomers,
} from '@/services/counter';
import {
  colorToComboboxOption,
  createMasterColor,
  createMasterItem,
  createMasterPower,
  fetchMasterColors,
  fetchMasterItems,
  fetchMasterPowers,
  masterItemToComboboxOption,
  masterQueryKeys,
  powerToComboboxOption,
} from '@/services/masters';
import type {
  CounterLookupCustomer,
  CustomerInvoicesResponse,
  CustomerProfileResponse,
  Invoice,
  InvoiceItemType,
  NameMasterItem,
  PowerMasterType,
  Prescription,
  RxType,
} from '@/types/api';

interface RxGridState {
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

interface CounterLineRow {
  localId: string;
  masterItemId: string | null;
  itemType: InvoiceItemType;
  description: string;
  color: string;
  hsnSac: string;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxRate: string;
}

function computeLineItemTotals(
  qty: number,
  price: number,
  discountPctRaw: number,
  taxRateRaw: number
) {
  const gross = round2(Math.max(0, qty) * Math.max(0, price));
  const safePct = Math.min(
    100,
    Math.max(0, Number.isFinite(discountPctRaw) ? discountPctRaw : 0)
  );
  const discAmt = round2((gross * safePct) / 100);
  const taxable = round2(Math.max(0, gross - discAmt));
  const halfGst =
    Math.max(0, Number.isFinite(taxRateRaw) ? taxRateRaw : 0) / 2;
  const cgstAmt = round2((taxable * halfGst) / 100);
  const sgstAmt = round2((taxable * halfGst) / 100);
  const tax = round2(cgstAmt + sgstAmt);
  const amount = round2(taxable + tax);
  return { gross, discAmt, taxable, tax, amount };
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatDiopterNumber(num: number): string {
  const rounded = Math.round(num * 100) / 100;
  if (Object.is(rounded, -0) || rounded === 0) return '0.00';
  return rounded > 0 ? `+${rounded.toFixed(2)}` : rounded.toFixed(2);
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : Number.NaN;
}

function computeNvSphFromDvAndAdd(dvRaw: string, addRaw: string): string {
  const dv = parseOptionalNumber(dvRaw);
  const add = parseOptionalNumber(addRaw);
  if (dv === null || add === null || Number.isNaN(dv) || Number.isNaN(add)) {
    return '';
  }
  return formatDiopterNumber(dv + add);
}

function createEmptyRxState(): RxGridState {
  return {
    rxType: 'SPECTACLES',
    odDvSph: '',
    odDvCyl: '',
    odDvAxis: '',
    odDvVa: '',
    odNvSph: '',
    odNvCyl: '',
    odNvAxis: '',
    odNvVa: '',
    odAdd: '',
    osDvSph: '',
    osDvCyl: '',
    osDvAxis: '',
    osDvVa: '',
    osNvSph: '',
    osNvCyl: '',
    osNvAxis: '',
    osNvVa: '',
    osAdd: '',
    pd: '',
    nearPd: '',
    notes: '',
  };
}

function createEmptyRow(defaultTaxRate = '0'): CounterLineRow {
  return {
    localId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    masterItemId: null,
    itemType: 'FRAME',
    description: '',
    color: '',
    hsnSac: '',
    quantity: '1',
    unitPrice: '',
    discountPercent: '0',
    taxRate: defaultTaxRate,
  };
}

function splitVaParts(va: string | null): { dv: string; nv: string } {
  if (!va) return { dv: '', nv: '' };
  const parts = va.split('·').map((s) => s.trim());
  if (parts.length >= 2) {
    return { dv: parts[0] ?? '', nv: parts[1] ?? '' };
  }
  return { dv: va.trim(), nv: '' };
}

function mapPrescriptionToGrid(rx: Prescription): RxGridState {
  const odVaParts = splitVaParts(rx.odVa);
  const osVaParts = splitVaParts(rx.osVa);
  const isReadingOnly =
    rx.rxType === 'READING' && rx.odAdd === null && rx.osAdd === null;

  const odDvSph = isReadingOnly ? '' : (rx.odSph ?? '');
  const odDvCyl = isReadingOnly ? '' : (rx.odCyl ?? '');
  const odDvAxis = isReadingOnly
    ? ''
    : rx.odAxis !== null
      ? String(rx.odAxis)
      : '';
  const odAdd = rx.odAdd ?? '';
  const odNvSph = isReadingOnly
    ? (rx.odSph ?? '')
    : computeNvSphFromDvAndAdd(odDvSph, odAdd);

  const osDvSph = isReadingOnly ? '' : (rx.osSph ?? '');
  const osDvCyl = isReadingOnly ? '' : (rx.osCyl ?? '');
  const osDvAxis = isReadingOnly
    ? ''
    : rx.osAxis !== null
      ? String(rx.osAxis)
      : '';
  const osAdd = rx.osAdd ?? '';
  const osNvSph = isReadingOnly
    ? (rx.osSph ?? '')
    : computeNvSphFromDvAndAdd(osDvSph, osAdd);

  return {
    rxType: rx.rxType,
    odDvSph,
    odDvCyl,
    odDvAxis,
    odDvVa: odVaParts.dv,
    odNvSph,
    odNvCyl: isReadingOnly ? (rx.odCyl ?? '') : odDvCyl,
    odNvAxis: isReadingOnly
      ? rx.odAxis !== null
        ? String(rx.odAxis)
        : ''
      : odDvAxis,
    odNvVa: odVaParts.nv,
    odAdd,
    osDvSph,
    osDvCyl,
    osDvAxis,
    osDvVa: osVaParts.dv,
    osNvSph,
    osNvCyl: isReadingOnly ? (rx.osCyl ?? '') : osDvCyl,
    osNvAxis: isReadingOnly
      ? rx.osAxis !== null
        ? String(rx.osAxis)
        : ''
      : osDvAxis,
    osNvVa: osVaParts.nv,
    osAdd,
    pd: rx.pd ?? '',
    nearPd: rx.nearPd ?? '',
    notes: rx.notes ?? '',
  };
}

export function CounterPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const preloadedCustomerId = searchParams.get('customerId');

  const mobileInputRef = useRef<HTMLInputElement>(null);
  const lookupContainerRef = useRef<HTMLDivElement>(null);

  const [selectedCustomer, setSelectedCustomer] =
    useState<CounterLookupCustomer | null>(null);
  const [phone, setPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [address, setAddress] = useState('');
  const [preferredFrame, setPreferredFrame] = useState('');
  const [preferredLens, setPreferredLens] = useState('');
  const [preferredColor, setPreferredColor] = useState('');

  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupActiveIdx, setLookupActiveIdx] = useState(-1);

  const [billDate, setBillDate] = useState(getTodayDateString);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [customerState, setCustomerState] = useState('');

  const [rxCollapsed, setRxCollapsed] = useState(false);
  const [rx, setRx] = useState<RxGridState>(createEmptyRxState);

  const [rows, setRows] = useState<CounterLineRow[]>(() => [createEmptyRow('0')]);
  const [remark, setRemark] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');

  const [historyOpen, setHistoryOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
  const [printPrescription, setPrintPrescription] =
    useState<Prescription | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const rxShareCardRef = useRef<HTMLDivElement>(null);
  const rxContainerRef = useRef<HTMLElement>(null);
  const billingContainerRef = useRef<HTMLElement>(null);

  const advanceFocus = useCallback(
    (currentKey: RxFieldKey, direction: 1 | -1) => {
      advanceRxFocus({
        container: rxContainerRef.current,
        fieldOrder: RX_FIELD_ORDER,
        currentKey,
        direction,
        afterLastTarget: () =>
          billingContainerRef.current?.querySelector<HTMLElement>(
            '[data-counter-first-item="true"]'
          ) ?? null,
      });
    },
    []
  );

  const contextQuery = useQuery({
    queryKey: counterQueryKeys.context,
    queryFn: fetchCounterContext,
  });

  const shop = contextQuery.data?.shop;
  const hasGstin = shop?.hasGstin ?? false;

  useEffect(() => {
    if (shop?.state && !customerState) {
      setCustomerState(shop.state);
    }
  }, [shop?.state, customerState]);

  const masterItemsQuery = useQuery({
    queryKey: masterQueryKeys.items(),
    queryFn: () => fetchMasterItems(),
  });

  const colorsQuery = useQuery({
    queryKey: masterQueryKeys.colors(),
    queryFn: () => fetchMasterColors(),
  });

  const powersQuery = useQuery({
    queryKey: masterQueryKeys.powers(),
    queryFn: () => fetchMasterPowers(),
  });

  const debouncedLookupQuery = useDebounce(phone.trim(), 200);
  const lookupQuery = useQuery({
    queryKey: counterQueryKeys.lookup(debouncedLookupQuery),
    queryFn: () => lookupCounterCustomers(debouncedLookupQuery),
    enabled: lookupOpen && debouncedLookupQuery.length >= 1,
    staleTime: 10_000,
  });

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        lookupContainerRef.current &&
        !lookupContainerRef.current.contains(event.target as Node)
      ) {
        setLookupOpen(false);
        setLookupActiveIdx(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const applySelectedCustomer = useCallback((cust: CounterLookupCustomer) => {
    setSelectedCustomer(cust);
    setPhone(cust.phone);
    setCustomerName(cust.name);
    setAddress(cust.address ?? '');
    setPreferredFrame(cust.preferredFrame ?? '');
    setPreferredLens(cust.preferredLens ?? '');
    setPreferredColor(cust.preferredColor ?? '');
    setLookupOpen(false);
    setLookupActiveIdx(-1);
    setErrorMessage(null);
  }, []);

  useEffect(() => {
    if (!preloadedCustomerId) return;
    let cancelled = false;

    Promise.all([
      api.get<CustomerProfileResponse>(`/customers/${preloadedCustomerId}`),
      api.get<CustomerInvoicesResponse>(
        `/customers/${preloadedCustomerId}/invoices`
      ),
    ])
      .then(([profRes, invRes]) => {
        if (cancelled) return;
        const c = profRes.data.customer;
        applySelectedCustomer({
          id: c.id,
          customerCode: c.customerCode,
          name: c.name,
          phone: c.phone,
          address: c.address,
          city: c.city,
          pincode: c.pincode,
          preferredFrame: c.preferredFrame ?? null,
          preferredLens: c.preferredLens ?? null,
          preferredColor: c.preferredColor ?? null,
          prescriptionsCount: profRes.data.prescriptionsCount,
          invoicesCount: invRes.data.summary.totalInvoices,
          pendingDue: invRes.data.summary.totalOutstanding,
          latestPrescription: profRes.data.latestPrescription,
        });
      })
      .catch((err) => {
        if (!cancelled) setErrorMessage(getApiErrorMessage(err));
      });

    return () => {
      cancelled = true;
    };
  }, [preloadedCustomerId, applySelectedCustomer]);

  const activeMasterItems = masterItemsQuery.data?.items ?? [];
  const masterById = useMemo(
    () => new Map(activeMasterItems.map((i) => [i.id, i])),
    [activeMasterItems]
  );

  const allMasterOptions = useMemo(
    () => activeMasterItems.map((item) => masterItemToComboboxOption(item, true)),
    [activeMasterItems]
  );

  const frameOptions = useMemo(
    () =>
      activeMasterItems
        .filter((i) => i.itemType === 'FRAME')
        .map((i) => masterItemToComboboxOption(i)),
    [activeMasterItems]
  );

  const lensOptions = useMemo(
    () =>
      activeMasterItems
        .filter((i) => i.itemType === 'LENS')
        .map((i) => masterItemToComboboxOption(i)),
    [activeMasterItems]
  );

  const colorOptions = useMemo(
    () => (colorsQuery.data ?? []).map(colorToComboboxOption),
    [colorsQuery.data]
  );

  const { sphOptions, cylOptions, addOptions } = useMemo(() => {
    const list = powersQuery.data ?? [];
    const buildForType = (targetType: PowerMasterType) => {
      const sorted = [...list].sort((a, b) => {
        if (targetType === 'ADD') {
          const aPos = a.numericValue >= 0.75 && a.numericValue <= 3.5 ? 1 : 0;
          const bPos = b.numericValue >= 0.75 && b.numericValue <= 3.5 ? 1 : 0;
          if (aPos !== bPos) return bPos - aPos;
        }
        const aType = a.powerType === targetType ? 1 : 0;
        const bType = b.powerType === targetType ? 1 : 0;
        if (aType !== bType) return bType - aType;
        if (a.usageCount !== b.usageCount) return b.usageCount - a.usageCount;
        return Math.abs(a.numericValue) - Math.abs(b.numericValue);
      });
      return sorted.map(powerToComboboxOption);
    };

    return {
      sphOptions: buildForType('SPH'),
      cylOptions: buildForType('CYL'),
      addOptions: buildForType('ADD'),
    };
  }, [powersQuery.data]);

  const handleQuickAddPower =
    (powerType: PowerMasterType) => async (rawText: string) => {
      const parsed = Number(rawText.trim());
      if (!Number.isFinite(parsed) || parsed < -25 || parsed > 25) {
        throw new Error('Enter a valid power between -25.00 and +25.00');
      }
      const created = await createMasterPower({
        numericValue: parsed,
        powerType,
      });
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.powers() });
      return powerToComboboxOption(created);
    };

  const updateEyeDvSph = (eye: 'od' | 'os', val: string) => {
    setRx((prev) => {
      const addVal = eye === 'od' ? prev.odAdd : prev.osAdd;
      const nextNv = computeNvSphFromDvAndAdd(val, addVal);
      if (eye === 'od') {
        return {
          ...prev,
          odDvSph: val,
          odNvSph: nextNv || prev.odNvSph,
        };
      }
      return {
        ...prev,
        osDvSph: val,
        osNvSph: nextNv || prev.osNvSph,
      };
    });
  };

  const updateEyeAdd = (eye: 'od' | 'os', val: string) => {
    setRx((prev) => {
      const dvVal = eye === 'od' ? prev.odDvSph : prev.osDvSph;
      const nextNv = computeNvSphFromDvAndAdd(dvVal, val);
      if (eye === 'od') {
        return {
          ...prev,
          odAdd: val,
          odNvSph: nextNv || (val.trim() === '' ? '' : prev.odNvSph),
        };
      }
      return {
        ...prev,
        osAdd: val,
        osNvSph: nextNv || (val.trim() === '' ? '' : prev.osNvSph),
      };
    });
  };

  const updateEyeNvSph = (eye: 'od' | 'os', val: string) => {
    setRx((prev) => {
      const dvRaw = eye === 'od' ? prev.odDvSph : prev.osDvSph;
      const dv = parseOptionalNumber(dvRaw);
      const nv = parseOptionalNumber(val);
      let derivedAdd: string | null = null;
      if (dv !== null && nv !== null && !Number.isNaN(dv) && !Number.isNaN(nv)) {
        const diff = round2(nv - dv);
        if (diff >= -25 && diff <= 25) {
          derivedAdd = formatDiopterNumber(diff);
        }
      }
      if (eye === 'od') {
        return {
          ...prev,
          odNvSph: val,
          ...(derivedAdd !== null ? { odAdd: derivedAdd } : {}),
        };
      }
      return {
        ...prev,
        osNvSph: val,
        ...(derivedAdd !== null ? { osAdd: derivedAdd } : {}),
      };
    });
  };

  const updateEyeDvCyl = (eye: 'od' | 'os', val: string) => {
    setRx((prev) =>
      eye === 'od'
        ? { ...prev, odDvCyl: val, odNvCyl: val }
        : { ...prev, osDvCyl: val, osNvCyl: val }
    );
  };

  const updateEyeDvAxis = (eye: 'od' | 'os', val: string) => {
    setRx((prev) =>
      eye === 'od'
        ? { ...prev, odDvAxis: val, odNvAxis: val }
        : { ...prev, osDvAxis: val, osNvAxis: val }
    );
  };

  const updateRow = (index: number, patch: Partial<CounterLineRow>) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const handleSelectRowMaster = (index: number, option: ComboboxOption) => {
    const selected = option.raw as NameMasterItem | undefined;
    if (!selected) return;
    const baseName =
      selected.companyName &&
      !selected.name.toLowerCase().includes(selected.companyName.toLowerCase())
        ? `${selected.companyName} ${selected.name}`
        : selected.name;

    updateRow(index, {
      masterItemId: selected.id,
      itemType: selected.itemType,
      description: baseName,
      color: selected.defaultColor ?? '',
      hsnSac: selected.hsnSac ?? '',
      unitPrice: selected.salePrice !== null ? String(selected.salePrice) : '',
      discountPercent: selected.defaultDiscount
        ? String(selected.defaultDiscount)
        : '0',
      taxRate: hasGstin ? String(selected.taxRate ?? 0) : '0',
    });
  };

  const requestedQtyByMasterId = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of rows) {
      if (!row.masterItemId) continue;
      const qty = Number(row.quantity || '0');
      if (Number.isFinite(qty) && qty > 0) {
        map.set(row.masterItemId, (map.get(row.masterItemId) ?? 0) + qty);
      }
    }
    return map;
  }, [rows]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTaxable = 0;
    let totalTax = 0;
    let grandTotal = 0;

    for (const row of rows) {
      if (!row.description.trim() && !row.unitPrice.trim()) continue;
      const qty = Math.max(0, Number(row.quantity || '0'));
      const price = Math.max(0, Number(row.unitPrice || '0'));
      const discPct = Math.max(0, Number(row.discountPercent || '0'));
      const gst = Math.max(0, Number(row.taxRate || '0'));
      if (!Number.isFinite(qty) || !Number.isFinite(price)) continue;

      const { gross, discAmt, taxable, tax, amount } = computeLineItemTotals(
        qty,
        price,
        discPct,
        gst
      );

      subtotal = round2(subtotal + gross);
      totalDiscount = round2(totalDiscount + discAmt);
      totalTaxable = round2(totalTaxable + taxable);
      totalTax = round2(totalTax + tax);
      grandTotal = round2(grandTotal + amount);
    }

    const paidNum = Math.max(0, Number(paidAmount || '0'));
    const safePaid = Number.isFinite(paidNum) ? paidNum : 0;
    const due = round2(Math.max(0, grandTotal - safePaid));

    const shopState = (shop?.state ?? '').trim().toLowerCase();
    const custState = (customerState || shop?.state || '').trim().toLowerCase();
    const isIntra = !custState || custState === shopState;
    const cgst = isIntra ? round2(totalTax / 2) : 0;
    const sgst = isIntra ? round2(totalTax - cgst) : 0;
    const igst = isIntra ? 0 : totalTax;

    return {
      subtotal,
      totalDiscount,
      totalTaxable,
      totalTax,
      grandTotal,
      paid: safePaid,
      due,
      isIntra,
      cgst,
      sgst,
      igst,
    };
  }, [rows, paidAmount, shop?.state, customerState]);

  const nonEmptyRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.description.trim().length > 0 ||
          r.unitPrice.trim().length > 0 ||
          r.masterItemId !== null
      ),
    [rows]
  );

  const resetForm = useCallback(() => {
    setSelectedCustomer(null);
    setPhone('');
    setCustomerName('');
    setAddress('');
    setPreferredFrame('');
    setPreferredLens('');
    setPreferredColor('');
    setBillDate(getTodayDateString());
    setDeliveryDate('');
    setCustomerState(shop?.state ?? '');
    setRx(createEmptyRxState());
    setRows([createEmptyRow('0')]);
    setRemark('');
    setPaidAmount('');
    setPaymentMode('CASH');
    setErrorMessage(null);
    setSuccessMessage(null);
    if (preloadedCustomerId) {
      setSearchParams({});
    }
    window.setTimeout(() => mobileInputRef.current?.focus(), 0);
  }, [preloadedCustomerId, setSearchParams, shop?.state]);

  const checkoutMutation = useMutation({
    mutationFn: async ({ shouldPrint }: { shouldPrint: boolean }) => {
      const trimmedPhone = phone.trim();
      const trimmedName = customerName.trim();
      if (trimmedName.length < 2) {
        throw new Error('Customer name must be at least 2 characters');
      }
      if (trimmedPhone.replace(/\D/g, '').length < 7) {
        throw new Error('Mobile number must contain at least 7 digits');
      }

      for (const [masterId, requested] of requestedQtyByMasterId.entries()) {
        const master = masterById.get(masterId);
        if (master && master.stockQty !== null && requested > master.stockQty) {
          throw new Error(
            `Insufficient stock for "${master.name}": requested ${requested}, only ${master.stockQty} available`
          );
        }
      }

      const preparedItems = nonEmptyRows.map((row, idx) => {
        if (!row.description.trim()) {
          throw new Error(`Row ${idx + 1}: Item description is required`);
        }
        const qty = Number(row.quantity);
        if (!Number.isInteger(qty) || qty < 1) {
          throw new Error(`Row ${idx + 1}: Quantity must be at least 1`);
        }
        const unitPrice = Number(row.unitPrice || '0');
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error(`Row ${idx + 1}: Enter a valid price`);
        }
        const discountPercent = Number(row.discountPercent || '0');
        if (
          !Number.isFinite(discountPercent) ||
          discountPercent < 0 ||
          discountPercent > 100
        ) {
          throw new Error(
            `Row ${idx + 1}: Discount % must be between 0 and 100`
          );
        }
        const taxRate = Number(row.taxRate || '0');
        if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
          throw new Error(`Row ${idx + 1}: GST % must be between 0 and 100`);
        }

        return {
          masterItemId: row.masterItemId,
          itemType: row.itemType,
          description: row.description.trim(),
          color: row.color.trim() || null,
          hsnSac: row.hsnSac.trim() || null,
          quantity: qty,
          unitPrice: round2(unitPrice),
          discountPercent: round2(discountPercent),
          taxRate: round2(taxRate),
        };
      });

      const paidNum = paidAmount.trim() ? round2(Number(paidAmount)) : 0;
      if (!Number.isFinite(paidNum) || paidNum < 0) {
        throw new Error('Paid amount must be a valid positive number');
      }
      if (preparedItems.length === 0 && paidNum > 0) {
        throw new Error('Add at least one billing item to record a payment');
      }
      if (preparedItems.length > 0 && paidNum > totals.grandTotal) {
        throw new Error('Paid amount cannot exceed Grand Total');
      }

      const odHasDv =
        rx.odDvSph.trim() !== '' ||
        rx.odDvCyl.trim() !== '' ||
        rx.odDvAxis.trim() !== '' ||
        rx.odAdd.trim() !== '' ||
        rx.odDvVa.trim() !== '';
      const odHasNvOnly =
        !odHasDv &&
        (rx.odNvSph.trim() !== '' ||
          rx.odNvCyl.trim() !== '' ||
          rx.odNvAxis.trim() !== '' ||
          rx.odNvVa.trim() !== '');

      const osHasDv =
        rx.osDvSph.trim() !== '' ||
        rx.osDvCyl.trim() !== '' ||
        rx.osDvAxis.trim() !== '' ||
        rx.osAdd.trim() !== '' ||
        rx.osDvVa.trim() !== '';
      const osHasNvOnly =
        !osHasDv &&
        (rx.osNvSph.trim() !== '' ||
          rx.osNvCyl.trim() !== '' ||
          rx.osNvAxis.trim() !== '' ||
          rx.osNvVa.trim() !== '');

      const odVaJoined =
        rx.odDvVa.trim() && rx.odNvVa.trim()
          ? `${rx.odDvVa.trim()} · ${rx.odNvVa.trim()}`
          : rx.odDvVa.trim() || rx.odNvVa.trim() || null;

      const osVaJoined =
        rx.osDvVa.trim() && rx.osNvVa.trim()
          ? `${rx.osDvVa.trim()} · ${rx.osNvVa.trim()}`
          : rx.osDvVa.trim() || rx.osNvVa.trim() || null;

      const effectiveRxType: RxType =
        (odHasNvOnly || osHasNvOnly) && rx.rxType === 'SPECTACLES'
          ? 'READING'
          : rx.rxType;

      const odSphVal = parseOptionalNumber(
        odHasNvOnly ? rx.odNvSph : rx.odDvSph
      );
      const odCylVal = parseOptionalNumber(
        odHasNvOnly ? rx.odNvCyl : rx.odDvCyl
      );
      const odAxisVal = parseOptionalNumber(
        odHasNvOnly ? rx.odNvAxis : rx.odDvAxis
      );
      const odAddVal = parseOptionalNumber(rx.odAdd);
      const osSphVal = parseOptionalNumber(
        osHasNvOnly ? rx.osNvSph : rx.osDvSph
      );
      const osCylVal = parseOptionalNumber(
        osHasNvOnly ? rx.osNvCyl : rx.osDvCyl
      );
      const osAxisVal = parseOptionalNumber(
        osHasNvOnly ? rx.osNvAxis : rx.osDvAxis
      );
      const osAddVal = parseOptionalNumber(rx.osAdd);
      const pdVal = parseOptionalNumber(rx.pd);
      const nearPdVal = parseOptionalNumber(rx.nearPd);

      const numericCheck = [
        odSphVal,
        odCylVal,
        odAxisVal,
        odAddVal,
        osSphVal,
        osCylVal,
        osAxisVal,
        osAddVal,
        pdVal,
        nearPdVal,
      ];
      if (numericCheck.some((v) => v !== null && Number.isNaN(v))) {
        throw new Error('Prescription contains an invalid numeric value');
      }

      const hasAnyRx =
        odSphVal !== null ||
        odCylVal !== null ||
        odAxisVal !== null ||
        odAddVal !== null ||
        odVaJoined !== null ||
        osSphVal !== null ||
        osCylVal !== null ||
        osAxisVal !== null ||
        osAddVal !== null ||
        osVaJoined !== null ||
        pdVal !== null ||
        nearPdVal !== null ||
        rx.notes.trim() !== '';

      const response = await checkoutCounter({
        customerId: selectedCustomer?.id ?? null,
        customer: {
          name: trimmedName,
          phone: trimmedPhone,
          address: address.trim() || null,
          state: customerState.trim() || null,
          preferredFrame: preferredFrame.trim() || null,
          preferredLens: preferredLens.trim() || null,
          preferredColor: preferredColor.trim() || null,
        },
        prescription: hasAnyRx
          ? {
              rxType: effectiveRxType,
              prescriptionDate: billDate || getTodayDateString(),
              doctorName: null,
              odSph: odSphVal,
              odCyl: odCylVal,
              odAxis: odAxisVal,
              odAdd: odAddVal,
              odVa: odVaJoined,
              osSph: osSphVal,
              osCyl: osCylVal,
              osAxis: osAxisVal,
              osAdd: osAddVal,
              osVa: osVaJoined,
              pd: pdVal,
              nearPd: nearPdVal,
              lensRecommendation: null,
              notes: rx.notes.trim() || null,
            }
          : null,
        items: preparedItems,
        billDate: billDate || getTodayDateString(),
        deliveryDate: deliveryDate || null,
        remark: remark.trim() || null,
        paidAmount: paidNum,
        paymentMode,
        paymentReference: null,
      });

      return { response, shouldPrint };
    },
    onSuccess: async ({ response, shouldPrint }) => {
      setErrorMessage(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: masterQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: counterQueryKeys.context }),
      ]);

      if (response.customer) {
        const refreshedCust = await lookupCounterCustomers(
          response.customer.phone
        );
        const matched =
          refreshedCust.find((c) => c.id === response.customer.id) ??
          selectedCustomer;
        if (matched) {
          setSelectedCustomer(matched);
        }
      }

      if (shouldPrint && response.invoice) {
        setPrintInvoice(response.invoice);
        setPrintPrescription(response.prescription);
        setPrintModalOpen(true);
      } else {
        setSuccessMessage(
          response.invoice
            ? `Saved ${response.invoice.invoiceNumber} for ${response.customer.name}`
            : `Saved ${response.customer.name}${response.prescription ? ` & ${response.prescription.prescriptionCode}` : ''}`
        );
      }
    },
    onError: (err) => {
      setSuccessMessage(null);
      setErrorMessage(getApiErrorMessage(err));
    },
  });

  const handleCheckout = useCallback(
    (shouldPrint: boolean) => {
      if (checkoutMutation.isPending) return;
      setErrorMessage(null);
      setSuccessMessage(null);
      checkoutMutation.mutate({ shouldPrint });
    },
    [checkoutMutation]
  );

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        if (printModalOpen || historyOpen) return;
        event.preventDefault();
        handleCheckout(nonEmptyRows.length > 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCheckout, historyOpen, nonEmptyRows.length, printModalOpen]);

  const lookupResults = lookupQuery.data ?? [];

  const handleMobileKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!lookupOpen || lookupResults.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setLookupActiveIdx((prev) => (prev + 1) % lookupResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setLookupActiveIdx((prev) =>
        prev <= 0 ? lookupResults.length - 1 : prev - 1
      );
    } else if (event.key === 'Enter' && lookupActiveIdx >= 0) {
      const picked = lookupResults[lookupActiveIdx];
      if (!picked) return;
      event.preventDefault();
      applySelectedCustomer(picked);
    } else if (event.key === 'Escape') {
      setLookupOpen(false);
      setLookupActiveIdx(-1);
    }
  };

  const historyCount = selectedCustomer
    ? selectedCustomer.prescriptionsCount + selectedCustomer.invoicesCount
    : 0;
  const hasPendingDue =
    selectedCustomer !== null && Number(selectedCustomer.pendingDue) > 0;
  const shareableCounterRx = useMemo(
    () => counterGridToShareable(rx, billDate),
    [rx, billDate]
  );
  const hasCounterRxData = hasShareableRxData(shareableCounterRx);

  return (
    <>
      <div
        className={cn(
          'min-w-0 space-y-3 pb-4',
          printModalOpen ? 'print:hidden' : undefined
        )}
      >
        {errorMessage && (
          <Alert variant="blush" className="py-2.5">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="flex items-center justify-between gap-2 text-xs">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="font-medium underline cursor-pointer"
              >
                Dismiss
              </button>
            </AlertDescription>
          </Alert>
        )}

        {successMessage && (
          <Alert variant="teal" className="py-2.5">
            <CheckCircle2 className="h-4 w-4 text-[#2A9D8F]" />
            <AlertDescription className="flex items-center justify-between gap-2 text-xs">
              <span>{successMessage}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={resetForm}
                  className="font-medium text-[#2A9D8F] underline cursor-pointer"
                >
                  New Entry
                </button>
                <button
                  type="button"
                  onClick={() => setSuccessMessage(null)}
                  className="text-[#6B7280] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </AlertDescription>
          </Alert>
        )}

        <section className="min-w-0 rounded-xl border border-[#E5E7EB] bg-white p-3.5">
          <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="min-w-0 space-y-2.5 lg:col-span-8">
              <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div
                  ref={lookupContainerRef}
                  className="relative min-w-0 sm:col-span-5"
                >
                  <label
                    htmlFor="counter-mobile"
                    className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#6B7280]"
                  >
                    <span>Mobile No. / Search *</span>
                    {selectedCustomer && (
                      <span className="font-mono text-[10px] text-[#2A9D8F]">
                        {selectedCustomer.customerCode}
                      </span>
                    )}
                  </label>
                  <div className="relative">
                    <Input
                      ref={mobileInputRef}
                      id="counter-mobile"
                      autoFocus
                      autoComplete="off"
                      value={phone}
                      onFocus={() => {
                        if (phone.trim()) setLookupOpen(true);
                      }}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setPhone(nextVal);
                        setLookupOpen(true);
                        setLookupActiveIdx(-1);
                        if (
                          selectedCustomer &&
                          nextVal.trim() !== selectedCustomer.phone
                        ) {
                          setSelectedCustomer(null);
                        }
                      }}
                      onKeyDown={handleMobileKeyDown}
                      placeholder="Type mobile or name..."
                      className="h-8 pr-7 text-[13px]"
                    />
                    {selectedCustomer && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => {
                          setSelectedCustomer(null);
                          setPhone('');
                          setCustomerName('');
                          setAddress('');
                          mobileInputRef.current?.focus();
                        }}
                        title="Clear selected customer"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#111315] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {lookupOpen && debouncedLookupQuery.length >= 1 && (
                    <div className="absolute left-0 top-full z-40 mt-1 max-h-64 w-full sm:min-w-[300px] overflow-y-auto rounded-lg border border-[#E5E7EB] bg-white shadow-md">
                      {lookupQuery.isFetching ? (
                        <div className="px-3 py-2 text-xs text-[#6B7280]">
                          Searching customers...
                        </div>
                      ) : lookupResults.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-[#6B7280]">
                          No match — continuing creates a new customer.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#E5E7EB]">
                          {lookupResults.map((cust, idx) => (
                            <button
                              key={cust.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onMouseEnter={() => setLookupActiveIdx(idx)}
                              onClick={() => applySelectedCustomer(cust)}
                              className={cn(
                                'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs cursor-pointer',
                                idx === lookupActiveIdx
                                  ? 'bg-[#E6F6F4]'
                                  : 'hover:bg-[#F8FAFC]'
                              )}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate font-medium text-[#111315]">
                                    {cust.name}
                                  </span>
                                  <span className="font-mono text-[10px] text-[#2A9D8F]">
                                    {cust.customerCode}
                                  </span>
                                </div>
                                <p className="truncate text-[11px] text-[#6B7280]">
                                  {cust.phone}
                                  {cust.address ? ` · ${cust.address}` : ''}
                                </p>
                              </div>
                              <div className="shrink-0 text-right text-[10px]">
                                <span className="block text-[#6B7280]">
                                  History ({cust.prescriptionsCount + cust.invoicesCount})
                                </span>
                                {Number(cust.pendingDue) > 0 && (
                                  <span className="font-mono font-semibold text-[#9F1239]">
                                    Due ₹{cust.pendingDue}
                                  </span>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="min-w-0 sm:col-span-4">
                  <label
                    htmlFor="counter-name"
                    className="mb-1 block text-[11px] font-medium text-[#6B7280]"
                  >
                    Customer Name *
                  </label>
                  <Input
                    id="counter-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full name"
                    className="h-8 text-[13px]"
                  />
                </div>

                <div className="min-w-0 sm:col-span-3">
                  <label
                    htmlFor="counter-address"
                    className="mb-1 block text-[11px] font-medium text-[#6B7280]"
                  >
                    Address (opt)
                  </label>
                  <Input
                    id="counter-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Area / Street"
                    className="h-8 text-[13px]"
                  />
                </div>
              </div>

              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <div className="min-w-0 w-36 sm:w-40">
                    <SmartAlphabetCombobox
                      value={preferredFrame}
                      onChange={setPreferredFrame}
                      options={frameOptions}
                      placeholder="Frame tag (opt)"
                      inputClassName="h-7 text-xs"
                      allowQuickAdd
                      onQuickAdd={async (text) => {
                        const created = await createMasterItem({
                          itemType: 'FRAME',
                          name: text,
                          stockQty: null,
                        });
                        await queryClient.invalidateQueries({
                          queryKey: masterQueryKeys.all,
                        });
                        return masterItemToComboboxOption(created);
                      }}
                    />
                  </div>
                  <div className="min-w-0 w-36 sm:w-40">
                    <SmartAlphabetCombobox
                      value={preferredLens}
                      onChange={setPreferredLens}
                      options={lensOptions}
                      placeholder="Lens tag (opt)"
                      inputClassName="h-7 text-xs"
                      allowQuickAdd
                      onQuickAdd={async (text) => {
                        const created = await createMasterItem({
                          itemType: 'LENS',
                          name: text,
                          stockQty: null,
                        });
                        await queryClient.invalidateQueries({
                          queryKey: masterQueryKeys.all,
                        });
                        return masterItemToComboboxOption(created);
                      }}
                    />
                  </div>
                </div>

                {selectedCustomer && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 text-[11px]">
                    <span className="font-medium text-[#111315]">
                      Existing Customer
                    </span>
                    <span className="text-[#D1D5DB]">·</span>
                    <button
                      type="button"
                      onClick={() => setHistoryOpen(true)}
                      className="inline-flex items-center gap-1 font-medium text-[#2A9D8F] hover:underline cursor-pointer"
                    >
                      <History className="h-3 w-3" />
                      History ({historyCount})
                    </button>
                    <span className="text-[#D1D5DB]">·</span>
                    <span
                      className={cn(
                        'font-mono font-medium',
                        hasPendingDue ? 'text-[#9F1239]' : 'text-[#6B7280]'
                      )}
                    >
                      Pending Due: ₹{selectedCustomer.pendingDue}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-2 gap-2 border-t border-[#E5E7EB] pt-2.5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-3 lg:pt-0">
              <div className="min-w-0">
                <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                  Invoice No.
                </label>
                <Input
                  readOnly
                  tabIndex={-1}
                  value={contextQuery.data?.nextInvoiceNumber ?? 'SALE001'}
                  className="h-8 bg-[#F8FAFC] font-mono text-xs text-[#6B7280]"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="counter-bill-date"
                  className="mb-1 block text-[11px] font-medium text-[#6B7280]"
                >
                  Date
                </label>
                <Input
                  id="counter-bill-date"
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="counter-delivery-date"
                  className="mb-1 block text-[11px] font-medium text-[#6B7280]"
                >
                  Delivery Date
                </label>
                <Input
                  id="counter-delivery-date"
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="counter-state"
                  className="mb-1 block text-[11px] font-medium text-[#6B7280]"
                >
                  State
                </label>
                <Input
                  id="counter-state"
                  value={customerState}
                  onChange={(e) => setCustomerState(e.target.value)}
                  placeholder={shop?.state ?? 'State'}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>
        </section>

        <section
          ref={rxContainerRef}
          className="min-w-0 rounded-xl border border-[#E5E7EB] bg-white"
        >
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-3.5 py-2">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-semibold text-[#111315]">
                Prescription (Optional)
              </span>
              <select
                value={rx.rxType}
                onChange={(e) =>
                  setRx((prev) => ({ ...prev, rxType: e.target.value as RxType }))
                }
                className="h-6 rounded border border-[#E5E7EB] bg-[#F8FAFC] px-2 text-[11px] font-medium text-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#2A9D8F]"
              >
                <option value="SPECTACLES">Spectacles</option>
                <option value="PROGRESSIVE">Progressive</option>
                <option value="BIFOCAL">Bifocal</option>
                <option value="READING">Reading</option>
                <option value="CONTACT_LENS">Contact Lens</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              {selectedCustomer?.latestPrescription && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 border-[#2A9D8F]/30 bg-[#E6F6F4]/60 px-2.5 text-[11px] text-[#2A9D8F] hover:bg-[#E6F6F4]"
                  onClick={() => {
                    if (selectedCustomer.latestPrescription) {
                      setRx(
                        mapPrescriptionToGrid(selectedCustomer.latestPrescription)
                      );
                      setRxCollapsed(false);
                    }
                  }}
                >
                  <Copy className="h-3 w-3" />
                  Copy Last Rx
                </Button>
              )}

              <WhatsAppSendButton
                mode="prescription"
                compact
                align="right"
                label="Send Rx"
                disabled={!hasCounterRxData}
                defaultPhone={phone.trim() || null}
                recipientLabel={customerName.trim() || 'Prescription'}
                buildText={() =>
                  buildPrescriptionWhatsAppMessage(
                    shareableCounterRx,
                    {
                      name: customerName.trim() || 'Customer',
                      phone: phone.trim() || null,
                    },
                    shop
                  )
                }
                getPdfElement={() => rxShareCardRef.current}
                fileBaseName={`Rx-${customerName.trim() || 'Customer'}`}
              />

              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-[11px] text-[#6B7280]"
                onClick={() => setRx(createEmptyRxState())}
              >
                <Eraser className="h-3 w-3" />
                Clear Rx
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-[11px] text-[#6B7280]"
                onClick={() => setRxCollapsed((prev) => !prev)}
              >
                {rxCollapsed ? (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Expand
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Collapse
                  </>
                )}
              </Button>
            </div>
          </div>

          {!rxCollapsed && (
            <div className="min-w-0 space-y-2.5 p-3.5">
              <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC]/60 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#111315]">
                      Right Eye (RE)
                    </span>
                    <Badge variant="teal" className="px-1.5 py-0 text-[10px]">
                      OD
                    </Badge>
                  </div>
                  <div className="grid min-w-0 grid-cols-12 items-center gap-1.5 text-[11px]">
                    <div className="col-span-2" />
                    <div className="col-span-3 text-center font-medium text-[#6B7280]">
                      SPH
                    </div>
                    <div className="col-span-3 text-center font-medium text-[#6B7280]">
                      CYL
                    </div>
                    <div className="col-span-2 text-center font-medium text-[#6B7280]">
                      AXIS
                    </div>
                    <div className="col-span-2 text-center font-medium text-[#6B7280]">
                      VA
                    </div>

                    <div className="col-span-2 font-semibold text-[#6B7280]">
                      DV
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="odDvSph"
                        value={rx.odDvSph}
                        onChange={(v) => updateEyeDvSph('od', v)}
                        onEnterAdvance={(dir) => advanceFocus('odDvSph', dir)}
                        options={sphOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                        allowQuickAdd
                        onQuickAdd={handleQuickAddPower('SPH')}
                      />
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="odDvCyl"
                        value={rx.odDvCyl}
                        onChange={(v) => updateEyeDvCyl('od', v)}
                        onEnterAdvance={(dir) => advanceFocus('odDvCyl', dir)}
                        options={cylOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                        allowQuickAdd
                        onQuickAdd={handleQuickAddPower('CYL')}
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="odDvAxis"
                        value={rx.odDvAxis}
                        onChange={(e) => updateEyeDvAxis('od', e.target.value)}
                        onEnterAdvance={(dir) => advanceFocus('odDvAxis', dir)}
                        placeholder="—"
                        className="h-7 px-1.5 text-center font-mono text-xs"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="odDvVa"
                        value={rx.odDvVa}
                        onChange={(e) =>
                          setRx((p) => ({ ...p, odDvVa: e.target.value }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('odDvVa', dir)}
                        placeholder="6/6"
                        className="h-7 px-1.5 text-center text-xs"
                      />
                    </div>

                    <div className="col-span-2 font-semibold text-[#6B7280]">
                      NV
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="odNvSph"
                        value={rx.odNvSph}
                        onChange={(v) => updateEyeNvSph('od', v)}
                        onEnterAdvance={(dir) => advanceFocus('odNvSph', dir)}
                        options={sphOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                      />
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="odNvCyl"
                        value={rx.odNvCyl}
                        onChange={(v) =>
                          setRx((p) => ({ ...p, odNvCyl: v }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('odNvCyl', dir)}
                        options={cylOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="odNvAxis"
                        value={rx.odNvAxis}
                        onChange={(e) =>
                          setRx((p) => ({ ...p, odNvAxis: e.target.value }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('odNvAxis', dir)}
                        placeholder="—"
                        className="h-7 px-1.5 text-center font-mono text-xs"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="odNvVa"
                        value={rx.odNvVa}
                        onChange={(e) =>
                          setRx((p) => ({ ...p, odNvVa: e.target.value }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('odNvVa', dir)}
                        placeholder="N6"
                        className="h-7 px-1.5 text-center text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="min-w-0 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC]/60 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#111315]">
                      Left Eye (LE)
                    </span>
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                      OS
                    </Badge>
                  </div>
                  <div className="grid min-w-0 grid-cols-12 items-center gap-1.5 text-[11px]">
                    <div className="col-span-2" />
                    <div className="col-span-3 text-center font-medium text-[#6B7280]">
                      SPH
                    </div>
                    <div className="col-span-3 text-center font-medium text-[#6B7280]">
                      CYL
                    </div>
                    <div className="col-span-2 text-center font-medium text-[#6B7280]">
                      AXIS
                    </div>
                    <div className="col-span-2 text-center font-medium text-[#6B7280]">
                      VA
                    </div>

                    <div className="col-span-2 font-semibold text-[#6B7280]">
                      DV
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="osDvSph"
                        value={rx.osDvSph}
                        onChange={(v) => updateEyeDvSph('os', v)}
                        onEnterAdvance={(dir) => advanceFocus('osDvSph', dir)}
                        options={sphOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                        allowQuickAdd
                        onQuickAdd={handleQuickAddPower('SPH')}
                      />
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="osDvCyl"
                        value={rx.osDvCyl}
                        onChange={(v) => updateEyeDvCyl('os', v)}
                        onEnterAdvance={(dir) => advanceFocus('osDvCyl', dir)}
                        options={cylOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                        allowQuickAdd
                        onQuickAdd={handleQuickAddPower('CYL')}
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="osDvAxis"
                        value={rx.osDvAxis}
                        onChange={(e) => updateEyeDvAxis('os', e.target.value)}
                        onEnterAdvance={(dir) => advanceFocus('osDvAxis', dir)}
                        placeholder="—"
                        className="h-7 px-1.5 text-center font-mono text-xs"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="osDvVa"
                        value={rx.osDvVa}
                        onChange={(e) =>
                          setRx((p) => ({ ...p, osDvVa: e.target.value }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('osDvVa', dir)}
                        placeholder="6/6"
                        className="h-7 px-1.5 text-center text-xs"
                      />
                    </div>

                    <div className="col-span-2 font-semibold text-[#6B7280]">
                      NV
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="osNvSph"
                        value={rx.osNvSph}
                        onChange={(v) => updateEyeNvSph('os', v)}
                        onEnterAdvance={(dir) => advanceFocus('osNvSph', dir)}
                        options={sphOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                      />
                    </div>
                    <div className="col-span-3">
                      <SmartAlphabetCombobox
                        data-rx-field="osNvCyl"
                        value={rx.osNvCyl}
                        onChange={(v) =>
                          setRx((p) => ({ ...p, osNvCyl: v }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('osNvCyl', dir)}
                        options={cylOptions}
                        placeholder="0.00"
                        compact
                        inputClassName="h-7 px-2 text-center font-mono text-xs"
                        dropdownClassName="w-44"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="osNvAxis"
                        value={rx.osNvAxis}
                        onChange={(e) =>
                          setRx((p) => ({ ...p, osNvAxis: e.target.value }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('osNvAxis', dir)}
                        placeholder="—"
                        className="h-7 px-1.5 text-center font-mono text-xs"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        data-rx-field="osNvVa"
                        value={rx.osNvVa}
                        onChange={(e) =>
                          setRx((p) => ({ ...p, osNvVa: e.target.value }))
                        }
                        onEnterAdvance={(dir) => advanceFocus('osNvVa', dir)}
                        placeholder="N6"
                        className="h-7 px-1.5 text-center text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-12 sm:items-center">
                <div className="flex min-w-0 items-center gap-1.5 sm:col-span-2">
                  <span className="shrink-0 text-[11px] font-medium text-[#6B7280]">
                    ADD (R)
                  </span>
                  <SmartAlphabetCombobox
                    data-rx-field="addRight"
                    value={rx.odAdd}
                    onChange={(v) => updateEyeAdd('od', v)}
                    onEnterAdvance={(dir) => advanceFocus('addRight', dir)}
                    options={addOptions}
                    placeholder="+1.50"
                    compact
                    inputClassName="h-7 px-2 text-center font-mono text-xs"
                    dropdownClassName="w-44"
                    allowQuickAdd
                    onQuickAdd={handleQuickAddPower('ADD')}
                  />
                </div>
                <div className="flex min-w-0 items-center gap-1.5 sm:col-span-2">
                  <span className="shrink-0 text-[11px] font-medium text-[#6B7280]">
                    ADD (L)
                  </span>
                  <SmartAlphabetCombobox
                    data-rx-field="addLeft"
                    value={rx.osAdd}
                    onChange={(v) => updateEyeAdd('os', v)}
                    onEnterAdvance={(dir) => advanceFocus('addLeft', dir)}
                    options={addOptions}
                    placeholder="+1.50"
                    compact
                    inputClassName="h-7 px-2 text-center font-mono text-xs"
                    dropdownClassName="w-44"
                    allowQuickAdd
                    onQuickAdd={handleQuickAddPower('ADD')}
                  />
                </div>
                <div className="flex min-w-0 items-center gap-1.5 sm:col-span-2">
                  <span className="shrink-0 text-[11px] font-medium text-[#6B7280]">
                    PD
                  </span>
                  <Input
                    data-rx-field="pd"
                    value={rx.pd}
                    onChange={(e) =>
                      setRx((p) => ({ ...p, pd: e.target.value }))
                    }
                    onEnterAdvance={(dir) => advanceFocus('pd', dir)}
                    placeholder="63.0"
                    className="h-7 px-2 text-center font-mono text-xs"
                  />
                </div>
                <div className="flex min-w-0 items-center gap-1.5 sm:col-span-2">
                  <span className="shrink-0 text-[11px] font-medium text-[#6B7280]">
                    Near PD
                  </span>
                  <Input
                    data-rx-field="nearPd"
                    value={rx.nearPd}
                    onChange={(e) =>
                      setRx((p) => ({ ...p, nearPd: e.target.value }))
                    }
                    onEnterAdvance={(dir) => advanceFocus('nearPd', dir)}
                    placeholder="60.0"
                    className="h-7 px-2 text-center font-mono text-xs"
                  />
                </div>
                <div className="col-span-2 min-w-0 sm:col-span-4">
                  <Input
                    data-rx-field="rxNotes"
                    value={rx.notes}
                    onChange={(e) =>
                      setRx((p) => ({ ...p, notes: e.target.value }))
                    }
                    onEnterAdvance={(dir) => advanceFocus('rxNotes', dir)}
                    placeholder="Rx notes (optional)"
                    className="h-7 text-xs"
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        <section
          ref={billingContainerRef}
          className="min-w-0 rounded-xl border border-[#E5E7EB] bg-white"
        >
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-3.5 py-2">
            <span className="text-xs font-semibold text-[#111315]">
              Billing Items (Optional)
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2.5 text-xs"
              onClick={() => setRows((prev) => [...prev, createEmptyRow('0')])}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </Button>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  <th className="w-9 px-2 py-2 text-center">SN</th>
                  <th className="min-w-[200px] px-2 py-2 text-left">
                    Item / Description
                  </th>
                  <th className="w-28 px-2 py-2 text-left">Color</th>
                  <th className="w-20 px-2 py-2 text-left">HSN/SAC</th>
                  <th className="w-16 px-2 py-2 text-right">Qty</th>
                  <th className="w-20 px-2 py-2 text-right">Price</th>
                  <th className="w-20 px-2 py-2 text-right">Dis. %</th>
                  <th className="w-20 px-2 py-2 text-right">Taxable</th>
                  <th className="w-16 px-2 py-2 text-right">GST %</th>
                  <th className="w-24 px-2 py-2 text-right">Amount</th>
                  <th className="w-9 px-1.5 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {rows.map((row, index) => {
                  const linkedMaster = row.masterItemId
                    ? masterById.get(row.masterItemId)
                    : undefined;
                  const totalMasterRequested = linkedMaster
                    ? requestedQtyByMasterId.get(linkedMaster.id) ?? 0
                    : 0;
                  const exceedsStock =
                    linkedMaster !== undefined &&
                    linkedMaster.stockQty !== null &&
                    totalMasterRequested > linkedMaster.stockQty;

                  const qty = Math.max(0, Number(row.quantity || '0'));
                  const price = Math.max(0, Number(row.unitPrice || '0'));
                  const discPct = Math.max(0, Number(row.discountPercent || '0'));
                  const gst = Math.max(0, Number(row.taxRate || '0'));
                  const { taxable, amount } = computeLineItemTotals(
                    qty,
                    price,
                    discPct,
                    gst
                  );

                  return (
                    <tr key={row.localId} className="hover:bg-[#F8FAFC]/60">
                      <td className="px-2 py-1.5 text-center align-middle">
                        <span className="inline-flex h-8 items-center justify-center font-mono text-[11px] text-[#9CA3AF]">
                          {index + 1}
                        </span>
                      </td>

                      <td className="px-1.5 py-1.5 align-middle">
                        <SmartAlphabetCombobox
                          portal
                          data-counter-first-item={index === 0 ? 'true' : undefined}
                          value={row.description}
                          onChange={(val) =>
                            updateRow(index, {
                              description: val,
                              ...(val.trim() === ''
                                ? { masterItemId: null }
                                : {}),
                            })
                          }
                          onSelectOption={(opt) => handleSelectRowMaster(index, opt)}
                          onClearSelection={() =>
                            updateRow(index, { masterItemId: null })
                          }
                          options={allMasterOptions}
                          placeholder="Search frame / lens or type..."
                          inputClassName="h-8 text-xs"
                          allowQuickAdd
                          onQuickAdd={async (text) => {
                            const created = await createMasterItem({
                              itemType:
                                row.itemType === 'LENS' ? 'LENS' : 'FRAME',
                              name: text,
                              stockQty: null,
                            });
                            await queryClient.invalidateQueries({
                              queryKey: masterQueryKeys.all,
                            });
                            return masterItemToComboboxOption(created, true);
                          }}
                        />
                        {linkedMaster && linkedMaster.stockQty !== null && (
                          <span
                            className={cn(
                              'mt-1 inline-block rounded border px-1.5 py-0.5 font-mono text-[10px]',
                              exceedsStock
                                ? 'border-[#9F1239]/30 bg-[#FCE7EA] text-[#9F1239]'
                                : linkedMaster.stockQty <= 2
                                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                                  : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#6B7280]'
                            )}
                          >
                            {exceedsStock
                              ? `Exceeds stock (${linkedMaster.stockQty} left)`
                              : `Stock: ${linkedMaster.stockQty}`}
                          </span>
                        )}
                      </td>

                      <td className="px-1.5 py-1.5 align-middle">
                        <SmartAlphabetCombobox
                          portal
                          value={row.color}
                          onChange={(val) => updateRow(index, { color: val })}
                          options={colorOptions}
                          placeholder="Color"
                          compact
                          inputClassName="h-8 text-xs"
                          dropdownClassName="w-44"
                          allowQuickAdd
                          onQuickAdd={async (text) => {
                            const created = await createMasterColor(text);
                            await queryClient.invalidateQueries({
                              queryKey: masterQueryKeys.colors(),
                            });
                            return colorToComboboxOption(created);
                          }}
                        />
                      </td>

                      <td className="px-1.5 py-1.5 align-middle">
                        <Input
                          value={row.hsnSac}
                          onChange={(e) =>
                            updateRow(index, { hsnSac: e.target.value })
                          }
                          placeholder="HSN"
                          className="h-8 font-mono text-xs"
                        />
                      </td>

                      <td className="px-1.5 py-1.5 align-middle">
                        <Input
                          type="number"
                          min={1}
                          value={row.quantity}
                          onChange={(e) =>
                            updateRow(index, { quantity: e.target.value })
                          }
                          className={cn(
                            'h-8 px-2 text-right font-mono text-xs',
                            exceedsStock && 'border-[#9F1239]'
                          )}
                        />
                      </td>

                      <td className="px-1.5 py-1.5 align-middle">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.unitPrice}
                          onChange={(e) =>
                            updateRow(index, { unitPrice: e.target.value })
                          }
                          placeholder="0.00"
                          className="h-8 px-2 text-right font-mono text-xs"
                        />
                      </td>

                      <td className="px-1.5 py-1.5 align-middle">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={row.discountPercent}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              updateRow(index, { discountPercent: '' });
                              return;
                            }
                            const num = Number(raw);
                            if (!Number.isFinite(num)) return;
                            const clamped =
                              num > 100 ? '100' : num < 0 ? '0' : raw;
                            updateRow(index, { discountPercent: clamped });
                          }}
                          placeholder="0"
                          className="h-8 px-2 text-right font-mono text-xs"
                        />
                      </td>

                      <td className="px-2 py-1.5 text-right align-middle">
                        <span className="inline-flex h-8 items-center justify-end font-mono text-xs text-[#6B7280]">
                          {taxable.toFixed(2)}
                        </span>
                      </td>

                      <td className="px-1.5 py-1.5 align-middle">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={row.taxRate}
                          onChange={(e) =>
                            updateRow(index, { taxRate: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                              e.preventDefault();
                              setRows((prev) => [...prev, createEmptyRow('0')]);
                            }
                          }}
                          className="h-8 px-2 text-right font-mono text-xs"
                        />
                      </td>

                      <td className="px-2 py-1.5 text-right align-middle">
                        <span className="inline-flex h-8 items-center justify-end font-mono text-xs font-semibold text-[#111315]">
                          {amount.toFixed(2)}
                        </span>
                      </td>

                      <td className="px-1 py-1.5 text-center align-middle">
                        <button
                          type="button"
                          onClick={() =>
                            setRows((prev) =>
                              prev.length === 1
                                ? [createEmptyRow('0')]
                                : prev.filter((_, idx) => idx !== index)
                            )
                          }
                          title="Remove row"
                          className="inline-flex h-8 w-8 items-center justify-center rounded text-[#9CA3AF] hover:bg-[#FCE7EA] hover:text-[#9F1239] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sticky bottom-2 z-30 min-w-0 rounded-xl border border-[#E5E7EB] bg-white/95 px-3.5 py-2.5 shadow-sm backdrop-blur">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 lg:flex-nowrap">
            <div className="flex min-w-[160px] flex-1 flex-wrap items-center gap-2">
              <Input
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Remark / delivery note (optional)"
                className="h-8 min-w-[160px] flex-1 text-xs"
              />
              {nonEmptyRows.length === 0 && (
                <span className="hidden whitespace-nowrap text-[11px] text-[#6B7280] xl:inline">
                  No items — Save stores Customer &amp; Rx only
                </span>
              )}
            </div>

            <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
              <div className="text-right">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Total
                </span>
                <span className="font-mono text-base font-bold text-[#111315]">
                  ₹{totals.grandTotal.toFixed(2)}
                </span>
                {nonEmptyRows.length > 0 && (
                  <span className="block font-mono text-[10px] text-[#6B7280]">
                    Taxable ₹{totals.totalTaxable.toFixed(2)}
                    {totals.totalTax > 0 &&
                      (totals.isIntra
                        ? ` · CGST ₹${totals.cgst.toFixed(2)} + SGST ₹${totals.sgst.toFixed(2)}`
                        : ` · IGST ₹${totals.igst.toFixed(2)}`)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Paid Amt
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="0.00"
                    className="h-8 w-20 text-right font-mono text-xs xl:w-24"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) =>
                      setPaymentMode(e.target.value as 'CASH' | 'UPI' | 'CARD')
                    }
                    className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 text-xs text-[#111315] focus:outline-none focus:ring-2 focus:ring-[#2A9D8F]"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
              </div>

              <div className="text-right">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Due Amt
                </span>
                <span
                  className={cn(
                    'font-mono text-sm font-semibold',
                    totals.due > 0 ? 'text-[#9F1239]' : 'text-[#2A9D8F]'
                  )}
                >
                  ₹{totals.due.toFixed(2)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={checkoutMutation.isPending}
                  onClick={() => handleCheckout(false)}
                  className="h-9 gap-1.5 px-3"
                >
                  <Save className="h-3.5 w-3.5" />
                  {nonEmptyRows.length === 0 ? 'Save Customer & Rx' : 'Save'}
                </Button>

                <Button
                  type="button"
                  variant="teal"
                  size="sm"
                  disabled={
                    checkoutMutation.isPending || nonEmptyRows.length === 0
                  }
                  onClick={() => handleCheckout(true)}
                  title="Ctrl + Enter"
                  className="h-9 gap-1.5 px-3.5"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Save &amp; Print
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={resetForm}
                  title="New Entry"
                  className="h-9 w-9 text-[#6B7280]"
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </section>
      </div>

      <CustomerHistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        customerId={selectedCustomer?.id ?? null}
        customerName={customerName || selectedCustomer?.name || ''}
        customerPhone={phone.trim() || selectedCustomer?.phone || null}
        onLoadPrescription={(loadedRx) => {
          setRx(mapPrescriptionToGrid(loadedRx));
          setRxCollapsed(false);
        }}
        onReprintInvoice={(inv) => {
          setHistoryOpen(false);
          setPrintInvoice(inv);
          setPrintPrescription(null);
          setPrintModalOpen(true);
        }}
        onPaymentCollected={async () => {
          if (!selectedCustomer) return;
          const refreshed = await lookupCounterCustomers(selectedCustomer.phone);
          const matched = refreshed.find((c) => c.id === selectedCustomer.id);
          if (matched) {
            setSelectedCustomer(matched);
          }
        }}
      />

      <CounterPrintInvoiceModal
        open={printModalOpen}
        onOpenChange={setPrintModalOpen}
        invoice={printInvoice}
        prescription={printPrescription}
        onNewEntry={resetForm}
      />

      <PrescriptionShareCard
        rx={hasCounterRxData ? shareableCounterRx : null}
        customer={{
          name: customerName.trim() || 'Customer',
          phone: phone.trim() || null,
        }}
        shopInfo={shop}
        cardRef={rxShareCardRef}
      />
    </>
  );
}
