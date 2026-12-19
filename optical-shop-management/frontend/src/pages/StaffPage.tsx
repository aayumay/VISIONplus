import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Edit3,
  Plus,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { api, getApiErrorMessage } from '@/services/api';
import type { StaffMember } from '@/types/api';

const addStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(150),
  username: z
    .string()
    .trim()
    .refine(
      (v) => !v || /^[a-z0-9._-]{3,40}$/i.test(v),
      'Username must be 3–40 letters, numbers, dots, hyphens, or underscores'
    ),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => !v || v.replace(/\D/g, '').length >= 7,
      'Enter at least 7 digits'
    ),
  role: z.enum(['OPTOMETRIST', 'STAFF']),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .refine(
      (v) => /[a-zA-Z]/.test(v) && /\d/.test(v),
      'Include at least 1 letter and 1 number'
    ),
});

const editStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(150),
  username: z
    .string()
    .trim()
    .refine(
      (v) => !v || /^[a-z0-9._-]{3,40}$/i.test(v),
      'Username must be 3–40 letters, numbers, dots, hyphens, or underscores'
    ),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => !v || v.replace(/\D/g, '').length >= 7,
      'Enter at least 7 digits'
    ),
  role: z.enum(['OPTOMETRIST', 'STAFF']),
});

type AddStaffFormValues = z.infer<typeof addStaffSchema>;
type EditStaffFormValues = z.infer<typeof editStaffSchema>;

