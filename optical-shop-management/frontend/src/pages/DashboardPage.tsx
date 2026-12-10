import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarClock,
  Eye,
  Phone,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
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
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { useDebounce } from '@/hooks/useDebounce';
import { api } from '@/services/api';
import type {
  Customer,
  CustomerSearchResult,
  UpcomingReviewItem,
} from '@/types/api';

interface DashboardStatsResponse {
  totalCustomers: number;
  totalPrescriptions: number;
  recentCustomers: Customer[];
  upcomingReviews: UpcomingReviewItem[];
}

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const debouncedQuery = useDebounce(searchInput.trim(), 250);

  const statsQuery = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: async () => {
      const response = await api.get<DashboardStatsResponse>('/dashboard/stats');
      return response.data;
    },
  });

  const searchQuery = useQuery({
    queryKey: ['customers', 'dashboard-search', debouncedQuery],
    queryFn: async () => {
      const response = await api.get<{
        query: string;
        customers: CustomerSearchResult[];
      }>('/customers/search', { params: { q: debouncedQuery, limit: 10 } });
      return response.data.customers;
    },
    enabled: debouncedQuery.length > 0,
  });

  const totalCustomers = statsQuery.data?.totalCustomers ?? 0;
  const totalPrescriptions = statsQuery.data?.totalPrescriptions ?? 0;
  const recentCustomers = statsQuery.data?.recentCustomers ?? [];
  const upcomingReviews = statsQuery.data?.upcomingReviews ?? [];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Counter Overview
          </p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#111315]">
            Welcome back{user ? `, ${user.name}` : ''}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link to="/customers">Browse Directory</Link>
          </Button>
          <Button asChild>
            <Link to="/customers/new" className="gap-1.5">
              <Plus className="h-4 w-4" />
              New Customer
            </Link>
          </Button>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Active Customers
              </p>
              <div className="mt-1.5 text-2xl font-semibold text-[#111315]">
                {statsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  totalCustomers
                )}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E6F6F4] text-[#2A9D8F]">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Total Prescriptions
              </p>
              <div className="mt-1.5 text-2xl font-semibold text-[#111315]">
                {statsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  totalPrescriptions
                )}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F6F8F9] text-[#2A9D8F] border border-[#E5E7EB]">
              <Eye className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Reviews Due (30d)
              </p>
              <div className="mt-1.5 text-2xl font-semibold text-[#9F1239]">
                {statsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  upcomingReviews.length
                )}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FCE7EA] text-[#9F1239]">
              <CalendarClock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Instant Search + Recent Customers */}
        <div className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader className="border-b border-[#E5E7EB] pb-4">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <CardTitle>Instant Customer Lookup</CardTitle>
                  <CardDescription>
                    Search by full/partial name, phone digits, or CUS code.
                  </CardDescription>
                </div>
                <span className="text-xs text-[#6B7280]">
                  Shortcut: <kbd className="rounded border border-[#E5E7EB] bg-[#F6F8F9] px-1.5 py-0.5 font-mono text-[11px]">/</kbd>
                </span>
              </div>
              <div className="relative pt-2">
                <Search className="pointer-events-none absolute left-3 top-[calc(50%+4px)] h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Type customer name, mobile number, or CUS-0001..."
                  className="h-10 pl-9"
                />
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {debouncedQuery.length > 0 ? (
                searchQuery.isFetching ? (
                  <div className="space-y-2 p-5">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : searchQuery.data && searchQuery.data.length > 0 ? (
                  <div className="divide-y divide-[#E5E7EB]">
                    {searchQuery.data.map((customer) => (
                      <button
                        key={customer.id}
                        type="button"
                        onClick={() => navigate(`/customers/${customer.id}`)}
                        className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#F6F8F9] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-[#111315]">
                              {customer.name}
                            </span>
                            <Badge variant="teal" className="font-mono">
                              {customer.customerCode}
                            </Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#6B7280]">
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3 w-3" />
                              {customer.phone}
                            </span>
                            {customer.city && <span>{customer.city}</span>}
                            {customer.latestPrescription && (
                              <span className="text-[#2A9D8F]">
                                Latest: {customer.latestPrescription.prescriptionCode}
                              </span>
                            )}
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#9CA3AF]" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center text-sm text-[#6B7280]">
                    No customers matched &ldquo;{debouncedQuery}&rdquo;.{' '}
                    <Link
                      to="/customers/new"
                      className="font-medium text-[#2A9D8F] hover:underline"
                    >
                      Register new customer
                    </Link>
                  </div>
                )
              ) : (
                <div>
                  <div className="border-b border-[#E5E7EB] bg-[#F6F8F9] px-5 py-2.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                      Recently Updated Customers
                    </span>
                  </div>
                  {statsQuery.isLoading ? (
                    <div className="space-y-2 p-5">
                      <Skeleton className="h-12 w-full" />
                      <Skeleton className="h-12 w-full" />
                      <Skeleton className="h-12 w-full" />
                    </div>
                  ) : recentCustomers.length > 0 ? (
                    <div className="divide-y divide-[#E5E7EB]">
                      {recentCustomers.map((customer) => (
                        <button
                          key={customer.id}
                          type="button"
                          onClick={() => navigate(`/customers/${customer.id}`)}
                          className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#F6F8F9] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-[#111315]">
                                {customer.name}
                              </span>
                              <Badge variant="teal" className="font-mono">
                                {customer.customerCode}
                              </Badge>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#6B7280]">
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3" />
                                {customer.phone}
                              </span>
                              {customer.city && <span>{customer.city}</span>}
                              {customer.latestPrescription && (
                                <span className="text-[#2A9D8F]">
                                  Latest Rx:{' '}
                                  {customer.latestPrescription.prescriptionCode}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="text-xs text-[#6B7280]">
                            {customer._count?.prescriptions ?? 0} Rx
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 text-center">
                      <p className="text-sm font-medium text-[#111315]">
                        No customers registered yet
                      </p>
                      <p className="mt-1 text-xs text-[#6B7280]">
                        Create your first customer profile to start tracking eye prescriptions.
                      </p>
                      <Button asChild size="sm" className="mt-4">
                        <Link to="/customers/new">+ New Customer</Link>
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Blush Callout Card for Upcoming Eye Reviews */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-[#9F1239]/15 bg-[#FCE7EA] p-5 text-[#9F1239]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9F1239]/80">
                  Clinical Recall
                </p>
                <h2 className="mt-1 text-base font-semibold">
                  Upcoming Eye Reviews
                </h2>
                <p className="mt-0.5 text-xs text-[#9F1239]/80">
                  Patients due for re-examination within 30 days.
                </p>
              </div>
              <CalendarClock className="h-5 w-5 shrink-0 text-[#9F1239]" />
            </div>

            <div className="mt-4 space-y-2.5">
              {statsQuery.isLoading ? (
                <>
                  <Skeleton className="h-16 w-full bg-white/60" />
                  <Skeleton className="h-16 w-full bg-white/60" />
                </>
              ) : upcomingReviews.length === 0 ? (
                <div className="rounded-lg border border-[#9F1239]/15 bg-white/80 p-4 text-xs text-[#6B7280]">
                  No upcoming eye reviews scheduled in the next 30 days.
                </div>
              ) : (
                upcomingReviews.map((item) => (
                  <Link
                    key={item.id}
                    to={`/customers/${item.customer.id}`}
                    className="block rounded-lg border border-[#9F1239]/15 bg-white p-3 transition-colors hover:bg-white/90"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[#111315]">
                        {item.customer.name}
                      </span>
                      <Badge
                        variant={item.isOverdue ? 'blush' : 'teal'}
                        className="shrink-0 text-[10px]"
                      >
                        {item.isOverdue ? 'Overdue' : item.nextReviewDate}
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
                      <span>{item.customer.phone}</span>
                      <span className="font-mono text-[11px]">
                        {item.customer.customerCode} · {item.prescriptionCode}
                      </span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
