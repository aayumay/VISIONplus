import { useEffect, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { Prescription } from '@/types/api';

interface PrescriptionCompareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prescriptions: Prescription[];
}

function formatDiopter(val: string | null): string {
  if (val === null) return '—';
  const n = Number(val);
  return n > 0 ? `+${val}` : val;
}

function renderDelta(
  aRaw: string | number | null,
  bRaw: string | number | null,
  digits = 2,
  unit = ''
) {
  if (aRaw === null || bRaw === null) {
    return <span className="text-xs text-[#9CA3AF]">—</span>;
  }

  const a = Number(aRaw);
  const b = Number(bRaw);
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return <span className="text-xs text-[#9CA3AF]">—</span>;
  }

  const diff = Number((b - a).toFixed(digits));
  if (diff === 0) {
    return <span className="font-mono text-xs text-[#9CA3AF]">0</span>;
  }

  const formatted =
    diff > 0 ? `+${diff.toFixed(digits)}${unit}` : `${diff.toFixed(digits)}${unit}`;

  return (
    <Badge
      variant={diff > 0 ? 'blush' : 'teal'}
      className="font-mono text-[11px]"
    >
      {formatted}
    </Badge>
  );
}

export function PrescriptionCompareModal({
  open,
  onOpenChange,
  prescriptions,
}: PrescriptionCompareModalProps) {
  const [leftId, setLeftId] = useState<string>('');
  const [rightId, setRightId] = useState<string>('');

  useEffect(() => {
    if (open && prescriptions.length >= 2) {
      setLeftId(prescriptions[1]?.id ?? prescriptions[0]?.id ?? '');
      setRightId(prescriptions[0]?.id ?? '');
    }
  }, [open, prescriptions]);

  const rxA = prescriptions.find((p) => p.id === leftId) ?? prescriptions[1];
  const rxB = prescriptions.find((p) => p.id === rightId) ?? prescriptions[0];

  if (!rxA || !rxB) {
    return null;
  }

  const rows = [
    {
      label: 'OD SPH',
      a: formatDiopter(rxA.odSph),
      b: formatDiopter(rxB.odSph),
      delta: renderDelta(rxA.odSph, rxB.odSph, 2),
    },
    {
      label: 'OD CYL',
      a: formatDiopter(rxA.odCyl),
      b: formatDiopter(rxB.odCyl),
      delta: renderDelta(rxA.odCyl, rxB.odCyl, 2),
    },
    {
      label: 'OD AXIS',
      a: rxA.odAxis !== null ? `${rxA.odAxis}°` : '—',
      b: rxB.odAxis !== null ? `${rxB.odAxis}°` : '—',
      delta: renderDelta(rxA.odAxis, rxB.odAxis, 0, '°'),
    },
    {
      label: 'OD ADD',
      a: formatDiopter(rxA.odAdd),
      b: formatDiopter(rxB.odAdd),
      delta: renderDelta(rxA.odAdd, rxB.odAdd, 2),
    },
    {
      label: 'OD VA',
      a: rxA.odVa ?? '—',
      b: rxB.odVa ?? '—',
      delta: <span className="text-xs text-[#9CA3AF]">—</span>,
    },
    {
      label: 'OS SPH',
      a: formatDiopter(rxA.osSph),
      b: formatDiopter(rxB.osSph),
      delta: renderDelta(rxA.osSph, rxB.osSph, 2),
    },
    {
      label: 'OS CYL',
      a: formatDiopter(rxA.osCyl),
      b: formatDiopter(rxB.osCyl),
      delta: renderDelta(rxA.osCyl, rxB.osCyl, 2),
    },
    {
      label: 'OS AXIS',
      a: rxA.osAxis !== null ? `${rxA.osAxis}°` : '—',
      b: rxB.osAxis !== null ? `${rxB.osAxis}°` : '—',
      delta: renderDelta(rxA.osAxis, rxB.osAxis, 0, '°'),
    },
    {
      label: 'OS ADD',
      a: formatDiopter(rxA.osAdd),
      b: formatDiopter(rxB.osAdd),
      delta: renderDelta(rxA.osAdd, rxB.osAdd, 2),
    },
    {
      label: 'OS VA',
      a: rxA.osVa ?? '—',
      b: rxB.osVa ?? '—',
      delta: <span className="text-xs text-[#9CA3AF]">—</span>,
    },
    {
      label: 'Distance PD',
      a: rxA.pd ? `${rxA.pd} mm` : '—',
      b: rxB.pd ? `${rxB.pd} mm` : '—',
      delta: renderDelta(rxA.pd, rxB.pd, 1, ' mm'),
    },
    {
      label: 'Near PD',
      a: rxA.nearPd ? `${rxA.nearPd} mm` : '—',
      b: rxB.nearPd ? `${rxB.nearPd} mm` : '—',
      delta: renderDelta(rxA.nearPd, rxB.nearPd, 1, ' mm'),
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[6%] max-h-[88vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-[#2A9D8F]" />
            Side-by-Side Prescription Comparison
          </DialogTitle>
          <DialogDescription>
            Compare any two prescriptions and inspect numeric power deltas (B − A).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Prescription A (Baseline)</Label>
              <Select value={rxA.id} onValueChange={setLeftId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {prescriptions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.prescriptionCode} · {p.prescriptionDate} ({p.rxType})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Prescription B (Target)</Label>
              <Select value={rxB.id} onValueChange={setRightId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {prescriptions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.prescriptionCode} · {p.prescriptionDate} ({p.rxType})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E5E7EB]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Parameter</TableHead>
                  <TableHead>
                    {rxA.prescriptionCode} ({rxA.prescriptionDate})
                  </TableHead>
                  <TableHead>
                    {rxB.prescriptionCode} ({rxB.prescriptionDate})
                  </TableHead>
                  <TableHead>Change (Δ)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="font-medium text-[#6B7280]">
                      {row.label}
                    </TableCell>
                    <TableCell className="font-mono">{row.a}</TableCell>
                    <TableCell className="font-mono">{row.b}</TableCell>
                    <TableCell>{row.delta}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
