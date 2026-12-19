import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Lock,
  Store,
  UserCheck,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { useAuth } from '@/context/AuthContext';
import { SHOP_BRANDING_QUERY_KEY } from '@/hooks/useShopBranding';
import { api, getApiErrorMessage } from '@/services/api';
import type { AuthUser } from '@/types/api';

const registerShopFormSchema = z
  .object({
    ownerName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(150),
    ownerEmail: z.string().trim().email('Enter a valid owner email').max(150),
    ownerPhone: z
      .string()
      .trim()
      .min(6, 'Mobile number is required')
      .refine(
        (v) => v.replace(/\D/g, '').length >= 7,
        'Enter at least 7 digits'
      ),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .refine(
        (v) => /[a-zA-Z]/.test(v) && /\d/.test(v),
        'Include at least 1 letter and 1 number'
      ),
    confirmPassword: z.string().min(1, 'Confirm your password'),
    inviteCode: z.string().trim().max(200).optional(),
    shopName: z.string().trim().min(2, 'Shop name is required').max(150),
    shopPhone: z
      .string()
      .trim()
      .min(6, 'Shop phone is required')
      .refine(
        (v) => v.replace(/\D/g, '').length >= 7,
        'Enter at least 7 digits'
      ),
    shopEmail: z
      .string()
      .trim()
      .refine(
        (v) => !v || z.string().email().safeParse(v).success,
        'Enter a valid shop email'
      ),
    addressLine1: z.string().trim().min(2, 'Address is required').max(200),
    addressLine2: z.string().trim().max(200),
    city: z.string().trim().min(2, 'City is required').max(100),
    state: z.string().trim().min(2, 'State is required').max(100),
    pincode: z.string().trim().min(4, 'PIN code is required').max(12),
    gstin: z.string().trim().max(60),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type RegisterShopFormValues = z.infer<typeof registerShopFormSchema>;

export function RegisterShopPage() {
  const { isAuthenticated, isLoading: authLoading, setAuthenticatedUser } =
    useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<1 | 2>(1);
  const [serverError, setServerError] = useState<string | null>(null);

  const setupStatusQuery = useQuery({
    queryKey: ['auth', 'setup-status'],
    queryFn: async () => {
      const response = await api.get<{
        isInitialized: boolean;
        registrationEnabled?: boolean;
        inviteRequired?: boolean;
      }>('/auth/setup-status');
      return response.data;
    },
    retry: false,
  });

  const registrationDisabled =
    setupStatusQuery.data?.registrationEnabled === false;
  const inviteRequired = Boolean(setupStatusQuery.data?.inviteRequired);

  const {
    register,
    trigger,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterShopFormValues>({
    resolver: zodResolver(registerShopFormSchema),
    defaultValues: {
      ownerName: '',
      ownerEmail: '',
      ownerPhone: '',
      password: '',
      confirmPassword: '',
      inviteCode: '',
      shopName: '',
      shopPhone: '',
      shopEmail: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      pincode: '',
      gstin: '',
    },
  });

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9] px-4 py-10">
        <div className="w-full max-w-lg space-y-4">
          <Skeleton className="mx-auto h-12 w-12 rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  if (registrationDisabled) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9] px-4 py-10">
        <div className="w-full max-w-md space-y-5">
          <div className="flex flex-col items-center text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111315]">
              Vision+ Optician
            </h1>
            <p className="mt-1 text-xs font-medium uppercase tracking-wider text-[#9CA3AF]">
              Shop Registration Locked
            </p>
          </div>
          <Card>
            <CardHeader className="border-b border-[#E5E7EB]">
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-[#9F1239]" />
                Registration Disabled
              </CardTitle>
              <CardDescription>
                New shop registration is currently disabled on this server.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-5">
              <Button asChild className="w-full" variant="outline">
                <Link to="/login">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Sign In
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const handleNextStep = async () => {
    setServerError(null);
    const valid = await trigger([
      'ownerName',
      'ownerEmail',
      'ownerPhone',
      'password',
      'confirmPassword',
    ]);
    if (valid) {
      setStep(2);
    }
  };

  const onSubmit = async (values: RegisterShopFormValues) => {
    setServerError(null);
    try {
      const formData = new FormData();
      formData.append('ownerName', values.ownerName);
      formData.append('ownerEmail', values.ownerEmail);
      formData.append('ownerPhone', values.ownerPhone);
      formData.append('password', values.password);
      formData.append('shopName', values.shopName);
      formData.append('shopPhone', values.shopPhone);
      if (values.shopEmail) formData.append('shopEmail', values.shopEmail);
      formData.append('addressLine1', values.addressLine1);
      if (values.addressLine2) {
        formData.append('addressLine2', values.addressLine2);
      }
      formData.append('city', values.city);
      formData.append('state', values.state);
      formData.append('pincode', values.pincode);
      if (values.gstin) formData.append('gstin', values.gstin);
      if (values.inviteCode) formData.append('inviteCode', values.inviteCode);

      const response = await api.post<{ user: AuthUser }>(
        '/auth/register-shop',
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
        }
      );

      queryClient.clear();
      setAuthenticatedUser(response.data.user);
      queryClient.setQueryData(SHOP_BRANDING_QUERY_KEY, {
        shopName: values.shopName.trim(),
      });
      navigate('/', { replace: true });
    } catch (error) {
      setServerError(getApiErrorMessage(error));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9] px-4 py-8 sm:py-12">
      <div className="w-full max-w-lg space-y-5">
        <div className="flex flex-col items-center text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-[#111315]">
            Vision+ Optician
          </h1>
          <p className="mt-1 text-xs font-medium uppercase tracking-wider text-[#9CA3AF]">
            Create New Shop Workspace
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E5E7EB] bg-white p-1.5">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
              step === 1
                ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                : 'text-[#6B7280] hover:bg-[#F6F8F9]'
            }`}
          >
            {step > 1 ? (
              <Check className="h-3.5 w-3.5 text-[#2A9D8F]" />
            ) : (
              <UserCheck className="h-3.5 w-3.5" />
            )}
            <span>1. Owner Account</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void handleNextStep();
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
              step === 2
                ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                : 'text-[#6B7280] hover:bg-[#F6F8F9]'
            }`}
          >
            <Store className="h-3.5 w-3.5" />
            <span>2. Shop Details</span>
          </button>
        </div>

        <Card>
          <CardHeader className="border-b border-[#E5E7EB]">
            <CardTitle className="text-base">
              {step === 1 ? 'Step 1: Owner Account' : 'Step 2: Shop Details'}
            </CardTitle>
            <CardDescription>
              {step === 1
                ? 'Create the primary owner login for your dedicated optical shop workspace.'
                : 'Enter your shop contact and address details.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-5">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {serverError && (
                <Alert variant="blush">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{serverError}</AlertDescription>
                </Alert>
              )}

              {step === 1 ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="ownerName">Full Name *</Label>
                    <Input
                      id="ownerName"
                      placeholder="e.g. Rajesh Verma"
                      {...register('ownerName')}
                    />
                    {errors.ownerName && (
                      <p className="text-xs text-[#9F1239]">
                        {errors.ownerName.message}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ownerEmail">Email Address *</Label>
                      <Input
                        id="ownerEmail"
                        type="email"
                        placeholder="owner@shop.in"
                        {...register('ownerEmail')}
                      />
                      {errors.ownerEmail && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.ownerEmail.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="ownerPhone">Mobile Number *</Label>
                      <Input
                        id="ownerPhone"
                        placeholder="+91 98765 43210"
                        {...register('ownerPhone')}
                      />
                      {errors.ownerPhone && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.ownerPhone.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="password">Password *</Label>
                      <Input
                        id="password"
                        type="password"
                        placeholder="Min 8 characters"
                        {...register('password')}
                      />
                      {errors.password && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.password.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="confirmPassword">
                        Confirm Password *
                      </Label>
                      <Input
                        id="confirmPassword"
                        type="password"
                        placeholder="Repeat password"
                        {...register('confirmPassword')}
                      />
                      {errors.confirmPassword && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.confirmPassword.message}
                        </p>
                      )}
                    </div>
                  </div>

                  {inviteRequired && (
                    <div className="space-y-1.5">
                      <Label htmlFor="inviteCode">Shop Invite Code *</Label>
                      <Input
                        id="inviteCode"
                        type="password"
                        autoComplete="off"
                        placeholder="Enter provisioning invite code"
                        {...register('inviteCode')}
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2A9D8F] hover:text-[#21867A] hover:underline"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back to Sign In
                    </Link>
                    <Button
                      type="button"
                      onClick={() => void handleNextStep()}
                      className="gap-1.5"
                    >
                      <span>Continue</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="shopName">Shop Name *</Label>
                      <Input
                        id="shopName"
                        placeholder="Vision+ Optician"
                        {...register('shopName')}
                      />
                      {errors.shopName && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.shopName.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="shopPhone">Shop Phone *</Label>
                      <Input
                        id="shopPhone"
                        placeholder="9876543210"
                        {...register('shopPhone')}
                      />
                      {errors.shopPhone && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.shopPhone.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="shopEmail">Shop Email (optional)</Label>
                      <Input
                        id="shopEmail"
                        type="email"
                        placeholder="contact@visionoptical.in"
                        {...register('shopEmail')}
                      />
                      {errors.shopEmail && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.shopEmail.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="gstin">GSTIN (optional)</Label>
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
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="addressLine1">Address Line 1 *</Label>
                    <Input
                      id="addressLine1"
                      placeholder="Shop No. 12, Main Market Road"
                      {...register('addressLine1')}
                    />
                    {errors.addressLine1 && (
                      <p className="text-xs text-[#9F1239]">
                        {errors.addressLine1.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="addressLine2">
                      Address Line 2 (optional)
                    </Label>
                    <Input
                      id="addressLine2"
                      placeholder="Landmark, floor..."
                      {...register('addressLine2')}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="city">City *</Label>
                      <Input
                        id="city"
                        placeholder="Bengaluru"
                        {...register('city')}
                      />
                      {errors.city && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.city.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="state">State *</Label>
                      <Input
                        id="state"
                        placeholder="Karnataka"
                        {...register('state')}
                      />
                      {errors.state && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.state.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pincode">PIN Code *</Label>
                      <Input
                        id="pincode"
                        placeholder="560001"
                        {...register('pincode')}
                      />
                      {errors.pincode && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.pincode.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(1)}
                      className="gap-1.5"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Back</span>
                    </Button>
                    <Button type="submit" disabled={isSubmitting}>
                      {isSubmitting
                        ? 'Creating Shop...'
                        : 'Create Shop & Sign In'}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
