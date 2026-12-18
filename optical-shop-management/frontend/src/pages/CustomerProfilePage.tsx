import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  CreditCard,
  Edit3,
  Eye,
  GitCompare,
  History,
  MapPin,
  Paperclip,
  Phone,
  Pin,
  Plus,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { AttachmentsTab } from '@/components/customers/AttachmentsTab';
import { CustomerBillingTab } from '@/components/customers/CustomerBillingTab';
import { PrescriptionCompareModal } from '@/components/prescriptions/PrescriptionCompareModal';
import { PrescriptionFormModal } from '@/components/prescriptions/PrescriptionFormModal';
import { PrescriptionShareCard } from '@/components/whatsapp/PrescriptionShareCard';
import { WhatsAppSendButton } from '@/components/whatsapp/WhatsAppSendButton';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useShopInfo } from '@/hooks/useShopInfo';
import {
  buildPrescriptionWhatsAppMessage,
  waitForNextFrame,
} from '@/lib/whatsapp';
import { api, getApiErrorMessage } from '@/services/api';
import type {
  CustomerProfileResponse,
  Prescription,
  PrescriptionAuditLogEntry,
  VisitType,
} from '@/types/api';

function formatDiopter(val: string | null): string {
  if (val === null) return '—';
  const num = Number(val);
  if (num > 0) return `+${val}`;
  return val;
}

