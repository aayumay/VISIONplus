import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  LogOut,
  Settings as SettingsIcon,
  ShieldAlert,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { PrintableInvoiceSheet } from '@/components/billing/PrintableInvoiceSheet';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { SHOP_BRANDING_QUERY_KEY } from '@/hooks/useShopBranding';
import { api, getApiErrorMessage } from '@/services/api';
import { counterQueryKeys } from '@/services/counter';
import type { Invoice, ShopSettings } from '@/types/api';

const DEFAULT_SHOP_TERMS =
  '( Any Branded Glasses once ordered not cancel after 1 hour )';

const settingsFormSchema = z.object({
  shopName: z.string().trim().min(2, 'Shop name is required').max(150),
  tagline: z.string().trim().max(200),
  phone: z.string().trim().min(6, 'Mobile / phone number is required').max(60),
  alternatePhone: z.string().trim().max(60),
  email: z
    .string()
    .trim()
    .refine(
      (v) => !v || z.string().email().safeParse(v).success,
      'Enter a valid email address'
    ),
  addressLine1: z.string().trim().min(2, 'Address line 1 is required').max(200),
  addressLine2: z.string().trim().max(200),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'State is required').max(100),
  pincode: z.string().trim().min(4, 'PIN code is required').max(12),
  gstin: z.string().trim().max(60),
  terms: z.string().trim().max(600),
  watermarkText: z.string().trim().max(150),
  signatureText: z.string().trim().max(150),
  defaultReviewMonths: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 60;
    }, 'Must be between 1 and 60 months'),
  customerCodePrefix: z
    .string()
    .trim()
    .refine(
      (v) => /^[A-Z]{2,6}$/.test(v.toUpperCase()),
      'Must be 2-6 letters'
    ),
  rxCodePrefix: z
    .string()
    .trim()
    .refine(
      (v) => /^[A-Z]{2,6}$/.test(v.toUpperCase()),
      'Must be 2-6 letters'
    ),
  invoicePrefix: z
    .string()
    .trim()
    .refine(
      (v) => /^[A-Z0-9-]{2,10}$/.test(v.toUpperCase()),
      'Must be 2-10 letters, digits, or hyphen'
    ),
});

type SettingsFormValues = z.infer<typeof settingsFormSchema>;

