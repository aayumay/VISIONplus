import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  CheckCircle2,
  Glasses,
  KeyRound,
  Mail,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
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
import { api, getApiErrorMessage } from '@/services/api';

const emailSchema = z.object({
  email: z.string().trim().email('Enter your registered email address'),
});

const otpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

const resetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(128),
    confirmPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function ForgotPasswordPage() {
  const [step, setStep] = useState<'EMAIL' | 'OTP' | 'RESET' | 'DONE'>('EMAIL');
  const [targetEmail, setTargetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const emailForm = useForm<z.infer<typeof emailSchema>>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
  });

  const otpForm = useForm<z.infer<typeof otpSchema>>({
    resolver: zodResolver(otpSchema),
    defaultValues: { otp: '' },
  });

  const resetForm = useForm<z.infer<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const requestOtp = async (email: string) => {
    setServerError(null);
    setInfoMessage(null);
    try {
      const response = await api.post<{
        message: string;
        cooldownSeconds: number;
      }>('/auth/forgot-password', { email });
      setTargetEmail(email.trim().toLowerCase());
      setInfoMessage(response.data.message);
      setCountdown(response.data.cooldownSeconds ?? 60);
      setStep('OTP');
    } catch (error) {
      setServerError(getApiErrorMessage(error));
    }
  };

  const handleVerifyOtp = async (values: z.infer<typeof otpSchema>) => {
    setServerError(null);
    setInfoMessage(null);
    try {
      const response = await api.post<{ resetToken: string }>(
        '/auth/verify-otp',
        {
          email: targetEmail,
          otp: values.otp,
        }
      );
      setResetToken(response.data.resetToken);
      setStep('RESET');
    } catch (error) {
      setServerError(getApiErrorMessage(error));
    }
  };

  const handleResetPassword = async (
    values: z.infer<typeof resetPasswordSchema>
  ) => {
    setServerError(null);
    try {
      await api.post('/auth/reset-password', {
        resetToken,
        newPassword: values.newPassword,
      });
      setStep('DONE');
    } catch (error) {
      setServerError(getApiErrorMessage(error));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#2A9D8F]/20 bg-[#E6F6F4] text-[#2A9D8F]">
            <Glasses className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-xl font-semibold tracking-tight text-[#111315]">
            Vision+ Optical
          </h1>
          <p className="mt-1 text-xs font-medium uppercase tracking-wider text-[#9CA3AF]">
            Account Recovery
          </p>
        </div>

        <Card>
          <CardHeader className="border-b border-[#E5E7EB]">
            <CardTitle className="flex items-center gap-2 text-base">
              {step === 'EMAIL' && (
                <>
                  <Mail className="h-4 w-4 text-[#2A9D8F]" />
                  Reset Password
                </>
              )}
              {step === 'OTP' && (
                <>
                  <KeyRound className="h-4 w-4 text-[#2A9D8F]" />
                  Enter Verification Code
                </>
              )}
              {step === 'RESET' && (
                <>
                  <KeyRound className="h-4 w-4 text-[#2A9D8F]" />
                  Set New Password
                </>
              )}
              {step === 'DONE' && (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#2A9D8F]" />
                  Password Updated
                </>
              )}
            </CardTitle>
            <CardDescription>
              {step === 'EMAIL' &&
                'Enter your registered email to receive a 6-digit OTP.'}
              {step === 'OTP' &&
                `Enter the 6-digit code sent to ${targetEmail}. Valid for 5 minutes.`}
              {step === 'RESET' &&
                'Choose a new password. All existing sessions will be signed out.'}
              {step === 'DONE' &&
                'Your password has been updated and active sessions were revoked.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-5">
            {serverError && (
              <Alert variant="blush" className="mb-4">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            )}

            {infoMessage && step === 'OTP' && (
              <Alert variant="teal" className="mb-4">
                <AlertDescription className="text-xs">
                  {infoMessage}
                </AlertDescription>
              </Alert>
            )}

            {step === 'EMAIL' && (
              <form
                onSubmit={emailForm.handleSubmit((v) => requestOtp(v.email))}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="recoveryEmail">Registered Email</Label>
                  <Input
                    id="recoveryEmail"
                    type="email"
                    autoComplete="email"
                    placeholder="owner@visionoptical.in"
                    {...emailForm.register('email')}
                  />
                  {emailForm.formState.errors.email && (
                    <p className="text-xs text-[#9F1239]">
                      {emailForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={emailForm.formState.isSubmitting}
                >
                  {emailForm.formState.isSubmitting
                    ? 'Sending Code...'
                    : 'Send Verification Code'}
                </Button>

                <div className="text-center">
                  <Link
                    to="/login"
                    className="text-xs font-medium text-[#6B7280] hover:text-[#111315] hover:underline"
                  >
                    Back to Sign In
                  </Link>
                </div>
              </form>
            )}

            {step === 'OTP' && (
              <form
                onSubmit={otpForm.handleSubmit(handleVerifyOtp)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="otpCode">6-Digit OTP</Label>
                  <Input
                    id="otpCode"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    className="text-center font-mono text-lg tracking-[0.35em]"
                    {...otpForm.register('otp')}
                  />
                  {otpForm.formState.errors.otp && (
                    <p className="text-xs text-[#9F1239]">
                      {otpForm.formState.errors.otp.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={otpForm.formState.isSubmitting}
                >
                  {otpForm.formState.isSubmitting
                    ? 'Verifying...'
                    : 'Verify Code'}
                </Button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    disabled={countdown > 0}
                    onClick={() => void requestOtp(targetEmail)}
                    className="font-medium text-[#2A9D8F] hover:underline disabled:cursor-not-allowed disabled:text-[#9CA3AF] disabled:no-underline cursor-pointer"
                  >
                    {countdown > 0
                      ? `Resend OTP in ${countdown}s`
                      : 'Resend OTP'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setServerError(null);
                      setStep('EMAIL');
                    }}
                    className="text-[#6B7280] hover:text-[#111315] hover:underline cursor-pointer"
                  >
                    Change Email
                  </button>
                </div>
              </form>
            )}

            {step === 'RESET' && (
              <form
                onSubmit={resetForm.handleSubmit(handleResetPassword)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="newPassword">New Password</Label>
                  <Input
                    id="newPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    {...resetForm.register('newPassword')}
                  />
                  {resetForm.formState.errors.newPassword && (
                    <p className="text-xs text-[#9F1239]">
                      {resetForm.formState.errors.newPassword.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirmNewPassword">
                    Confirm New Password
                  </Label>
                  <Input
                    id="confirmNewPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Repeat new password"
                    {...resetForm.register('confirmPassword')}
                  />
                  {resetForm.formState.errors.confirmPassword && (
                    <p className="text-xs text-[#9F1239]">
                      {resetForm.formState.errors.confirmPassword.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={resetForm.formState.isSubmitting}
                >
                  {resetForm.formState.isSubmitting
                    ? 'Updating Password...'
                    : 'Reset Password'}
                </Button>
              </form>
            )}

            {step === 'DONE' && (
              <div className="space-y-4 text-center">
                <p className="text-sm text-[#6B7280]">
                  You can now sign in with your new password.
                </p>
                <Button asChild className="w-full" size="lg">
                  <Link to="/login">Go to Sign In</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
