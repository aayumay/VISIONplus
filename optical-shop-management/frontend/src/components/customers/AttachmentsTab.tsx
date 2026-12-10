import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Plus,
  Trash2,
} from 'lucide-react';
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
import { useAuth } from '@/context/AuthContext';
import { api, getApiErrorMessage } from '@/services/api';
import type {
  AttachmentCategory,
  CustomerAttachment,
  Prescription,
} from '@/types/api';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf']);

interface AttachmentsTabProps {
  customerId: string;
  isArchived: boolean;
  attachments: CustomerAttachment[];
  prescriptions: Prescription[];
}

export function AttachmentsTab({
  customerId,
  isArchived,
  attachments,
  prescriptions,
}: AttachmentsTabProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] =
    useState<AttachmentCategory>('PRESCRIPTION_SCAN');
  const [prescriptionId, setPrescriptionId] = useState<string>('NONE');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Preview Dialog State
  const [previewAttachment, setPreviewAttachment] =
    useState<CustomerAttachment | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Delete Confirmation Dialog State
  const [deleteTarget, setDeleteTarget] = useState<CustomerAttachment | null>(
    null
  );

  const canDelete = user?.role === 'OWNER' || user?.role === 'OPTOMETRIST';

  useEffect(() => {
    if (!previewAttachment) {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setPreviewLoading(true);
    setPreviewError(null);

    api
      .get<Blob>(`/attachments/${previewAttachment.id}/file`, {
        responseType: 'blob',
      })
      .then((res) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(res.data);
        setPreviewUrl(createdUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(getApiErrorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [previewAttachment]);

  const handleFileChange = (selected: File | null) => {
    setErrorMsg(null);
    if (!selected) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.has(selected.type)) {
      setErrorMsg('Only JPG, PNG, and PDF files are allowed.');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (selected.size > MAX_BYTES) {
      setErrorMsg('File exceeds the 10 MB size limit.');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setFile(selected);
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) return;
      const formData = new FormData();
      formData.append('file', file);
      formData.append('customerId', customerId);
      formData.append('category', category);
      if (prescriptionId !== 'NONE') {
        formData.append('prescriptionId', prescriptionId);
      }
      if (notes.trim()) {
        formData.append('notes', notes.trim());
      }
      await api.post('/attachments', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: async () => {
      setFile(null);
      setNotes('');
      setPrescriptionId('NONE');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (attachmentId: string) => {
      await api.delete(`/attachments/${attachmentId}`);
    },
    onSuccess: async () => {
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
    },
    onError: (err) => {
      setDeleteTarget(null);
      setErrorMsg(getApiErrorMessage(err));
    },
  });

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Attachments List */}
        <div className="lg:col-span-7">
          <Card>
            <CardHeader className="border-b border-[#E5E7EB]">
              <CardTitle>Private Attachments</CardTitle>
              <CardDescription>
                Stored on local disk and streamed strictly through authenticated routes.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-[#E5E7EB] p-0">
              {attachments.length === 0 ? (
                <p className="p-6 text-sm text-[#6B7280]">
                  No attachments uploaded yet.
                </p>
              ) : (
                attachments.map((att) => {
                  const isImage = att.mimeType.startsWith('image/');
                  return (
                    <div
                      key={att.id}
                      className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {isImage ? (
                            <ImageIcon className="h-4 w-4 shrink-0 text-[#2A9D8F]" />
                          ) : (
                            <FileText className="h-4 w-4 shrink-0 text-[#2A9D8F]" />
                          )}
                          <span className="truncate text-sm font-medium text-[#111315]">
                            {att.fileName}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {att.category}
                          </Badge>
                          {att.prescription && (
                            <Badge variant="teal" className="font-mono text-[10px]">
                              {att.prescription.prescriptionCode}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-[#6B7280]">
                          {(att.sizeBytes / 1024).toFixed(1)} KB ·{' '}
                          {new Date(att.createdAt).toLocaleDateString()}
                          {att.uploadedBy ? ` · by ${att.uploadedBy.name}` : ''}
                          {att.notes ? ` · ${att.notes}` : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => setPreviewAttachment(att)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <a
                            href={`/api/attachments/${att.id}/file?download=true`}
                            download={att.fileName}
                            className="gap-1.5"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </a>
                        </Button>
                        {canDelete && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTarget(att)}
                            title="Delete attachment"
                          >
                            <Trash2 className="h-4 w-4 text-[#9F1239]" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        {/* Upload Form */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader className="border-b border-[#E5E7EB]">
              <CardTitle>Upload Attachment</CardTitle>
              <CardDescription>
                Accepts JPG, PNG, or PDF files up to 10 MB.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5 pt-4">
              {errorMsg && (
                <Alert variant="blush">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{errorMsg}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as AttachmentCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PRESCRIPTION_SCAN">
                      Prescription Scan
                    </SelectItem>
                    <SelectItem value="FRAME_PHOTO">Frame Photo</SelectItem>
                    <SelectItem value="REFERRAL">Doctor Referral</SelectItem>
                    <SelectItem value="ID_DOCUMENT">ID Document</SelectItem>
                    <SelectItem value="OTHER">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Link to Prescription (optional)</Label>
                <Select
                  value={prescriptionId}
                  onValueChange={setPrescriptionId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Customer-level attachment" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">
                      Customer-level (No specific Rx)
                    </SelectItem>
                    {prescriptions.map((rx) => (
                      <SelectItem key={rx.id} value={rx.id}>
                        {rx.prescriptionCode} — {rx.prescriptionDate} (
                        {rx.rxType})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="attachmentFileInput">File (JPG, PNG, PDF)</Label>
                <Input
                  ref={fileInputRef}
                  id="attachmentFileInput"
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf"
                  onChange={(e) =>
                    handleFileChange(e.target.files?.[0] ?? null)
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="attachmentNotesInput">Notes (optional)</Label>
                <Input
                  id="attachmentNotesInput"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Outside ophthalmologist slip"
                />
              </div>

              <Button
                type="button"
                disabled={!file || uploadMutation.isPending || isArchived}
                onClick={() => uploadMutation.mutate()}
                className="w-full gap-1.5"
              >
                <Plus className="h-4 w-4" />
                {uploadMutation.isPending ? 'Uploading...' : 'Upload File'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Authenticated Preview Modal */}
      <Dialog
        open={Boolean(previewAttachment)}
        onOpenChange={(open) => {
          if (!open) setPreviewAttachment(null);
        }}
      >
        <DialogContent className="top-[5%] max-h-[90vh] max-w-4xl overflow-hidden">
          <DialogHeader>
            <DialogTitle className="truncate pr-8">
              {previewAttachment?.fileName}
            </DialogTitle>
            <DialogDescription>
              {previewAttachment?.category} ·{' '}
              {previewAttachment
                ? `${(previewAttachment.sizeBytes / 1024).toFixed(1)} KB`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[72vh] overflow-auto bg-[#F6F8F9] p-4">
            {previewLoading ? (
              <Skeleton className="h-96 w-full rounded-lg" />
            ) : previewError ? (
              <Alert variant="blush">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{previewError}</AlertDescription>
              </Alert>
            ) : previewUrl && previewAttachment ? (
              previewAttachment.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewUrl}
                  title={previewAttachment.fileName}
                  className="h-[68vh] w-full rounded-lg border border-[#E5E7EB] bg-white"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt={previewAttachment.fileName}
                  className="mx-auto max-h-[68vh] rounded-lg border border-[#E5E7EB] bg-white object-contain"
                />
              )
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Attachment</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete{' '}
              <span className="font-medium text-[#111315]">
                {deleteTarget?.fileName}
              </span>
              ?
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-end gap-2 p-5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
              }}
            >
              {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
