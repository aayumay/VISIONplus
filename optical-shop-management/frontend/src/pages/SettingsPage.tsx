import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Settings as SettingsIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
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
import { SHOP_BRANDING_QUERY_KEY } from '@/hooks/useShopBranding';
import { api, getApiErrorMessage } from '@/services/api';
import { counterQueryKeys } from '@/services/counter';
import type { ShopSettings } from '@/types/api';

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
  terms: z.string().trim().max(500),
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
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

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
        terms: s.terms ?? DEFAULT_SHOP_TERMS,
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

  return (
    <div className="mx-auto max-w-3xl space-y-5">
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
    </div>
  );
}