export function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { logoutAll } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [previewExpanded, setPreviewExpanded] = useState(true);
  const [sessionActionPending, setSessionActionPending] = useState<
    'self' | 'shop' | null
  >(null);

  const handleLogoutAll = async (scope: 'self' | 'shop') => {
    setServerError(null);
    setSessionActionPending(scope);
    try {
      await logoutAll(scope);
      navigate('/login', { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err));
      setSessionActionPending(null);
    }
  };

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const response = await api.get<{ settings: ShopSettings }>('/settings');
      return response.data.settings;
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: {
      shopName: '',
      tagline: '',
      phone: '',
      alternatePhone: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: 'Bihar',
      pincode: '',
      gstin: '',
      terms: DEFAULT_SHOP_TERMS,
      watermarkText: '',
      signatureText: '',
      defaultReviewMonths: '12',
      customerCodePrefix: 'CUS',
      rxCodePrefix: 'RX',
      invoicePrefix: 'SALE',
    },
  });

  useEffect(() => {
    const s = settingsQuery.data;
    if (s) {
      reset({
        shopName: s.shopName,
        tagline: s.tagline ?? '',
        phone: s.phone,
        alternatePhone: s.alternatePhone ?? '',
        email: s.email ?? '',
        addressLine1: s.addressLine1,
        addressLine2: s.addressLine2 ?? '',
        city: s.city,
        state: s.state,
        pincode: s.pincode,
        gstin: s.gstin ?? '',
        terms: s.terms ?? '',
        watermarkText: s.watermarkText ?? '',
        signatureText: s.signatureText ?? '',
        defaultReviewMonths: String(s.defaultReviewMonths),
        customerCodePrefix: s.customerCodePrefix,
        rxCodePrefix: s.rxCodePrefix,
        invoicePrefix: s.invoicePrefix ?? 'SALE',
      });
    }
  }, [settingsQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: async (values: SettingsFormValues) => {
      const response = await api.patch<{ settings: ShopSettings }>('/settings', {
        shopName: values.shopName,
        tagline: values.tagline || null,
        phone: values.phone,
        alternatePhone: values.alternatePhone || null,
        email: values.email || null,
        addressLine1: values.addressLine1,
        addressLine2: values.addressLine2 || null,
        city: values.city,
        state: values.state,
        pincode: values.pincode,
        gstin: values.gstin || null,
        terms: values.terms.replace(/\r\n?/g, '\n').trim() || null,
        watermarkText: values.watermarkText || null,
        signatureText: values.signatureText || null,
        defaultReviewMonths: Number(values.defaultReviewMonths),
        customerCodePrefix: values.customerCodePrefix.toUpperCase(),
        rxCodePrefix: values.rxCodePrefix.toUpperCase(),
        invoicePrefix: values.invoicePrefix.toUpperCase(),
      });
      return response.data.settings;
    },
    onSuccess: async (updated) => {
      queryClient.setQueryData(['settings'], updated);
      queryClient.setQueryData(SHOP_BRANDING_QUERY_KEY, {
        shopName: updated.shopName,
      });
      await queryClient.invalidateQueries({ queryKey: counterQueryKeys.context });
      setSavedMessage('Shop settings saved successfully.');
    },
    onError: (err) => {
      setServerError(getApiErrorMessage(err));
    },
  });

  const onSubmit = async (values: SettingsFormValues) => {
    setServerError(null);
    setSavedMessage(null);
    await updateMutation.mutateAsync(values);
  };

  if (settingsQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  const watched = watch();
  const previewFormattedAddress = [
    watched.addressLine1,
    watched.addressLine2,
    watched.city,
    watched.pincode
      ? `${watched.state} ${watched.pincode}`.trim()
      : watched.state,
  ]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(', ');
  const previewPrefix = (watched.invoicePrefix || 'SALE').toUpperCase();
  const livePreviewInvoice: Invoice = {
    id: 'preview-invoice',
    invoiceNumber: previewPrefix.endsWith('-')
      ? `${previewPrefix}0001`
      : `${previewPrefix}076`,
    customerId: 'preview-customer',
    prescriptionId: null,
    status: 'PARTIAL',
    invoiceDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10),
    deliveryDate: new Date(Date.now() + 3 * 86400_000)
      .toISOString()
      .slice(0, 10),
    subtotal: '2250.00',
    discountAmount: '250.00',
    taxAmount: '0.00',
    totalAmount: '2000.00',
    amountPaid: '1000.00',
    balanceDue: '1000.00',
    customerSnapshot: {
      id: 'preview-customer',
      customerCode: 'CUS-0001',
      name: 'SAMPLE CUSTOMER',
      phone: '9876543210',
      email: null,
      address: 'Main Market Road, Hajipur',
      city: null,
      pincode: null,
      state: watched.state || 'Bihar',
    },
    shopSnapshot: {
      id: 'preview-shop',
      shopName: watched.shopName || 'VISION + OPTICIAN',
      tagline: watched.tagline || null,
      phone: watched.phone || '',
      alternatePhone: watched.alternatePhone || null,
      email: watched.email || null,
      address: previewFormattedAddress,
      addressLine1: watched.addressLine1 || '',
      addressLine2: watched.addressLine2 || null,
      city: watched.city || '',
      state: watched.state || 'Bihar',
      pincode: watched.pincode || '',
      gstin: watched.gstin || null,
      terms: watched.terms ?? '',
      watermarkText: watched.watermarkText || null,
      signatureText: watched.signatureText || null,
      invoicePrefix: previewPrefix,
    },
    notes: 'Sample delivery remark',
    remark: 'Sample delivery remark',
    cancelledAt: null,
    cancelReason: null,
    createdById: null,
    items: [
      {
        id: 'preview-item-1',
        invoiceId: 'preview-invoice',
        masterItemId: null,
        itemType: 'LENS',
        description: 'BRC 1.60\nMAGENTA',
        hsnSac: '9001',
        quantity: 1,
        unitPrice: '2250.00',
        discountPercent: '11.11',
        discountAmount: '250.00',
        taxRate: '0.00',
        taxAmount: '0.00',
        lineTotal: '2000.00',
        createdAt: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 print:hidden">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Administration
          </p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#111315]">
            Shop Settings
          </h1>
        </div>
        <Badge variant="teal">OWNER ONLY</Badge>
      </div>

      <Card>
        <CardHeader className="border-b border-[#E5E7EB]">
          <CardTitle className="flex items-center gap-2">
            <SettingsIcon className="h-4 w-4 text-[#2A9D8F]" />
            Business Profile &amp; Clinical Defaults
          </CardTitle>
          <CardDescription>
            Changes are logged to the audit trail and appear on printed bills.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            {serverError && (
              <Alert variant="blush">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            )}

            {savedMessage && (
              <Alert variant="teal">
                <CheckCircle2 className="h-4 w-4 text-[#2A9D8F]" />
                <AlertDescription>{savedMessage}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="shopName">Shop Name *</Label>
                <Input id="shopName" {...register('shopName')} />
                {errors.shopName && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.shopName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tagline">Tagline</Label>
                <Input id="tagline" {...register('tagline')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shopPhone">Mobile / Phone *</Label>
                <Input
                  id="shopPhone"
                  placeholder="9431404913 6207995932"
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.phone.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shopAltPhone">Alternate Mobile</Label>
                <Input id="shopAltPhone" {...register('alternatePhone')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shopEmail">Email</Label>
                <Input id="shopEmail" type="email" {...register('email')} />
                {errors.email && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gstin">GSTIN</Label>
                <Input
                  id="gstin"
                  placeholder="No Need G.S.T."
                  className="font-mono"
                  {...register('gstin')}
                />
                {errors.gstin && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.gstin.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="addressLine1">Address Line 1 *</Label>
                <Input id="addressLine1" {...register('addressLine1')} />
                {errors.addressLine1 && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.addressLine1.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="addressLine2">Address Line 2</Label>
                <Input id="addressLine2" {...register('addressLine2')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shopCity">City *</Label>
                <Input id="shopCity" {...register('city')} />
                {errors.city && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.city.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="shopState">State *</Label>
                  <Input id="shopState" {...register('state')} />
                  {errors.state && (
                    <p className="text-xs text-[#9F1239]">
                      {errors.state.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shopPincode">PIN Code *</Label>
                  <Input id="shopPincode" {...register('pincode')} />
                  {errors.pincode && (
                    <p className="text-xs text-[#9F1239]">
                      {errors.pincode.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="shopTerms">Terms (Printed on Bill Header)</Label>
                <Textarea
                  id="shopTerms"
                  rows={3}
                  maxLength={600}
                  placeholder={DEFAULT_SHOP_TERMS}
                  {...register('terms')}
                />
                {errors.terms && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.terms.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="watermarkText">Watermark Text</Label>
                <Input
                  id="watermarkText"
                  placeholder="Defaults to Shop Name"
                  {...register('watermarkText')}
                />
                {errors.watermarkText && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.watermarkText.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="signatureText">Signature Name</Label>
                <Input
                  id="signatureText"
                  placeholder="Defaults to Shop Name"
                  {...register('signatureText')}
                />
                {errors.signatureText && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.signatureText.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="defaultReviewMonths">
                  Default Eye Review Cycle (Months)
                </Label>
                <Input
                  id="defaultReviewMonths"
                  type="number"
                  min={1}
                  max={60}
                  {...register('defaultReviewMonths')}
                />
                {errors.defaultReviewMonths && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.defaultReviewMonths.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="invoicePrefix">Invoice Prefix</Label>
                  <Input
                    id="invoicePrefix"
                    placeholder="SALE"
                    className="font-mono uppercase"
                    {...register('invoicePrefix')}
                  />
                  {errors.invoicePrefix && (
                    <p className="text-xs text-[#9F1239]">
                      {errors.invoicePrefix.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="customerCodePrefix">Customer Prefix</Label>
                  <Input
                    id="customerCodePrefix"
                    className="font-mono uppercase"
                    {...register('customerCodePrefix')}
                  />
                  {errors.customerCodePrefix && (
                    <p className="text-xs text-[#9F1239]">
                      {errors.customerCodePrefix.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rxCodePrefix">Rx Prefix</Label>
                  <Input
                    id="rxCodePrefix"
                    className="font-mono uppercase"
                    {...register('rxCodePrefix')}
                  />
                  {errors.rxCodePrefix && (
                    <p className="text-xs text-[#9F1239]">
                      {errors.rxCodePrefix.message}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-[#E5E7EB] pt-4">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-[#E5E7EB]">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-[#2A9D8F]" />
              Live Bill Header &amp; Preview
            </CardTitle>
            <CardDescription>
              Updates instantaneously as you edit shop details, multi-line Terms, watermark, or signature.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPreviewExpanded((prev) => !prev)}
            className="gap-1.5"
          >
            {previewExpanded ? (
              <>
                <ChevronUp className="h-4 w-4" />
                Hide Preview
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" />
                Show Preview
              </>
            )}
          </Button>
        </CardHeader>

        {previewExpanded && (
          <CardContent className="bg-[#F8FAFC] p-4">
            <div className="w-full overflow-x-auto">
              <div className="mx-auto w-fit shadow-xs">
                <PrintableInvoiceSheet invoice={livePreviewInvoice} />
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="border-b border-[#E5E7EB]">
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#9F1239]" />
            Session Security
          </CardTitle>
          <CardDescription>
            Immediately revoke active login cookies across browsers or all shop devices.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[#6B7280]">
            Use this if a counter computer or tablet was left signed in or a device was misplaced.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sessionActionPending !== null}
              onClick={() => void handleLogoutAll('self')}
              className="gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              {sessionActionPending === 'self'
                ? 'Signing out...'
                : 'Sign Out All My Sessions'}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={sessionActionPending !== null}
              onClick={() => void handleLogoutAll('shop')}
              className="gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              {sessionActionPending === 'shop'
                ? 'Signing out shop...'
                : 'Sign Out All Shop Users'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
