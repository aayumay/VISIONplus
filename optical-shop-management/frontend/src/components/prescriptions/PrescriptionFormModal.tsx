import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Eye } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api, getApiErrorMessage } from '@/services/api';
import type { Prescription, RxType } from '@/types/api';

function isQuarterStep(val: number): boolean {
  const scaled = Math.round(val * 100);
  return Math.abs(val * 100 - scaled) < 1e-6 && scaled % 25 === 0;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : Number.NaN;
}

const optionalPowerField = z.string().superRefine((val, ctx) => {
  const trimmed = val.trim();
  if (!trimmed) return;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Must be a valid number',
    });
    return;
  }
  if (num < -25 || num > 25) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Must be between -25.00 and +25.00',
    });
    return;
  }
  if (!isQuarterStep(num)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Must be in 0.25 D steps',
    });
  }
});

const optionalAxisField = z.string().superRefine((val, ctx) => {
  const trimmed = val.trim();
  if (!trimmed) return;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 180) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Axis must be 1–180',
    });
  }
});

const optionalPdField = z.string().superRefine((val, ctx) => {
  const trimmed = val.trim();
  if (!trimmed) return;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 15 || num > 85) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'PD must be 15.0–85.0 mm',
    });
    return;
  }
  const scaled = Math.round(num * 10);
  if (Math.abs(num * 10 - scaled) >= 1e-6) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Max 1 decimal place',
    });
  }
});

const prescriptionFormSchema = z
  .object({
    rxType: z.enum([
      'SPECTACLES',
      'CONTACT_LENS',
      'READING',
      'BIFOCAL',
      'PROGRESSIVE',
    ]),
    prescriptionDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Prescription date is required'),
    nextReviewDate: z
      .string()
      .refine(
        (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v),
        'Must be a valid date'
      ),
    doctorName: z.string().max(120),
    odSph: optionalPowerField,
    odCyl: optionalPowerField,
    odAxis: optionalAxisField,
    odAdd: optionalPowerField,
    odPrism: optionalPowerField,
    odPrismBase: z.enum(['', 'IN', 'OUT', 'UP', 'DOWN']),
    odVa: z.string().max(24),
    osSph: optionalPowerField,
    osCyl: optionalPowerField,
    osAxis: optionalAxisField,
    osAdd: optionalPowerField,
    osPrism: optionalPowerField,
    osPrismBase: z.enum(['', 'IN', 'OUT', 'UP', 'DOWN']),
    osVa: z.string().max(24),
    distancePd: optionalPdField,
    nearPd: optionalPdField,
    rightMonoPd: optionalPdField,
    leftMonoPd: optionalPdField,
    lensRecommendation: z.string().max(300),
    notes: z.string().max(2000),
    editReason: z.string().max(500),
  })
  .superRefine((data, ctx) => {
    const checkEye = (
      cylRaw: string,
      axisRaw: string,
      axisKey: 'odAxis' | 'osAxis'
    ) => {
      const cyl = parseOptionalNumber(cylRaw);
      const axis = parseOptionalNumber(axisRaw);
      const hasNonZeroCyl = cyl !== null && !Number.isNaN(cyl) && cyl !== 0;

      if (hasNonZeroCyl && axis === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [axisKey],
          message: 'Required when CYL ≠ 0',
        });
      }
      if (!hasNonZeroCyl && axis !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [axisKey],
          message: 'Must be empty when CYL is 0/empty',
        });
      }
    };

    checkEye(data.odCyl, data.odAxis, 'odAxis');
    checkEye(data.osCyl, data.osAxis, 'osAxis');
  });

type RxFormValues = z.infer<typeof prescriptionFormSchema>;

