import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Lock, UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { InstallAppButton } from '@/components/InstallAppPrompt';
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
import { api, getApiErrorMessage } from '@/services/api';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  const setupStatusQuery = useQuery({
    queryKey: ['auth', 'setup-status'],
    queryFn: async () => {
      const res = await api.get<{ isInitialized: boolean }>(
        '/auth/setup-status'
      );
      return res.data;
    },
    staleTime: 60_000,
    retry: false,
  });

  const fromPath =
    (location.state as { from?: { pathname?: string } } | null)?.from
      ?.pathname ?? '/';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  if (isLoading || setupStatusQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9] px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <Skeleton className="mx-auto h-12 w-12 rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={fromPath} replace />;
  }

  if (setupStatusQuery.data?.isInitialized === false) {
    return <Navigate to="/register-shop" replace />;
  }

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      await login(values);
      navigate(fromPath, { replace: true });
    } catch (error) {
      setServerError(getApiErrorMessage(error));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-[#111315]">
            Vision+ Optician
          </h1>
          <p className="mt-1 text-xs font-medium uppercase tracking-wider text-[#9CA3AF]">
            Clinical &amp; Counter Management
          </p>
        </div>

        <Card>
          <CardHeader className="border-b border-[#E5E7EB]">
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-[#2A9D8F]" />
              Staff Sign In
            </CardTitle>
            <CardDescription>
              Sign in with your shop credentials to access customer and Rx records.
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

              <div className="space-y-1.5">
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="owner@visionoptical.in"
                  {...register('email')}
                />
                {errors.email && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-[#2A9D8F] hover:text-[#21867A] hover:underline"
                  >
                    Forgot Password?
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  {...register('password')}
                />
                {errors.password && (
                  <p className="text-xs text-[#9F1239]">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                size="lg"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>

            <div className="mt-4 border-t border-[#E5E7EB] pt-4 text-center">
              <p className="mb-2 text-xs text-[#6B7280]">
                New user? Create an account first.
              </p>
              <Button variant="outline" size="lg" className="w-full" asChild>
                <Link to="/register" state={location.state}>
                  <UserPlus className="h-4 w-4" />
                  Register
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-center">
          <InstallAppButton variant="ghost" />
        </div>
      </div>
    </div>
  );
}
