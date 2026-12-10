export type Role = 'OWNER' | 'OPTOMETRIST' | 'STAFF';

export type Gender = 'MALE' | 'FEMALE' | 'OTHER';

export type RxType =
  | 'SPECTACLES'
  | 'CONTACT_LENS'
  | 'READING'
  | 'BIFOCAL'
  | 'PROGRESSIVE';

export type VisitType =
  | 'EYE_EXAM'
  | 'FRAME_SELECTION'
  | 'FITTING'
  | 'PICKUP'
  | 'REPAIR'
  | 'FOLLOW_UP'
  | 'CONSULTATION';

export type AttachmentCategory =
  | 'PRESCRIPTION_SCAN'
  | 'FRAME_PHOTO'
  | 'REFERRAL'
  | 'ID_DOCUMENT'
  | 'OTHER';

export interface AuthUser {
  id: string;
  name: string;
  username?: string | null;
  email: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  username: string | null;
  email: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserSummary {
  id: string;
  name: string;
  role: Role;
}

export interface Prescription {
  id: string;
  prescriptionCode: string;
  customerId: string;
  rxType: RxType;
  prescriptionDate: string;
  nextReviewDate: string | null;
  doctorName: string | null;
  odSph: string | null;
  odCyl: string | null;
  odAxis: number | null;
  odAdd: string | null;
  odPrism: string | null;
  odPrismBase: string | null;
  odVa: string | null;
  osSph: string | null;
  osCyl: string | null;
  osAxis: number | null;
  osAdd: string | null;
  osPrism: string | null;
  osPrismBase: string | null;
  osVa: string | null;
  pd: string | null;
  nearPd: string | null;
  odPd: string | null;
  osPd: string | null;
  lensRecommendation: string | null;
  notes: string | null;
  createdById: string | null;
  updatedById: string | null;
  createdBy?: UserSummary | null;
  updatedBy?: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  alternatePhone: string | null;
  email: string | null;
  gender: Gender | null;
  dateOfBirth: string | null;
  age: number | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  occupation: string | null;
  referredBy: string | null;
  archivedAt: string | null;
  createdById: string | null;
  createdBy?: UserSummary | null;
  createdAt: string;
  updatedAt: string;
  latestPrescription?: Prescription | null;
  _count?: {
    prescriptions: number;
    visits: number;
    notes: number;
    attachments: number;
  };
}

export interface CustomerSearchResult {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  city: string | null;
  age: number | null;
  gender: Gender | null;
  archivedAt: string | null;
  prescriptionsCount: number;
  latestPrescription: {
    id: string;
    prescriptionCode: string;
    rxType: RxType;
    prescriptionDate: string;
    nextReviewDate: string | null;
    odSph: string | null;
    odCyl: string | null;
    osSph: string | null;
    osCyl: string | null;
  } | null;
}

export interface DuplicateMatch {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  city: string | null;
  age: number | null;
  createdAt: string;
  matchReasons: Array<'PHONE' | 'NAME'>;
  latestPrescription: {
    id: string;
    prescriptionCode: string;
    rxType: RxType;
    prescriptionDate: string;
  } | null;
}

export interface CustomerVisit {
  id: string;
  customerId: string;
  visitDate: string;
  visitType: VisitType;
  summary: string;
  prescriptionId: string | null;
  prescription: {
    id: string;
    prescriptionCode: string;
    rxType: RxType;
  } | null;
  handledBy: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerNote {
  id: string;
  customerId: string;
  content: string;
  isPinned: boolean;
  createdBy: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAttachment {
  id: string;
  customerId: string;
  prescriptionId: string | null;
  category: AttachmentCategory;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  notes: string | null;
  uploadedBy: UserSummary | null;
  prescription: {
    id: string;
    prescriptionCode: string;
  } | null;
  createdAt: string;
}

export interface CustomerProfileResponse {
  customer: Customer;
  latestPrescription: Prescription | null;
  prescriptionsCount: number;
  prescriptions: Prescription[];
  visits: CustomerVisit[];
  notes: CustomerNote[];
  attachments: CustomerAttachment[];
}

export interface UpcomingReviewItem {
  id: string;
  prescriptionCode: string;
  rxType: RxType;
  prescriptionDate: string;
  nextReviewDate: string | null;
  doctorName: string | null;
  isOverdue: boolean;
  customer: {
    id: string;
    customerCode: string;
    name: string;
    phone: string;
  };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ShopSettings {
  id: string;
  shopName: string;
  tagline: string | null;
  phone: string;
  alternatePhone: string | null;
  email: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pincode: string;
  gstin: string | null;
  defaultReviewMonths: number;
  customerCodePrefix: string;
  rxCodePrefix: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionAuditLogEntry {
  id: string;
  action: string;
  reason: string | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
  actor: UserSummary | null;
}

export type InvoiceStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED';

export type InvoiceItemType =
  | 'FRAME'
  | 'LENS'
  | 'CONTACT_LENS'
  | 'ACCESSORY'
  | 'SERVICE'
  | 'OTHER';

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER';

export interface InvoiceItem {
  id: string;
  invoiceId: string;
  itemType: InvoiceItemType;
  description: string;
  quantity: number;
  unitPrice: string;
  taxRate: string;
  taxAmount: string;
  lineTotal: string;
  createdAt: string;
}

export interface InvoicePayment {
  id: string;
  invoiceId: string;
  amount: string;
  method: PaymentMethod;
  reference: string | null;
  paidAt: string;
  notes: string | null;
  receivedById: string | null;
  receivedBy?: UserSummary | null;
  createdAt: string;
}

export interface InvoiceCustomerSnapshot {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
}

export interface InvoiceShopSnapshot {
  id: string;
  shopName: string;
  tagline: string | null;
  phone: string;
  alternatePhone: string | null;
  email: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pincode: string;
  gstin: string | null;
  hasLogo?: boolean;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  prescriptionId: string | null;
  status: InvoiceStatus;
  invoiceDate: string;
  dueDate: string | null;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
  customerSnapshot: InvoiceCustomerSnapshot;
  shopSnapshot: InvoiceShopSnapshot;
  notes: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdById: string | null;
  createdBy?: UserSummary | null;
  prescription?: {
    id: string;
    prescriptionCode: string;
    rxType: RxType;
    prescriptionDate: string;
  } | null;
  items?: InvoiceItem[];
  payments?: InvoicePayment[];
  _count?: {
    items: number;
    payments: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CustomerInvoicesResponse {
  invoices: Invoice[];
  summary: {
    totalInvoices: number;
    totalBilled: string;
    totalPaid: string;
    totalOutstanding: string;
  };
}
