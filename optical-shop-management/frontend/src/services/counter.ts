import { api } from '@/services/api';
import type {
  CounterCheckoutResponse,
  CounterContextResponse,
  CounterLookupCustomer,
  InvoiceItemType,
  RxType,
} from '@/types/api';

export const counterQueryKeys = {
  context: ['counter', 'context'] as const,
  lookup: (q: string) => ['counter', 'lookup', q] as const,
};

export interface CounterCheckoutPayload {
  customerId: string | null;
  customer: {
    name: string;
    phone: string;
    address: string | null;
    state: string | null;
    preferredFrame: string | null;
    preferredLens: string | null;
    preferredColor: string | null;
  };
  prescription: {
    rxType: RxType;
    prescriptionDate: string | null;
    doctorName: string | null;
    odSph: number | null;
    odCyl: number | null;
    odAxis: number | null;
    odAdd: number | null;
    odVa: string | null;
    osSph: number | null;
    osCyl: number | null;
    osAxis: number | null;
    osAdd: number | null;
    osVa: string | null;
    pd: number | null;
    nearPd: number | null;
    lensRecommendation: string | null;
    notes: string | null;
  } | null;
  items: Array<{
    masterItemId: string | null;
    itemType: InvoiceItemType;
    description: string;
    color: string | null;
    hsnSac: string | null;
    quantity: number;
    unitPrice: number;
    discountPercent: number;
    discountAmount?: number;
    taxRate: number;
  }>;
  billDate: string | null;
  deliveryDate: string | null;
  remark: string | null;
  paidAmount: number;
  paymentMode: 'CASH' | 'UPI' | 'CARD';
  paymentReference: string | null;
}

export async function fetchCounterContext(): Promise<CounterContextResponse> {
  const response = await api.get<CounterContextResponse>('/counter/context');
  return response.data;
}

export async function lookupCounterCustomers(
  q: string
): Promise<CounterLookupCustomer[]> {
  const response = await api.get<{ customers: CounterLookupCustomer[] }>(
    '/counter/lookup',
    { params: { q } }
  );
  return response.data.customers;
}

export async function checkoutCounter(
  payload: CounterCheckoutPayload
): Promise<CounterCheckoutResponse> {
  const response = await api.post<CounterCheckoutResponse>(
    '/counter/checkout',
    payload
  );
  return response.data;
}