export function StaffPage() {
  const queryClient = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StaffMember | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<StaffMember | null>(
    null
  );
  const [pageError, setPageError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const staffQuery = useQuery({
    queryKey: ['staff'],
    queryFn: async () => {
      const response = await api.get<{ staff: StaffMember[] }>('/staff');
      return response.data.staff;
    },
  });

  const addForm = useForm<AddStaffFormValues>({
    resolver: zodResolver(addStaffSchema),
    defaultValues: {
      name: '',
      username: '',
      email: '',
      phone: '',
      role: 'STAFF',
      password: '',
    },
  });

  const editForm = useForm<EditStaffFormValues>({
    resolver: zodResolver(editStaffSchema),
    defaultValues: {
      name: '',
      username: '',
      phone: '',
      role: 'STAFF',
    },
  });

  useEffect(() => {
    if (editTarget && editTarget.role !== 'OWNER') {
      setModalError(null);
      editForm.reset({
        name: editTarget.name,
        username: editTarget.username ?? '',
        phone: editTarget.phone ?? '',
        role: editTarget.role,
      });
    }
  }, [editTarget, editForm]);

  const refreshStaff = async () => {
    await queryClient.invalidateQueries({ queryKey: ['staff'] });
  };

  const createMutation = useMutation({
    mutationFn: async (values: AddStaffFormValues) => {
      await api.post('/staff', {
        name: values.name,
        username: values.username ? values.username.toLowerCase() : null,
        email: values.email,
        phone: values.phone || null,
        role: values.role,
        password: values.password,
      });
    },
    onSuccess: async () => {
      addForm.reset();
      setAddOpen(false);
      await refreshStaff();
    },
    onError: (err) => setModalError(getApiErrorMessage(err)),
  });

  const editMutation = useMutation({
    mutationFn: async (values: EditStaffFormValues) => {
      if (!editTarget) return;
      await api.patch(`/staff/${editTarget.id}`, {
        name: values.name,
        username: values.username ? values.username.toLowerCase() : null,
        phone: values.phone || null,
        role: values.role,
      });
    },
    onSuccess: async () => {
      setEditTarget(null);
      await refreshStaff();
    },
    onError: (err) => setModalError(getApiErrorMessage(err)),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (params: { id: string; isActive: boolean }) => {
      await api.patch(`/staff/${params.id}`, { isActive: params.isActive });
    },
    onSuccess: async () => {
      setDeactivateTarget(null);
      await refreshStaff();
    },
    onError: (err) => {
      setDeactivateTarget(null);
      setPageError(getApiErrorMessage(err));
    },
  });

  const staffList = staffQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Administration
          </p>
          <div className="mt-0.5 flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111315]">
              Staff Management
            </h1>
            <Badge variant="teal">OWNER ONLY</Badge>
          </div>
        </div>

        <Button
          type="button"
          onClick={() => {
            setModalError(null);
            addForm.reset();
            setAddOpen(true);
          }}
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          Add Staff
        </Button>
      </div>

      {pageError && (
        <Alert variant="blush">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{pageError}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPageError(null)}
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="border-b border-[#E5E7EB]">
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#2A9D8F]" />
            Shop Team Accounts
          </CardTitle>
          <CardDescription>
            Manage optometrist and counter staff access. Deactivating a staff account immediately revokes all active sessions.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {staffQuery.isLoading ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : staffList.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#6B7280]">
              No staff accounts found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Username</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {staffList.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell className="font-medium whitespace-nowrap">
                        {member.name}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-[#6B7280] whitespace-nowrap">
                        {member.username || '—'}
                      </TableCell>
                      <TableCell className="text-[#6B7280] whitespace-nowrap">
                        {member.email}
                      </TableCell>
                      <TableCell className="text-[#6B7280] whitespace-nowrap">
                        {member.phone || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            member.role === 'OWNER'
                              ? 'default'
                              : member.role === 'OPTOMETRIST'
                                ? 'teal'
                                : 'secondary'
                          }
                        >
                          {member.role}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={member.isActive ? 'teal' : 'blush'}
                        >
                          {member.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {member.role === 'OWNER' ? (
                          <span className="text-xs text-[#9CA3AF]">
                            Primary Owner
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1"
                              onClick={() => setEditTarget(member)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            {member.isActive ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1 text-[#9F1239] hover:bg-[#FCE7EA]"
                                onClick={() => setDeactivateTarget(member)}
                              >
                                <UserX className="h-3.5 w-3.5" />
                                Deactivate
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1 text-[#2A9D8F] hover:bg-[#E6F6F4]"
                                disabled={toggleStatusMutation.isPending}
                                onClick={() =>
                                  toggleStatusMutation.mutate({
                                    id: member.id,
                                    isActive: true,
                                  })
                                }
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Activate
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Staff Modal */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Staff Account</DialogTitle>
            <DialogDescription>
              Create a new Optometrist or Counter Staff login.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={addForm.handleSubmit((v) => createMutation.mutate(v))}
            className="space-y-4 p-5"
          >
            {modalError && (
              <Alert variant="blush">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{modalError}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="staffName">Full Name *</Label>
                <Input
                  id="staffName"
                  placeholder="Dr. Ananya Rao"
                  {...addForm.register('name')}
                />
                {addForm.formState.errors.name && (
                  <p className="text-xs text-[#9F1239]">
                    {addForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staffUsername">Username (optional)</Label>
                <Input
                  id="staffUsername"
                  placeholder="ananya.optom"
                  className="font-mono"
                  {...addForm.register('username')}
                />
                {addForm.formState.errors.username && (
                  <p className="text-xs text-[#9F1239]">
                    {addForm.formState.errors.username.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staffEmail">Email *</Label>
                <Input
                  id="staffEmail"
                  type="email"
                  placeholder="ananya@visionoptical.in"
                  {...addForm.register('email')}
                />
                {addForm.formState.errors.email && (
                  <p className="text-xs text-[#9F1239]">
                    {addForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staffPhone">Phone</Label>
                <Input
                  id="staffPhone"
                  placeholder="+91 98765 43210"
                  {...addForm.register('phone')}
                />
                {addForm.formState.errors.phone && (
                  <p className="text-xs text-[#9F1239]">
                    {addForm.formState.errors.phone.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Role *</Label>
                <Controller
                  name="role"
                  control={addForm.control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="OPTOMETRIST">OPTOMETRIST</SelectItem>
                        <SelectItem value="STAFF">STAFF</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staffPassword">Initial Password *</Label>
                <Input
                  id="staffPassword"
                  type="password"
                  placeholder="Min 8 characters"
                  {...addForm.register('password')}
                />
                {addForm.formState.errors.password && (
                  <p className="text-xs text-[#9F1239]">
                    {addForm.formState.errors.password.message}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating...' : 'Create Staff'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Staff Modal */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Staff Member</DialogTitle>
            <DialogDescription>{editTarget?.email}</DialogDescription>
          </DialogHeader>

          <form
            onSubmit={editForm.handleSubmit((v) => editMutation.mutate(v))}
            className="space-y-4 p-5"
          >
            {modalError && (
              <Alert variant="blush">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{modalError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="editStaffName">Full Name *</Label>
              <Input id="editStaffName" {...editForm.register('name')} />
              {editForm.formState.errors.name && (
                <p className="text-xs text-[#9F1239]">
                  {editForm.formState.errors.name.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editStaffUsername">Username</Label>
              <Input
                id="editStaffUsername"
                className="font-mono"
                {...editForm.register('username')}
              />
              {editForm.formState.errors.username && (
                <p className="text-xs text-[#9F1239]">
                  {editForm.formState.errors.username.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editStaffPhone">Phone</Label>
              <Input id="editStaffPhone" {...editForm.register('phone')} />
              {editForm.formState.errors.phone && (
                <p className="text-xs text-[#9F1239]">
                  {editForm.formState.errors.phone.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Role *</Label>
              <Controller
                name="role"
                control={editForm.control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="OPTOMETRIST">OPTOMETRIST</SelectItem>
                      <SelectItem value="STAFF">STAFF</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={editMutation.isPending}>
                {editMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate Confirmation Dialog */}
      <Dialog
        open={Boolean(deactivateTarget)}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Deactivate Staff Account</DialogTitle>
            <DialogDescription>
              Are you sure you want to deactivate{' '}
              <span className="font-medium text-[#111315]">
                {deactivateTarget?.name}
              </span>
              ? All active sessions for this user will be immediately revoked.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 p-5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeactivateTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={toggleStatusMutation.isPending}
              onClick={() => {
                if (deactivateTarget) {
                  toggleStatusMutation.mutate({
                    id: deactivateTarget.id,
                    isActive: false,
                  });
                }
              }}
            >
              {toggleStatusMutation.isPending
                ? 'Deactivating...'
                : 'Deactivate & Revoke Sessions'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