interface PrescriptionFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  customerName: string;
  prescription?: Prescription | null;
  onSaved?: () => void;
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildDefaultValues(rx?: Prescription | null): RxFormValues {
  if (!rx) {
    return {
      rxType: 'SPECTACLES',
      prescriptionDate: getTodayDateString(),
      nextReviewDate: '',
      doctorName: '',
      odSph: '',
      odCyl: '',
      odAxis: '',
      odAdd: '',
      odPrism: '',
      odPrismBase: '',
      odVa: '6/6',
      osSph: '',
      osCyl: '',
      osAxis: '',
      osAdd: '',
      osPrism: '',
      osPrismBase: '',
      osVa: '6/6',
      distancePd: '',
      nearPd: '',
      rightMonoPd: '',
      leftMonoPd: '',
      lensRecommendation: '',
      notes: '',
      editReason: '',
    };
  }

  return {
    rxType: rx.rxType,
    prescriptionDate: rx.prescriptionDate,
    nextReviewDate: rx.nextReviewDate ?? '',
    doctorName: rx.doctorName ?? '',
    odSph: rx.odSph ?? '',
    odCyl: rx.odCyl ?? '',
    odAxis: rx.odAxis !== null ? String(rx.odAxis) : '',
    odAdd: rx.odAdd ?? '',
    odPrism: rx.odPrism ?? '',
    odPrismBase:
      (rx.odPrismBase as '' | 'IN' | 'OUT' | 'UP' | 'DOWN' | null) ?? '',
    odVa: rx.odVa ?? '',
    osSph: rx.osSph ?? '',
    osCyl: rx.osCyl ?? '',
    osAxis: rx.osAxis !== null ? String(rx.osAxis) : '',
    osAdd: rx.osAdd ?? '',
    osPrism: rx.osPrism ?? '',
    osPrismBase:
      (rx.osPrismBase as '' | 'IN' | 'OUT' | 'UP' | 'DOWN' | null) ?? '',
    osVa: rx.osVa ?? '',
    distancePd: rx.pd ?? '',
    nearPd: rx.nearPd ?? '',
    rightMonoPd: rx.odPd ?? '',
    leftMonoPd: rx.osPd ?? '',
    lensRecommendation: rx.lensRecommendation ?? '',
    notes: rx.notes ?? '',
    editReason: '',
  };
}

