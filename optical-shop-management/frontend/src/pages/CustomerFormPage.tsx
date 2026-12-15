import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  UserPlus,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { SmartAlphabetCombobox } from '@/components/masters/SmartAlphabetCombobox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useDebounce } from '@/hooks/useDebounce';
import { api, getApiErrorMessage } from '@/services/api';
import {
  colorToComboboxOption,
  createMasterColor,
  createMasterItem,
  fetchMasterColors,
  fetchMasterItems,
  masterItemToComboboxOption,
  masterQueryKeys,
} from '@/services/masters';
import type {
  Customer,
  CustomerProfileResponse,
  DuplicateMatch,
} from '@/types/api';

const customerFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Customer name must be at least 2 characters')
    .max(150),
  phone: z
    .string()
    .trim()
    .min(6, 'Phone number is too short')
    .max(30)
    .refine(
      (val) => val.replace(/\D/g, '').length >= 7,
      'Phone number must contain at least 7 digits'
    ),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .max(150)
    .optional()
    .or(z.literal('')),
  gender: z.enum(['', 'MALE', 'FEMALE', 'OTHER']),
  dateOfBirth: z.string().trim().optional().or(z.literal('')),
  age: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        const n = Number(val);
        return Number.isInteger(n) && n >= 0 && n <= 130;
      },
      { message: 'Age must be an integer between 0 and 130' }
    ),
  address: z.string().trim().max(400).optional().or(z.literal('')),
  city: z.string().trim().max(100).optional().or(z.literal('')),
  pincode: z.string().trim().max(12).optional().or(z.literal('')),
  occupation: z.string().trim().max(100).optional().or(z.literal('')),
  referredBy: z.string().trim().max(120).optional().or(z.literal('')),
  preferredFrame: z.string().trim().max(200).optional().or(z.literal('')),
  preferredLens: z.string().trim().max(200).optional().or(z.literal('')),
  preferredColor: z.string().trim().max(80).optional().or(z.literal('')),
});

type CustomerFormValues = z.infer<typeof customerFormSchema>;