function RxPowerTable({ rx }: { rx: Prescription }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Eye</TableHead>
          <TableHead>SPH</TableHead>
          <TableHead>CYL</TableHead>
          <TableHead>AXIS</TableHead>
          <TableHead>ADD</TableHead>
          <TableHead>PRISM</TableHead>
          <TableHead>VA</TableHead>
          <TableHead>Mono PD</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell className="font-semibold">OD (Right)</TableCell>
          <TableCell className="font-mono">{formatDiopter(rx.odSph)}</TableCell>
          <TableCell className="font-mono">{formatDiopter(rx.odCyl)}</TableCell>
          <TableCell className="font-mono">
            {rx.odAxis !== null ? `${rx.odAxis}°` : '—'}
          </TableCell>
          <TableCell className="font-mono">{formatDiopter(rx.odAdd)}</TableCell>
          <TableCell className="font-mono">
            {rx.odPrism
              ? `${rx.odPrism}${rx.odPrismBase ? ` ${rx.odPrismBase}` : ''}`
              : '—'}
          </TableCell>
          <TableCell>{rx.odVa ?? '—'}</TableCell>
          <TableCell className="font-mono">{rx.odPd ?? '—'}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell className="font-semibold">OS (Left)</TableCell>
          <TableCell className="font-mono">{formatDiopter(rx.osSph)}</TableCell>
          <TableCell className="font-mono">{formatDiopter(rx.osCyl)}</TableCell>
          <TableCell className="font-mono">
            {rx.osAxis !== null ? `${rx.osAxis}°` : '—'}
          </TableCell>
          <TableCell className="font-mono">{formatDiopter(rx.osAdd)}</TableCell>
          <TableCell className="font-mono">
            {rx.osPrism
              ? `${rx.osPrism}${rx.osPrismBase ? ` ${rx.osPrismBase}` : ''}`
              : '—'}
          </TableCell>
          <TableCell>{rx.osVa ?? '—'}</TableCell>
          <TableCell className="font-mono">{rx.osPd ?? '—'}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

export function CustomerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const shopInfoQuery = useShopInfo();
  const rxCardRef = useRef<HTMLDivElement>(null);
  const [shareRxTarget, setShareRxTarget] = useState<Prescription | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);

  // Modals
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [editingRx, setEditingRx] = useState<Prescription | null>(null);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [auditRxTarget, setAuditRxTarget] = useState<Prescription | null>(null);

  // Quick Note Form state
  const [noteContent, setNoteContent] = useState('');

  // Quick Visit Form state
  const [visitType, setVisitType] = useState<VisitType>('CONSULTATION');
  const [visitSummary, setVisitSummary] = useState('');
  const [visitRxId, setVisitRxId] = useState<string>('NONE');

  const profileQuery = useQuery({
    queryKey: ['customer', id],
    queryFn: async () => {
      const response = await api.get<CustomerProfileResponse>(
        `/customers/${id}`
      );
      return response.data;
    },
    enabled: Boolean(id),
  });

  const auditQuery = useQuery({
    queryKey: ['prescription', 'audit', auditRxTarget?.id],
    queryFn: async () => {
      const response = await api.get<{
        auditLogs: PrescriptionAuditLogEntry[];
      }>(`/prescriptions/${auditRxTarget!.id}`);
      return response.data.auditLogs;
    },
    enabled: Boolean(auditRxTarget),
  });

  const refreshProfile = async () => {
    await queryClient.invalidateQueries({ queryKey: ['customer', id] });
    await queryClient.invalidateQueries({ queryKey: ['customers'] });
  };

  const archiveMutation = useMutation({
    mutationFn: async (archive: boolean) => {
      await api.post(`/customers/${id}/${archive ? 'archive' : 'restore'}`);
    },
    onSuccess: refreshProfile,
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const addNoteMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/customers/${id}/notes`, {
        content: noteContent.trim(),
        isPinned: false,
      });
    },
    onSuccess: async () => {
      setNoteContent('');
      await refreshProfile();
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const togglePinNoteMutation = useMutation({
    mutationFn: async (note: { id: string; isPinned: boolean }) => {
      await api.patch(`/customers/${id}/notes/${note.id}`, {
        isPinned: !note.isPinned,
      });
    },
    onSuccess: refreshProfile,
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: string) => {
      await api.delete(`/customers/${id}/notes/${noteId}`);
    },
    onSuccess: refreshProfile,
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const addVisitMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/customers/${id}/visits`, {
        visitType,
        summary: visitSummary.trim(),
        prescriptionId: visitRxId !== 'NONE' ? visitRxId : null,
      });
    },
    onSuccess: async () => {
      setVisitSummary('');
      setVisitRxId('NONE');
      await refreshProfile();
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <p className="text-sm font-medium text-[#9F1239]">
            Unable to load customer profile.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/customers">Back to Customers</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const {
    customer,
    latestPrescription,
    prescriptions,
    visits,
    notes,
    attachments,
  } = profileQuery.data;

  const canArchiveOrEditRx =
    user?.role === 'OWNER' || user?.role === 'OPTOMETRIST';

  const openAddPrescription = () => {
    setEditingRx(null);
    setRxModalOpen(true);
  };

  const openEditPrescription = (rx: Prescription) => {
    setEditingRx(rx);
    setRxModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {actionError && (
        <Alert variant="blush">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{actionError}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setActionError(null)}
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Personal Info Header */}
      <Card>
        <CardContent className="p-5">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <Button asChild variant="outline" size="icon" className="h-8 w-8">
                  <Link to="/customers">
                    <ArrowLeft className="h-4 w-4" />
                  </Link>
                </Button>
                <h1 className="text-2xl font-semibold tracking-tight text-[#111315]">
                  {customer.name}
                </h1>
                <Badge variant="teal" className="font-mono text-xs">
                  {customer.customerCode}
                </Badge>
                {customer.archivedAt && (
                  <Badge variant="blush">Archived</Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pl-10 text-sm text-[#6B7280]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#111315]">
                  <Phone className="h-3.5 w-3.5 text-[#2A9D8F]" />
                  {customer.phone}
                </span>
                {customer.alternatePhone && (
                  <span>Alt: {customer.alternatePhone}</span>
                )}
                {customer.age !== null && <span>{customer.age} yrs</span>}
                {customer.gender && <span>{customer.gender}</span>}
                {(customer.city || customer.address) && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {[customer.address, customer.city, customer.pincode]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                )}
              </div>

              {(customer.preferredFrame ||
                customer.preferredLens ||
                customer.preferredColor) && (
                <div className="flex flex-wrap items-center gap-1.5 pl-10 pt-0.5">
                  {customer.preferredFrame && (
                    <Badge variant="secondary" className="text-[11px] font-normal">
                      Frame: {customer.preferredFrame}
                    </Badge>
                  )}
                  {customer.preferredLens && (
                    <Badge variant="secondary" className="text-[11px] font-normal">
                      Lens: {customer.preferredLens}
                    </Badge>
                  )}
                  {customer.preferredColor && (
                    <Badge variant="secondary" className="text-[11px] font-normal">
                      Color: {customer.preferredColor}
                    </Badge>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to={`/counter?customerId=${customer.id}`}>
                  Open in Counter
                </Link>
              </Button>

              <Button
                type="button"
                variant="teal"
                size="sm"
                disabled={Boolean(customer.archivedAt)}
                onClick={openAddPrescription}
                className="gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Prescription
              </Button>

              <Button asChild variant="outline" size="sm">
                <Link to={`/customers/${customer.id}/edit`} className="gap-1.5">
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit Profile
                </Link>
              </Button>

              {canArchiveOrEditRx && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={archiveMutation.isPending}
                  onClick={() =>
                    archiveMutation.mutate(!Boolean(customer.archivedAt))
                  }
                  className="gap-1.5"
                >
                  {customer.archivedAt ? (
                    <>
                      <ArchiveRestore className="h-3.5 w-3.5 text-[#2A9D8F]" />
                      Restore
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5 text-[#9F1239]" />
                      Archive
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>

          {/* Highlighted Latest Rx Summary */}
          {latestPrescription && (
            <div className="mt-5 rounded-xl border border-[#2A9D8F]/20 bg-[#F6F8F9] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="teal">Latest Rx</Badge>
                  <span className="font-mono text-xs font-semibold text-[#111315]">
                    {latestPrescription.prescriptionCode}
                  </span>
                  <Badge variant="outline">{latestPrescription.rxType}</Badge>
                  {(latestPrescription.pd || latestPrescription.nearPd) && (
                    <span className="text-xs text-[#6B7280]">
                      {latestPrescription.pd
                        ? `Dist PD: ${latestPrescription.pd}mm`
                        : ''}
                      {latestPrescription.pd && latestPrescription.nearPd
                        ? ' · '
                        : ''}
                      {latestPrescription.nearPd
                        ? `Near PD: ${latestPrescription.nearPd}mm`
                        : ''}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B7280]">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Date: {latestPrescription.prescriptionDate}
                  </span>
                  {latestPrescription.nextReviewDate && (
                    <span className="font-medium text-[#9F1239]">
                      Next Review: {latestPrescription.nextReviewDate}
                    </span>
                  )}
                  <WhatsAppSendButton
                    mode="prescription"
                    compact
                    align="right"
                    label="Send Rx"
                    defaultPhone={customer.phone}
                    recipientLabel={customer.name}
                    buildText={() =>
                      buildPrescriptionWhatsAppMessage(
                        latestPrescription,
                        customer,
                        shopInfoQuery.data
                      )
                    }
                    getImageElement={async () => {
                      flushSync(() => setShareRxTarget(latestPrescription));
                      await waitForNextFrame();
                      return rxCardRef.current;
                    }}
                    fileBaseName={`${customer.customerCode}-${latestPrescription.prescriptionCode}`}
                  />
                </div>
              </div>
              <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
                <RxPowerTable rx={latestPrescription} />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Profile Tabs */}
      <Tabs defaultValue="prescriptions">
        <TabsList className="flex-wrap">
          <TabsTrigger value="prescriptions" className="gap-1.5">
            <Eye className="h-3.5 w-3.5" />
            Prescriptions ({prescriptions.length})
          </TabsTrigger>
          <TabsTrigger value="visits" className="gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            Visits ({visits.length})
          </TabsTrigger>
          <TabsTrigger value="notes" className="gap-1.5">
            <StickyNote className="h-3.5 w-3.5" />
            Notes ({notes.length})
          </TabsTrigger>
          <TabsTrigger value="attachments" className="gap-1.5">
            <Paperclip className="h-3.5 w-3.5" />
            Attachments ({attachments.length})
          </TabsTrigger>
          <TabsTrigger value="billing" className="gap-1.5">
            <CreditCard className="h-3.5 w-3.5" />
            Billing
          </TabsTrigger>
        </TabsList>

        {/* Prescriptions Tab */}
        <TabsContent value="prescriptions" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#6B7280]">
              Immutable prescription history. Adding a new Rx never overwrites previous records.
            </p>
            <div className="flex items-center gap-2">
              {prescriptions.length >= 2 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setCompareModalOpen(true)}
                >
                  <GitCompare className="h-3.5 w-3.5 text-[#2A9D8F]" />
                  Compare Prescriptions
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={Boolean(customer.archivedAt)}
                onClick={openAddPrescription}
                className="gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Prescription
              </Button>
            </div>
          </div>

          {prescriptions.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <p className="text-sm text-[#6B7280]">
                  No eye prescriptions recorded yet for {customer.name}.
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={Boolean(customer.archivedAt)}
                  onClick={openAddPrescription}
                  className="mt-4 gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add First Prescription
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="border-b border-[#E5E7EB]">
                <CardTitle>Prescription History</CardTitle>
                <CardDescription>
                  All recorded eye examinations ordered newest first.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-[#E5E7EB] p-0">
                {prescriptions.map((rx, index) => (
                  <div key={rx.id} className="space-y-3 p-5">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-[#111315]">
                          {rx.prescriptionCode}
                        </span>
                        {index === 0 && <Badge variant="teal">Latest</Badge>}
                        <Badge variant="outline">{rx.rxType}</Badge>
                        {(rx.pd || rx.nearPd) && (
                          <span className="text-xs text-[#6B7280]">
                            {rx.pd ? `Dist PD ${rx.pd}mm` : ''}
                            {rx.pd && rx.nearPd ? ' · ' : ''}
                            {rx.nearPd ? `Near PD ${rx.nearPd}mm` : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-[#6B7280]">
                          Examined: {rx.prescriptionDate}
                        </span>
                        {rx.doctorName && (
                          <span className="text-xs text-[#6B7280]">
                            · {rx.doctorName}
                          </span>
                        )}
                        {rx.nextReviewDate && (
                          <Badge variant="blush" className="text-[10px]">
                            Review: {rx.nextReviewDate}
                          </Badge>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 px-2 text-xs"
                          onClick={() => setAuditRxTarget(rx)}
                        >
                          <History className="h-3 w-3" />
                          Audit
                        </Button>
                        <WhatsAppSendButton
                          mode="prescription"
                          compact
                          align="right"
                          label="Send Rx"
                          defaultPhone={customer.phone}
                          recipientLabel={customer.name}
                          buildText={() =>
                            buildPrescriptionWhatsAppMessage(
                              rx,
                              customer,
                              shopInfoQuery.data
                            )
                          }
                          getImageElement={async () => {
                            flushSync(() => setShareRxTarget(rx));
                            await waitForNextFrame();
                            return rxCardRef.current;
                          }}
                          fileBaseName={`${customer.customerCode}-${rx.prescriptionCode}`}
                        />
                        {canArchiveOrEditRx && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => openEditPrescription(rx)}
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit Prescription
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-lg border border-[#E5E7EB]">
                      <RxPowerTable rx={rx} />
                    </div>

                    {(rx.lensRecommendation || rx.notes) && (
                      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#6B7280]">
                        {rx.lensRecommendation && (
                          <span>
                            <strong className="text-[#111315]">Lens:</strong>{' '}
                            {rx.lensRecommendation}
                          </span>
                        )}
                        {rx.notes && (
                          <span>
                            <strong className="text-[#111315]">Notes:</strong>{' '}
                            {rx.notes}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Visits Tab */}
        <TabsContent
          value="visits"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <div className="lg:col-span-7">
            <Card>
              <CardHeader className="border-b border-[#E5E7EB]">
                <CardTitle>Visit Log</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-[#E5E7EB] p-0">
                {visits.length === 0 ? (
                  <p className="p-6 text-sm text-[#6B7280]">
                    No visits logged yet.
                  </p>
                ) : (
                  visits.map((visit) => (
                    <div key={visit.id} className="space-y-1 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="teal">{visit.visitType}</Badge>
                          {visit.prescription && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {visit.prescription.prescriptionCode}
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs text-[#6B7280]">
                          {new Date(visit.visitDate).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm text-[#111315]">{visit.summary}</p>
                      {visit.handledBy && (
                        <p className="text-xs text-[#9CA3AF]">
                          Handled by {visit.handledBy.name}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-5">
            <Card>
              <CardHeader className="border-b border-[#E5E7EB]">
                <CardTitle>Log New Visit</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-4">
                <div className="space-y-1.5">
                  <Label>Visit Type</Label>
                  <Select
                    value={visitType}
                    onValueChange={(v) => setVisitType(v as VisitType)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CONSULTATION">Consultation</SelectItem>
                      <SelectItem value="EYE_EXAM">Eye Exam</SelectItem>
                      <SelectItem value="FRAME_SELECTION">
                        Frame Selection
                      </SelectItem>
                      <SelectItem value="FITTING">Fitting</SelectItem>
                      <SelectItem value="PICKUP">Pickup</SelectItem>
                      <SelectItem value="REPAIR">Repair</SelectItem>
                      <SelectItem value="FOLLOW_UP">Follow Up</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Related Prescription (optional)</Label>
                  <Select value={visitRxId} onValueChange={setVisitRxId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">None</SelectItem>
                      {prescriptions.map((rx) => (
                        <SelectItem key={rx.id} value={rx.id}>
                          {rx.prescriptionCode} — {rx.prescriptionDate}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="visitSummary">Summary</Label>
                  <Textarea
                    id="visitSummary"
                    rows={3}
                    value={visitSummary}
                    onChange={(e) => setVisitSummary(e.target.value)}
                    placeholder="Frame trial, nose-pad adjustment, pickup..."
                  />
                </div>
                <Button
                  type="button"
                  disabled={
                    !visitSummary.trim() ||
                    addVisitMutation.isPending ||
                    Boolean(customer.archivedAt)
                  }
                  onClick={() => addVisitMutation.mutate()}
                  className="w-full gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  {addVisitMutation.isPending ? 'Saving...' : 'Log Visit'}
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Notes Tab */}
        <TabsContent
          value="notes"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <div className="lg:col-span-7">
            <Card>
              <CardHeader className="border-b border-[#E5E7EB]">
                <CardTitle>Customer Notes</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-[#E5E7EB] p-0">
                {notes.length === 0 ? (
                  <p className="p-6 text-sm text-[#6B7280]">
                    No notes added yet.
                  </p>
                ) : (
                  notes.map((note) => (
                    <div
                      key={note.id}
                      className="flex items-start justify-between gap-3 p-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          {note.isPinned && <Badge variant="teal">Pinned</Badge>}
                          <span className="text-xs text-[#9CA3AF]">
                            {note.createdBy?.name ?? 'Staff'} ·{' '}
                            {new Date(note.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm text-[#111315]">
                          {note.content}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            togglePinNoteMutation.mutate({
                              id: note.id,
                              isPinned: note.isPinned,
                            })
                          }
                          title={note.isPinned ? 'Unpin' : 'Pin'}
                        >
                          <Pin className="h-3.5 w-3.5 text-[#6B7280]" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteNoteMutation.mutate(note.id)}
                          title="Delete note"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[#9F1239]" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-5">
            <Card>
              <CardHeader className="border-b border-[#E5E7EB]">
                <CardTitle>Add Note</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-4">
                <Textarea
                  rows={3}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Preferences, frame fit notes, allergies..."
                />
                <Button
                  type="button"
                  disabled={!noteContent.trim() || addNoteMutation.isPending}
                  onClick={() => addNoteMutation.mutate()}
                  className="w-full gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  {addNoteMutation.isPending ? 'Saving...' : 'Save Note'}
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Attachments Tab */}
        <TabsContent value="attachments">
          <AttachmentsTab
            customerId={customer.id}
            isArchived={Boolean(customer.archivedAt)}
            attachments={attachments}
            prescriptions={prescriptions}
          />
        </TabsContent>

        {/* Billing Tab */}
        <TabsContent value="billing">
          <CustomerBillingTab
            customerId={customer.id}
            isArchived={Boolean(customer.archivedAt)}
          />
        </TabsContent>
      </Tabs>

      {/* Modals */}
      <PrescriptionFormModal
        open={rxModalOpen}
        onOpenChange={setRxModalOpen}
        customerId={customer.id}
        customerName={customer.name}
        prescription={editingRx}
      />

      <PrescriptionCompareModal
        open={compareModalOpen}
        onOpenChange={setCompareModalOpen}
        prescriptions={prescriptions}
      />

      {/* Prescription Audit Log Modal */}
      <Dialog
        open={Boolean(auditRxTarget)}
        onOpenChange={(open) => {
          if (!open) setAuditRxTarget(null);
        }}
      >
        <DialogContent className="top-[8%] max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#2A9D8F]" />
              Audit Trail — {auditRxTarget?.prescriptionCode}
            </DialogTitle>
            <DialogDescription>
              Complete snapshot log of creation and edits for this prescription.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 p-5">
            {auditQuery.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : auditQuery.data && auditQuery.data.length > 0 ? (
              auditQuery.data.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-[#E5E7EB] bg-[#F6F8F9] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={entry.action === 'UPDATE' ? 'blush' : 'teal'}
                      >
                        {entry.action}
                      </Badge>
                      <span className="font-medium text-[#111315]">
                        {entry.actor?.name ?? 'System'}
                      </span>
                    </div>
                    <span className="text-[#6B7280]">
                      {new Date(entry.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {entry.reason && (
                    <p className="mt-1.5 text-[#111315]">
                      Reason: {entry.reason}
                    </p>
                  )}
                  {entry.beforeData && entry.afterData && (
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded border border-[#E5E7EB] bg-white p-2">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                          Before
                        </p>
                        <pre className="max-h-40 overflow-auto text-[11px] text-[#6B7280]">
                          {JSON.stringify(entry.beforeData, null, 2)}
                        </pre>
                      </div>
                      <div className="rounded border border-[#E5E7EB] bg-white p-2">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                          After
                        </p>
                        <pre className="max-h-40 overflow-auto text-[11px] text-[#111315]">
                          {JSON.stringify(entry.afterData, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="text-sm text-[#6B7280]">
                No audit entries recorded for this prescription.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <PrescriptionShareCard
        rx={shareRxTarget ?? latestPrescription}
        customer={customer}
        shopInfo={shopInfoQuery.data}
        cardRef={rxCardRef}
      />
    </div>
  );
}