export function PrescriptionFormModal({
  open,
  onOpenChange,
  customerId,
  customerName,
  prescription,
  onSaved,
}: PrescriptionFormModalProps) {
  const isEditMode = Boolean(prescription);
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RxFormValues>({
    resolver: zodResolver(prescriptionFormSchema),
    defaultValues: buildDefaultValues(prescription),
  });

  useEffect(() => {
    if (open) {
      setServerError(null);
      reset(buildDefaultValues(prescription));
    }
  }, [open, prescription, reset]);

  const odCylValue = watch('odCyl');
  const osCylValue = watch('osCyl');

  const isCylActive = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    const n = Number(trimmed);
    return Number.isFinite(n) && n !== 0;
  };

  const odAxisEnabled = isCylActive(odCylValue);
  const osAxisEnabled = isCylActive(osCylValue);

  useEffect(() => {
    if (!odAxisEnabled) {
      setValue('odAxis', '', { shouldValidate: true });
    }
  }, [odAxisEnabled, setValue]);

  useEffect(() => {
    if (!osAxisEnabled) {
      setValue('osAxis', '', { shouldValidate: true });
    }
  }, [osAxisEnabled, setValue]);

  const mutation = useMutation({
    mutationFn: async (values: RxFormValues) => {
      const payload = {
        rxType: values.rxType as RxType,
        prescriptionDate: values.prescriptionDate,
        nextReviewDate: values.nextReviewDate || null,
        doctorName: values.doctorName.trim() || null,
        odSph: parseOptionalNumber(values.odSph),
        odCyl: parseOptionalNumber(values.odCyl),
        odAxis: parseOptionalNumber(values.odAxis),
        odAdd: parseOptionalNumber(values.odAdd),
        odPrism: parseOptionalNumber(values.odPrism),
        odPrismBase: values.odPrismBase || null,
        odVa: values.odVa.trim() || null,
        osSph: parseOptionalNumber(values.osSph),
        osCyl: parseOptionalNumber(values.osCyl),
        osAxis: parseOptionalNumber(values.osAxis),
        osAdd: parseOptionalNumber(values.osAdd),
        osPrism: parseOptionalNumber(values.osPrism),
        osPrismBase: values.osPrismBase || null,
        osVa: values.osVa.trim() || null,
        pd: parseOptionalNumber(values.distancePd),
        nearPd: parseOptionalNumber(values.nearPd),
        odPd: parseOptionalNumber(values.rightMonoPd),
        osPd: parseOptionalNumber(values.leftMonoPd),
        lensRecommendation: values.lensRecommendation.trim() || null,
        notes: values.notes.trim() || null,
      };

      if (isEditMode && prescription) {
        await api.patch(`/prescriptions/${prescription.id}`, {
          ...payload,
          ...(values.editReason.trim()
            ? { editReason: values.editReason.trim() }
            : {}),
        });
      } else {
        await api.post('/prescriptions', {
          customerId,
          ...payload,
        });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      await queryClient.invalidateQueries({
        queryKey: ['prescriptions', 'upcoming-reviews'],
      });
      onOpenChange(false);
      onSaved?.();
    },
    onError: (err) => {
      setServerError(getApiErrorMessage(err));
    },
  });

  const onSubmit = async (values: RxFormValues) => {
    setServerError(null);
    await mutation.mutateAsync(values);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[5%] max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <Eye className="h-4 w-4 text-[#2A9D8F]" />
            <span>
              {isEditMode ? 'Edit Prescription' : 'Add New Prescription'}
            </span>
            {isEditMode && prescription && (
              <Badge variant="teal" className="font-mono">
                {prescription.prescriptionCode}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Patient: <span className="font-medium text-[#111315]">{customerName}</span>
            {isEditMode
              ? ' — Saving edits writes before/after snapshots to the audit log.'
              : ' — Powers must be in 0.25 D increments (-25.00 to +25.00).'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 p-5">
          {serverError && (
            <Alert variant="blush">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          {/* Top Metadata Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Rx Type *</Label>
              <Controller
                name="rxType"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SPECTACLES">Spectacles</SelectItem>
                      <SelectItem value="PROGRESSIVE">Progressive</SelectItem>
                      <SelectItem value="BIFOCAL">Bifocal</SelectItem>
                      <SelectItem value="READING">Reading</SelectItem>
                      <SelectItem value="CONTACT_LENS">Contact Lens</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prescriptionDate">Exam / Rx Date *</Label>
              <Input
                id="prescriptionDate"
                type="date"
                {...register('prescriptionDate')}
              />
              {errors.prescriptionDate && (
                <p className="text-xs text-[#9F1239]">
                  {errors.prescriptionDate.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nextReviewDate">Next Review Date</Label>
              <Input
                id="nextReviewDate"
                type="date"
                {...register('nextReviewDate')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="doctorName">Optometrist / Doctor</Label>
              <Input
                id="doctorName"
                placeholder="e.g. Dr. Ananya Rao"
                {...register('doctorName')}
              />
            </div>
          </div>

          {/* Side-by-Side OD & OS Clinical Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Right Eye (OD) */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F6F8F9]/60 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#111315]">
                  Right Eye (OD)
                </span>
                <Badge variant="teal" className="text-[10px]">
                  Oculus Dexter
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="odSph">SPH</Label>
                  <Input
                    id="odSph"
                    placeholder="-1.25"
                    className="font-mono"
                    {...register('odSph')}
                  />
                  {errors.odSph && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.odSph.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="odCyl">CYL</Label>
                  <Input
                    id="odCyl"
                    placeholder="-0.50"
                    className="font-mono"
                    {...register('odCyl')}
                  />
                  {errors.odCyl && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.odCyl.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="odAxis">AXIS</Label>
                  <Input
                    id="odAxis"
                    placeholder={odAxisEnabled ? '90' : '—'}
                    disabled={!odAxisEnabled}
                    className="font-mono"
                    {...register('odAxis')}
                  />
                  {errors.odAxis && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.odAxis.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="odAdd">ADD</Label>
                  <Input
                    id="odAdd"
                    placeholder="+1.50"
                    className="font-mono"
                    {...register('odAdd')}
                  />
                  {errors.odAdd && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.odAdd.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="odPrism">PRISM</Label>
                  <Input
                    id="odPrism"
                    placeholder="0.50"
                    className="font-mono"
                    {...register('odPrism')}
                  />
                  {errors.odPrism && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.odPrism.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label>BASE</Label>
                  <Controller
                    name="odPrismBase"
                    control={control}
                    render={({ field }) => (
                      <Select
                        value={field.value || 'NONE'}
                        onValueChange={(v) =>
                          field.onChange(v === 'NONE' ? '' : v)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="—" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NONE">—</SelectItem>
                          <SelectItem value="IN">IN</SelectItem>
                          <SelectItem value="OUT">OUT</SelectItem>
                          <SelectItem value="UP">UP</SelectItem>
                          <SelectItem value="DOWN">DOWN</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <div className="col-span-2 space-y-1">
                  <Label htmlFor="odVa">Visual Acuity (VA)</Label>
                  <Input id="odVa" placeholder="6/6" {...register('odVa')} />
                </div>
              </div>
            </div>

            {/* Left Eye (OS) */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F6F8F9]/60 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#111315]">
                  Left Eye (OS)
                </span>
                <Badge variant="outline" className="text-[10px]">
                  Oculus Sinister
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="osSph">SPH</Label>
                  <Input
                    id="osSph"
                    placeholder="-1.25"
                    className="font-mono"
                    {...register('osSph')}
                  />
                  {errors.osSph && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.osSph.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="osCyl">CYL</Label>
                  <Input
                    id="osCyl"
                    placeholder="-0.50"
                    className="font-mono"
                    {...register('osCyl')}
                  />
                  {errors.osCyl && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.osCyl.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="osAxis">AXIS</Label>
                  <Input
                    id="osAxis"
                    placeholder={osAxisEnabled ? '90' : '—'}
                    disabled={!osAxisEnabled}
                    className="font-mono"
                    {...register('osAxis')}
                  />
                  {errors.osAxis && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.osAxis.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="osAdd">ADD</Label>
                  <Input
                    id="osAdd"
                    placeholder="+1.50"
                    className="font-mono"
                    {...register('osAdd')}
                  />
                  {errors.osAdd && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.osAdd.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="osPrism">PRISM</Label>
                  <Input
                    id="osPrism"
                    placeholder="0.50"
                    className="font-mono"
                    {...register('osPrism')}
                  />
                  {errors.osPrism && (
                    <p className="text-[11px] text-[#9F1239]">
                      {errors.osPrism.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label>BASE</Label>
                  <Controller
                    name="osPrismBase"
                    control={control}
                    render={({ field }) => (
                      <Select
                        value={field.value || 'NONE'}
                        onValueChange={(v) =>
                          field.onChange(v === 'NONE' ? '' : v)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="—" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NONE">—</SelectItem>
                          <SelectItem value="IN">IN</SelectItem>
                          <SelectItem value="OUT">OUT</SelectItem>
                          <SelectItem value="UP">UP</SelectItem>
                          <SelectItem value="DOWN">DOWN</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <div className="col-span-2 space-y-1">
                  <Label htmlFor="osVa">Visual Acuity (VA)</Label>
                  <Input id="osVa" placeholder="6/6" {...register('osVa')} />
                </div>
              </div>
            </div>
          </div>

          {/* Pupillary Distance (PD) Row */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="distancePd">Distance PD (mm)</Label>
              <Input
                id="distancePd"
                placeholder="63.0"
                className="font-mono"
                {...register('distancePd')}
              />
              {errors.distancePd && (
                <p className="text-xs text-[#9F1239]">
                  {errors.distancePd.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nearPd">Near PD (mm)</Label>
              <Input
                id="nearPd"
                placeholder="60.0"
                className="font-mono"
                {...register('nearPd')}
              />
              {errors.nearPd && (
                <p className="text-xs text-[#9F1239]">
                  {errors.nearPd.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rightMonoPd">Right Mono PD (mm)</Label>
              <Input
                id="rightMonoPd"
                placeholder="31.5"
                className="font-mono"
                {...register('rightMonoPd')}
              />
              {errors.rightMonoPd && (
                <p className="text-xs text-[#9F1239]">
                  {errors.rightMonoPd.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="leftMonoPd">Left Mono PD (mm)</Label>
              <Input
                id="leftMonoPd"
                placeholder="31.5"
                className="font-mono"
                {...register('leftMonoPd')}
              />
              {errors.leftMonoPd && (
                <p className="text-xs text-[#9F1239]">
                  {errors.leftMonoPd.message}
                </p>
              )}
            </div>
          </div>

          {/* Recommendation & Notes */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lensRecommendation">Lens Recommendation</Label>
              <Input
                id="lensRecommendation"
                placeholder="e.g. 1.60 High-Index Anti-Glare Blue Cut"
                {...register('lensRecommendation')}
              />
            </div>

            {isEditMode && (
              <div className="space-y-1.5">
                <Label htmlFor="editReason">Audit Reason for Edit</Label>
                <Input
                  id="editReason"
                  placeholder="e.g. Corrected transcription typo on OS Axis"
                  {...register('editReason')}
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rxNotes">Clinical Notes</Label>
            <Textarea
              id="rxNotes"
              rows={2}
              placeholder="Patient comfort feedback, adaptation notes..."
              {...register('notes')}
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#E5E7EB] pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : isEditMode
                  ? 'Save Rx Changes'
                  : 'Create Prescription'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