export function CustomerFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([]);

  const existingQuery = useQuery({
    queryKey: ['customer', id],
    queryFn: async () => {
      const response = await api.get<CustomerProfileResponse>(
        `/customers/${id}`
      );
      return response.data.customer;
    },
    enabled: isEditMode,
  });

  const framesQuery = useQuery({
    queryKey: masterQueryKeys.items({ itemType: 'FRAME' }),
    queryFn: () => fetchMasterItems({ itemType: 'FRAME' }),
  });

  const lensesQuery = useQuery({
    queryKey: masterQueryKeys.items({ itemType: 'LENS' }),
    queryFn: () => fetchMasterItems({ itemType: 'LENS' }),
  });

  const colorsQuery = useQuery({
    queryKey: masterQueryKeys.colors(),
    queryFn: () => fetchMasterColors(),
  });

  const frameOptions = (framesQuery.data?.items ?? []).map((item) =>
    masterItemToComboboxOption(item)
  );
  const lensOptions = (lensesQuery.data?.items ?? []).map((item) =>
    masterItemToComboboxOption(item)
  );
  const colorOptions = (colorsQuery.data ?? []).map(colorToComboboxOption);

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: {
      name: '',
      phone: '',
      alternatePhone: '',
      email: '',
      gender: '',
      dateOfBirth: '',
      age: '',
      address: '',
      city: '',
      pincode: '',
      occupation: '',
      referredBy: '',
      preferredFrame: '',
      preferredLens: '',
      preferredColor: '',
    },
  });

  useEffect(() => {
    const customer = existingQuery.data;
    if (customer) {
      reset({
        name: customer.name,
        phone: customer.phone,
        alternatePhone: customer.alternatePhone ?? '',
        email: customer.email ?? '',
        gender: customer.gender ?? '',
        dateOfBirth: customer.dateOfBirth ?? '',
        age: customer.age !== null ? String(customer.age) : '',
        address: customer.address ?? '',
        city: customer.city ?? '',
        pincode: customer.pincode ?? '',
        occupation: customer.occupation ?? '',
        referredBy: customer.referredBy ?? '',
        preferredFrame: customer.preferredFrame ?? '',
        preferredLens: customer.preferredLens ?? '',
        preferredColor: customer.preferredColor ?? '',
      });
    }
  }, [existingQuery.data, reset]);

  const watchedName = watch('name');
  const watchedPhone = watch('phone');
  const debouncedName = useDebounce(watchedName.trim(), 350);
  const debouncedPhone = useDebounce(watchedPhone.trim(), 350);

  useEffect(() => {
    const digits = debouncedPhone.replace(/\D/g, '');
    if (debouncedName.length < 2 && digits.length < 5) {
      setDuplicateMatches([]);
      return;
    }

    let cancelled = false;
    api
      .post<{ hasDuplicates: boolean; matches: DuplicateMatch[] }>(
        '/customers/check-duplicate',
        {
          name: debouncedName,
          phone: debouncedPhone,
          ...(id ? { excludeCustomerId: id } : {}),
        }
      )
      .then((res) => {
        if (!cancelled) {
          setDuplicateMatches(res.data.matches);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDuplicateMatches([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedName, debouncedPhone, id]);

  const saveMutation = useMutation({
    mutationFn: async (values: CustomerFormValues) => {
      const payload = {
        name: values.name,
        phone: values.phone,
        alternatePhone: values.alternatePhone || null,
        email: values.email || null,
        gender: values.gender || null,
        dateOfBirth: values.dateOfBirth || null,
        age: values.age ? Number(values.age) : null,
        address: values.address || null,
        city: values.city || null,
        pincode: values.pincode || null,
        occupation: values.occupation || null,
        referredBy: values.referredBy || null,
        preferredFrame: values.preferredFrame || null,
        preferredLens: values.preferredLens || null,
        preferredColor: values.preferredColor || null,
      };

      if (isEditMode && id) {
        const res = await api.patch<{ customer: Customer }>(
          `/customers/${id}`,
          payload
        );
        return res.data.customer;
      }

      const res = await api.post<{ customer: Customer }>('/customers', payload);
      return res.data.customer;
    },
    onSuccess: (customer) => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customer', customer.id] });
      navigate(`/customers/${customer.id}`);
    },
    onError: (err) => {
      setServerError(getApiErrorMessage(err));
    },
  });

  const onSubmit = async (values: CustomerFormValues) => {
    setServerError(null);
    await saveMutation.mutateAsync(values);
  };

  if (isEditMode && existingQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon">
            <Link to={isEditMode && id ? `/customers/${id}` : '/customers'}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              {isEditMode ? 'Edit Profile' : 'Customer Registration'}
            </p>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-[#111315]">
                {isEditMode
                  ? existingQuery.data?.name ?? 'Edit Customer'
                  : 'New Customer'}
              </h1>
              {isEditMode && existingQuery.data && (
                <Badge variant="teal" className="font-mono">
                  {existingQuery.data.customerCode}
                </Badge>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Duplicate Check Banner */}
      {duplicateMatches.length > 0 && (
        <Alert variant="blush">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>
            Possible Existing Customer Match ({duplicateMatches.length})
          </AlertTitle>
          <AlertDescription className="mt-2 space-y-2.5">
            <p className="text-xs">
              Matching phone number or similar name found. Open an existing profile or continue if registering a family member sharing the same phone.
            </p>
            <div className="space-y-2">
              {duplicateMatches.map((match) => (
                <div
                  key={match.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-[#9F1239]/20 bg-white px-3 py-2 text-[#111315] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{match.name}</span>
                      <Badge variant="teal" className="font-mono">
                        {match.customerCode}
                      </Badge>
                      <Badge variant="blush" className="text-[10px]">
                        {match.matchReasons.join(' + ')}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-[#6B7280]">
                      {match.phone}
                      {match.city ? ` · ${match.city}` : ''}
                      {match.latestPrescription
                        ? ` · Latest: ${match.latestPrescription.prescriptionCode}`
                        : ''}
                    </p>
                  </div>
                  <Button asChild size="sm" variant="outline" className="shrink-0">
                    <Link to={`/customers/${match.id}`} className="gap-1.5">
                      <span>Open Existing Profile</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="border-b border-[#E5E7EB]">
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#2A9D8F]" />
            Personal &amp; Contact Details
          </CardTitle>
          <CardDescription>
            {isEditMode
              ? 'Customer code is permanent and cannot be modified.'
              : 'Permanent CUS-XXXX code is generated automatically on save.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            {serverError && (
              <Alert variant="blush">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="name">Full Name *</Label>
                <Input
                  id="name"
                  placeholder="e.g. Rajesh Sharma"
                  {...register('name')}
                />
                {errors.name && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.name.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone">Mobile / Phone *</Label>
                <Input
                  id="phone"
                  placeholder="e.g. +91 98765 43210"
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.phone.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="alternatePhone">Alternate Phone</Label>
                <Input
                  id="alternatePhone"
                  placeholder="Optional family/secondary phone"
                  {...register('alternatePhone')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="customer@example.com"
                  {...register('email')}
                />
                {errors.email && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Gender</Label>
                <Controller
                  name="gender"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value || 'NONE'}
                      onValueChange={(val) =>
                        field.onChange(val === 'NONE' ? '' : val)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select gender" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">Not specified</SelectItem>
                        <SelectItem value="MALE">Male</SelectItem>
                        <SelectItem value="FEMALE">Female</SelectItem>
                        <SelectItem value="OTHER">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="age">Age (Years)</Label>
                  <Input
                    id="age"
                    type="number"
                    min={0}
                    max={130}
                    placeholder="e.g. 42"
                    {...register('age')}
                  />
                  {errors.age && (
                    <p className="text-xs text-[#9F1239]">
                      {errors.age.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dateOfBirth">Date of Birth</Label>
                  <Input
                    id="dateOfBirth"
                    type="date"
                    {...register('dateOfBirth')}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <Input
                  id="city"
                  placeholder="e.g. Bengaluru"
                  {...register('city')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pincode">PIN Code</Label>
                <Input
                  id="pincode"
                  placeholder="e.g. 560001"
                  {...register('pincode')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="occupation">Occupation</Label>
                <Input
                  id="occupation"
                  placeholder="e.g. Software Engineer"
                  {...register('occupation')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="referredBy">Referred By</Label>
                <Input
                  id="referredBy"
                  placeholder="e.g. Dr. Mehta / Walk-in"
                  {...register('referredBy')}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="address">Address</Label>
              <Textarea
                id="address"
                rows={2}
                placeholder="House no., street, locality..."
                {...register('address')}
              />
            </div>

            <div className="rounded-xl border border-[#E5E7EB] bg-[#F6F8F9]/60 p-4 space-y-3">
              <div>
                <p className="text-xs font-semibold text-[#111315]">
                  Frame / Lens / Color (Optional)
                </p>
                <p className="text-[11px] text-[#6B7280]">
                  Pick from Name Master or type any custom note. Leave blank if not decided yet.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="preferredFrame">Frame</Label>
                  <Controller
                    name="preferredFrame"
                    control={control}
                    render={({ field }) => (
                      <SmartAlphabetCombobox
                        id="preferredFrame"
                        value={field.value ?? ''}
                        onChange={field.onChange}
                        options={frameOptions}
                        isLoading={framesQuery.isLoading}
                        placeholder="Optional frame..."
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
                    )}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="preferredLens">Lens</Label>
                  <Controller
                    name="preferredLens"
                    control={control}
                    render={({ field }) => (
                      <SmartAlphabetCombobox
                        id="preferredLens"
                        value={field.value ?? ''}
                        onChange={field.onChange}
                        options={lensOptions}
                        isLoading={lensesQuery.isLoading}
                        placeholder="Optional lens..."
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
                    )}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="preferredColor">Color</Label>
                  <Controller
                    name="preferredColor"
                    control={control}
                    render={({ field }) => (
                      <SmartAlphabetCombobox
                        id="preferredColor"
                        value={field.value ?? ''}
                        onChange={field.onChange}
                        options={colorOptions}
                        isLoading={colorsQuery.isLoading}
                        placeholder="Optional color..."
                        allowQuickAdd
                        onQuickAdd={async (text) => {
                          const created = await createMasterColor(text);
                          await queryClient.invalidateQueries({
                            queryKey: masterQueryKeys.colors(),
                          });
                          return colorToComboboxOption(created);
                        }}
                      />
                    )}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#E5E7EB] pt-4">
              <Button type="button" variant="outline" asChild>
                <Link to={isEditMode && id ? `/customers/${id}` : '/customers'}>
                  Cancel
                </Link>
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? 'Saving...'
                  : isEditMode
                    ? 'Save Changes'
                    : 'Create Customer'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
