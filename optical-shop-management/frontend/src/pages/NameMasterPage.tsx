import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  Glasses,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import {
  createMasterColor,
  createMasterItem,
  createMasterPower,
  deleteMasterColor,
  deleteMasterItem,
  deleteMasterPower,
  fetchMasterColors,
  fetchMasterCompanies,
  fetchMasterItems,
  fetchMasterPowers,
  generateMasterPowers,
  masterQueryKeys,
  purgeFinishedMasterItems,
  updateMasterColor,
  updateMasterItem,
  updateMasterPower,
} from '@/services/masters';
import type {
  ColorMaster,
  NameMasterItem,
  NameMasterItemType,
  NameMasterItemsResponse,
  PowerMaster,
  PowerMasterType,
} from '@/types/api';

type MasterTab = 'FRAME' | 'LENS' | 'COLOR' | 'POWER';
type PowerSignFilter = 'all' | 'plano' | 'minus' | 'plus';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const INITIAL_VISIBLE_LIMIT = 6;

function resolveColorSwatch(name: string): string {
  const upper = name.trim().toUpperCase();
  if (upper.includes('WHITE')) return '#F9FAFB';
  if (upper.includes('BLACK')) return '#111315';
  if (upper.includes('GREEN')) return '#2A9D8F';
  if (upper.includes('BLUE')) return '#3B82F6';
  if (upper.includes('MAGENTA')) return '#C026D3';
  if (upper.includes('PHOTO GREY') || upper.includes('PHOTO')) return '#9CA3AF';
  if (upper.includes('GREY') || upper.includes('GRAY')) return '#6B7280';
  if (upper.includes('BROWN') || upper.includes('TORTOISE')) return '#92400E';
  if (upper.includes('GOLD')) return '#D97706';
  if (upper.includes('ROSE') || upper.includes('PINK')) return '#EC4899';
  if (upper.includes('RED')) return '#DC2626';
  return '#E5E7EB';
}

function filterAndSortNamedRecords<
  T extends { name: string; companyName?: string | null; usageCount: number }
>(rows: T[], letter: string | null, search: string): T[] {
  const letterLower = letter?.toLowerCase() ?? '';
  const searchLower = search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    const nameLower = row.name.toLowerCase();
    const companyLower = row.companyName?.toLowerCase() ?? '';

    if (letterLower) {
      const starts =
        nameLower.startsWith(letterLower) || companyLower.startsWith(letterLower);
      if (!starts) return false;
    }

    if (searchLower) {
      const matches =
        nameLower.includes(searchLower) || companyLower.includes(searchLower);
      if (!matches) return false;
    }

    return true;
  });

  const prefix = searchLower || letterLower;
  return [...filtered].sort((a, b) => {
    if (prefix) {
      const aStarts =
        a.name.toLowerCase().startsWith(prefix) ||
        (a.companyName?.toLowerCase().startsWith(prefix) ?? false);
      const bStarts =
        b.name.toLowerCase().startsWith(prefix) ||
        (b.companyName?.toLowerCase().startsWith(prefix) ?? false);
      if (aStarts !== bStarts) {
        return aStarts ? -1 : 1;
      }
    }

    if (a.usageCount !== b.usageCount) {
      return b.usageCount - a.usageCount;
    }

    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

function AlphabetStrip({
  activeLetter,
  onSelectLetter,
  search,
  onSearchChange,
  searchPlaceholder,
}: {
  activeLetter: string | null;
  onSelectLetter: (letter: string | null) => void;
  search: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder: string;
}) {
  return (
    <div className="flex flex-col gap-2.5 border-b border-[#E5E7EB] bg-[#F6F8F9]/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-0.5">
        <button
          type="button"
          onClick={() => onSelectLetter(null)}
          className={cn(
            'rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
            activeLetter === null
              ? 'bg-[#E6F6F4] text-[#2A9D8F] font-semibold'
              : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
          )}
        >
          All
        </button>
        {ALPHABET.map((letter) => (
          <button
            key={letter}
            type="button"
            onClick={() =>
              onSelectLetter(activeLetter === letter ? null : letter)
            }
            className={cn(
              'h-6 min-w-[22px] rounded px-1 text-[11px] font-medium transition-colors cursor-pointer',
              activeLetter === letter
                ? 'bg-[#E6F6F4] text-[#2A9D8F] font-semibold'
                : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
            )}
          >
            {letter}
          </button>
        ))}
      </div>

      <div className="relative w-full shrink-0 sm:w-52">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
        <Input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="h-8 bg-white pl-8 pr-7 text-xs"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#111315] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function ItemsMasterWorkspace({
  itemType,
  activeItems,
  countsLoading,
  finishedCount,
  colors,
  onError,
}: {
  itemType: NameMasterItemType;
  activeItems: NameMasterItem[];
  countsLoading: boolean;
  finishedCount: number;
  colors: ColorMaster[];
  onError: (msg: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const companyInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [companyName, setCompanyName] = useState('');
  const [pinCompany, setPinCompany] = useState(true);
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false);
  const [companyActiveIdx, setCompanyActiveIdx] = useState(-1);

  const [name, setName] = useState('');
  const [stockQty, setStockQty] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [defaultColor, setDefaultColor] = useState('');
  const [hsnSac, setHsnSac] = useState('');
  const [defaultDiscount, setDefaultDiscount] = useState('');
  const [taxRate, setTaxRate] = useState('');

  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [finishedOpen, setFinishedOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    companyName: string;
    name: string;
    stockQty: string;
    salePrice: string;
    defaultColor: string;
    hsnSac: string;
    defaultDiscount: string;
    taxRate: string;
  } | null>(null);

  const [restockValues, setRestockValues] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setActiveLetter(null);
    setSearch('');
    setShowAll(false);
    setFinishedOpen(false);
    setEditingId(null);
    setEditDraft(null);
    setConfirmDeleteId(null);
  }, [itemType]);

  const companiesQuery = useQuery({
    queryKey: masterQueryKeys.companies(itemType),
    queryFn: () => fetchMasterCompanies(itemType),
  });

  const finishedQuery = useQuery({
    queryKey: masterQueryKeys.items({ itemType, onlyFinished: true }),
    queryFn: () => fetchMasterItems({ itemType, onlyFinished: true }),
    enabled: finishedOpen && finishedCount > 0,
  });

  const matchingCompanies = useMemo(() => {
    const list = companiesQuery.data ?? [];
    const q = companyName.trim().toLowerCase();
    if (!q) return list.slice(0, 6);
    return list.filter((c) => c.toLowerCase().includes(q)).slice(0, 8);
  }, [companiesQuery.data, companyName]);

  const filteredItems = useMemo(
    () => filterAndSortNamedRecords(activeItems, activeLetter, search),
    [activeItems, activeLetter, search]
  );

  const isFiltered = activeLetter !== null || search.trim().length > 0;
  const visibleItems =
    isFiltered || showAll
      ? filteredItems
      : filteredItems.slice(0, INITIAL_VISIBLE_LIMIT);
  const hasHiddenItems =
    !isFiltered && !showAll && filteredItems.length > INITIAL_VISIBLE_LIMIT;

  const createMutation = useMutation({
    mutationFn: createMasterItem,
    onMutate: async (variables) => {
      onError(null);
      const listKey = masterQueryKeys.items({ itemType });
      await queryClient.cancelQueries({ queryKey: listKey });
      const previous =
        queryClient.getQueryData<NameMasterItemsResponse>(listKey);

      const optimisticItem: NameMasterItem = {
        id: `temp-${Date.now()}`,
        itemType: variables.itemType,
        companyName: variables.companyName ?? null,
        name: variables.name,
        stockQty: variables.stockQty ?? null,
        defaultColor: variables.defaultColor ?? null,
        hsnSac: variables.hsnSac ?? null,
        salePrice: variables.salePrice ?? null,
        defaultDiscount: variables.defaultDiscount ?? 0,
        taxRate: variables.taxRate ?? 0,
        usageCount: 0,
        isActive:
          variables.stockQty === null ||
          variables.stockQty === undefined ||
          variables.stockQty > 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      if (previous && optimisticItem.isActive) {
        queryClient.setQueryData<NameMasterItemsResponse>(listKey, {
          items: [optimisticItem, ...previous.items],
          counts: {
            ...previous.counts,
            activeFrames:
              variables.itemType === 'FRAME'
                ? previous.counts.activeFrames + 1
                : previous.counts.activeFrames,
            activeLenses:
              variables.itemType === 'LENS'
                ? previous.counts.activeLenses + 1
                : previous.counts.activeLenses,
          },
        });
      }

      if (!pinCompany) {
        setCompanyName('');
      }
      setName('');
      setStockQty('');
      setSalePrice('');
      setDefaultColor('');
      setHsnSac('');
      setDefaultDiscount('');
      setTaxRate('');

      window.setTimeout(() => {
        if (pinCompany) {
          nameInputRef.current?.focus();
        } else {
          companyInputRef.current?.focus();
        }
      }, 0);

      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          masterQueryKeys.items({ itemType }),
          context.previous
        );
      }
      onError(getApiErrorMessage(err));
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.all });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Parameters<typeof updateMasterItem>[1];
    }) => updateMasterItem(id, payload),
    onSuccess: async () => {
      onError(null);
      setEditingId(null);
      setEditDraft(null);
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.all });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMasterItem(id, true),
    onSuccess: async () => {
      onError(null);
      setConfirmDeleteId(null);
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.all });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const purgeMutation = useMutation({
    mutationFn: () => purgeFinishedMasterItems(itemType),
    onSuccess: async () => {
      onError(null);
      setFinishedOpen(false);
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.all });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const handleEntrySubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      nameInputRef.current?.focus();
      return;
    }

    const parsedQty = stockQty.trim() === '' ? null : Number(stockQty.trim());
    if (parsedQty !== null && (!Number.isInteger(parsedQty) || parsedQty < 0)) {
      onError('Quantity must be a whole number 0 or higher');
      return;
    }

    const parsedPrice =
      salePrice.trim() === '' ? null : Number(salePrice.trim());
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      onError('Price must be a valid positive number');
      return;
    }

    const parsedDiscount =
      defaultDiscount.trim() === '' ? 0 : Number(defaultDiscount.trim());
    if (
      !Number.isFinite(parsedDiscount) ||
      parsedDiscount < 0 ||
      parsedDiscount > 100
    ) {
      onError('Discount % must be between 0 and 100');
      return;
    }
    const parsedTax = taxRate.trim() === '' ? 0 : Number(taxRate.trim());

    createMutation.mutate({
      itemType,
      companyName: companyName.trim() || null,
      name: trimmedName,
      stockQty: parsedQty,
      defaultColor: defaultColor.trim() || null,
      hsnSac: hsnSac.trim() || null,
      salePrice: parsedPrice,
      defaultDiscount: parsedDiscount,
      taxRate: Number.isFinite(parsedTax) ? parsedTax : 0,
    });
  };

  const handleCompanyKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!companyDropdownOpen || matchingCompanies.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCompanyActiveIdx((prev) => (prev + 1) % matchingCompanies.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCompanyActiveIdx((prev) =>
        prev <= 0 ? matchingCompanies.length - 1 : prev - 1
      );
    } else if (event.key === 'Enter' && companyActiveIdx >= 0) {
      const selectedCompany = matchingCompanies[companyActiveIdx];
      if (!selectedCompany) return;
      event.preventDefault();
      setCompanyName(selectedCompany);
      setCompanyDropdownOpen(false);
      setCompanyActiveIdx(-1);
      nameInputRef.current?.focus();
    } else if (event.key === 'Escape') {
      setCompanyDropdownOpen(false);
      setCompanyActiveIdx(-1);
    }
  };

  const startInlineEdit = (item: NameMasterItem) => {
    setEditingId(item.id);
    setEditDraft({
      companyName: item.companyName ?? '',
      name: item.name,
      stockQty: item.stockQty !== null ? String(item.stockQty) : '',
      salePrice: item.salePrice !== null ? String(item.salePrice) : '',
      defaultColor: item.defaultColor ?? '',
      hsnSac: item.hsnSac ?? '',
      defaultDiscount: item.defaultDiscount ? String(item.defaultDiscount) : '',
      taxRate: item.taxRate ? String(item.taxRate) : '',
    });
  };

  const saveInlineEdit = (item: NameMasterItem) => {
    if (!editDraft) return;
    const trimmedName = editDraft.name.trim();
    if (!trimmedName) {
      onError('Item name is required');
      return;
    }

    const parsedQty =
      editDraft.stockQty.trim() === ''
        ? null
        : Number(editDraft.stockQty.trim());
    const parsedPrice =
      editDraft.salePrice.trim() === ''
        ? null
        : Number(editDraft.salePrice.trim());
    const parsedDisc =
      editDraft.defaultDiscount.trim() === ''
        ? 0
        : Number(editDraft.defaultDiscount.trim());
    if (!Number.isFinite(parsedDisc) || parsedDisc < 0 || parsedDisc > 100) {
      onError('Discount % must be between 0 and 100');
      return;
    }
    const parsedTax =
      editDraft.taxRate.trim() === '' ? 0 : Number(editDraft.taxRate.trim());

    updateMutation.mutate({
      id: item.id,
      payload: {
        companyName: editDraft.companyName.trim() || null,
        name: trimmedName,
        stockQty: parsedQty,
        salePrice: parsedPrice,
        defaultColor: editDraft.defaultColor.trim() || null,
        hsnSac: editDraft.hsnSac.trim() || null,
        defaultDiscount: parsedDisc,
        taxRate: Number.isFinite(parsedTax) ? parsedTax : 0,
      },
    });
  };

  const finishedItems = finishedQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleEntrySubmit}
        className="rounded-xl border border-[#E5E7EB] bg-white p-4"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-start">
          <div className="relative sm:col-span-3">
            <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#6B7280]">
              <span>Company</span>
              <span className="inline-flex items-center gap-1 text-[10px] text-[#6B7280] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinCompany}
                  onChange={(e) => setPinCompany(e.target.checked)}
                  className="h-3 w-3 accent-[#2A9D8F] cursor-pointer"
                />
                Pin
              </span>
            </label>
            <Input
              ref={companyInputRef}
              value={companyName}
              onFocus={() => setCompanyDropdownOpen(true)}
              onBlur={() => {
                window.setTimeout(() => setCompanyDropdownOpen(false), 120);
              }}
              onChange={(e) => {
                setCompanyName(e.target.value);
                setCompanyDropdownOpen(true);
                setCompanyActiveIdx(-1);
              }}
              onKeyDown={handleCompanyKeyDown}
              placeholder={itemType === 'FRAME' ? 'e.g. Titan' : 'e.g. Essilor'}
              className="h-9 text-sm"
            />
            {companyDropdownOpen && matchingCompanies.length > 0 && (
              <div className="absolute left-0 top-full z-30 mt-1 max-h-44 w-full overflow-y-auto rounded-lg border border-[#E5E7EB] bg-white shadow-md">
                {matchingCompanies.map((company, idx) => (
                  <button
                    key={company}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setCompanyName(company);
                      setCompanyDropdownOpen(false);
                      nameInputRef.current?.focus();
                    }}
                    className={cn(
                      'block w-full px-3 py-1.5 text-left text-xs cursor-pointer',
                      idx === companyActiveIdx
                        ? 'bg-[#E6F6F4] text-[#111315]'
                        : 'text-[#111315] hover:bg-[#F6F8F9]'
                    )}
                  >
                    {company}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="sm:col-span-4">
            <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
              {itemType === 'FRAME' ? 'Frame Name *' : 'Lens Name *'}
            </label>
            <Input
              ref={nameInputRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                itemType === 'FRAME' ? 'e.g. Rimless 402' : 'e.g. BRC 1.60'
              }
              className="h-9 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
              Qty (opt)
            </label>
            <Input
              type="number"
              min={0}
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              placeholder="∞"
              className="h-9 font-mono text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
              Price ₹ (opt)
            </label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="0.00"
              className="h-9 font-mono text-sm"
            />
          </div>

          <div className="flex items-end gap-1.5 sm:col-span-1 sm:pt-[19px]">
            <Button
              type="submit"
              variant="teal"
              className="h-9 w-full px-3"
              disabled={!name.trim() || createMutation.isPending}
            >
              Add
            </Button>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowMore((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111315] cursor-pointer"
          >
            <SlidersHorizontal className="h-3 w-3" />
            More options (Color, HSN, Disc %, GST %)
            {showMore ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
          <span className="text-[11px] text-[#9CA3AF]">
            Press <kbd className="rounded border border-[#E5E7EB] bg-[#F6F8F9] px-1 py-0.5 font-mono text-[10px]">Enter</kbd> to save
          </span>
        </div>

        {showMore && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-[#E5E7EB] pt-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                Default Color
              </label>
              <Input
                list={`master-color-list-${itemType}`}
                value={defaultColor}
                onChange={(e) => setDefaultColor(e.target.value)}
                placeholder="e.g. MAGENTA"
                className="h-8 text-xs"
              />
              <datalist id={`master-color-list-${itemType}`}>
                {colors.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                HSN / SAC
              </label>
              <Input
                value={hsnSac}
                onChange={(e) => setHsnSac(e.target.value)}
                placeholder="e.g. 9003"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                Discount (%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={defaultDiscount}
                onChange={(e) => setDefaultDiscount(e.target.value)}
                placeholder="0"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                GST %
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                placeholder="0"
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>
        )}
      </form>

      <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
        <AlphabetStrip
          activeLetter={activeLetter}
          onSelectLetter={(l) => {
            setActiveLetter(l);
            setShowAll(false);
          }}
          search={search}
          onSearchChange={(val) => setSearch(val)}
          searchPlaceholder={`Filter ${itemType === 'FRAME' ? 'frames' : 'lenses'}...`}
        />

        {countsLoading ? (
          <div className="p-6 text-center text-xs text-[#6B7280]">
            Loading items...
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6B7280]">
            {isFiltered
              ? 'No active items match that filter.'
              : `No active ${itemType === 'FRAME' ? 'frames' : 'lenses'} added yet. Add one above and press Enter.`}
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {visibleItems.map((item) => {
              const isEditing = editingId === item.id && editDraft !== null;
              const isConfirmingDelete = confirmDeleteId === item.id;
              const isLowStock = item.stockQty !== null && item.stockQty <= 2;

              if (isEditing && editDraft) {
                return (
                  <div
                    key={item.id}
                    className="space-y-2.5 bg-[#F6F8F9]/60 px-4 py-3"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <Input
                        value={editDraft.companyName}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, companyName: e.target.value })
                        }
                        placeholder="Company"
                        className="h-8 bg-white text-xs sm:col-span-3"
                      />
                      <Input
                        value={editDraft.name}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, name: e.target.value })
                        }
                        placeholder="Name *"
                        className="h-8 bg-white text-xs sm:col-span-4"
                      />
                      <Input
                        type="number"
                        min={0}
                        value={editDraft.stockQty}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, stockQty: e.target.value })
                        }
                        placeholder="Qty (∞)"
                        className="h-8 bg-white font-mono text-xs sm:col-span-2"
                      />
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={editDraft.salePrice}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, salePrice: e.target.value })
                        }
                        placeholder="Price ₹"
                        className="h-8 bg-white font-mono text-xs sm:col-span-3"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-center">
                      <Input
                        value={editDraft.defaultColor}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            defaultColor: e.target.value,
                          })
                        }
                        placeholder="Color"
                        className="h-8 bg-white text-xs sm:col-span-3"
                      />
                      <Input
                        value={editDraft.hsnSac}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, hsnSac: e.target.value })
                        }
                        placeholder="HSN/SAC"
                        className="h-8 bg-white font-mono text-xs sm:col-span-3"
                      />
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={editDraft.defaultDiscount}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            defaultDiscount: e.target.value,
                          })
                        }
                        placeholder="Disc %"
                        className="h-8 bg-white font-mono text-xs sm:col-span-2"
                      />
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={editDraft.taxRate}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, taxRate: e.target.value })
                        }
                        placeholder="GST %"
                        className="h-8 bg-white font-mono text-xs sm:col-span-2"
                      />
                      <div className="col-span-2 flex justify-end gap-1.5 sm:col-span-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="teal"
                          className="h-8 px-2.5 text-xs"
                          disabled={updateMutation.isPending}
                          onClick={() => saveInlineEdit(item)}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-2.5 text-xs"
                          onClick={() => {
                            setEditingId(null);
                            setEditDraft(null);
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[#F6F8F9]/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm text-[#111315]">
                        {item.name}
                      </span>
                      {item.companyName && (
                        <Badge variant="secondary" className="text-[11px]">
                          {item.companyName}
                        </Badge>
                      )}
                      {item.defaultColor && (
                        <span className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[10px] text-[#6B7280]">
                          {item.defaultColor}
                        </span>
                      )}
                      {item.hsnSac && (
                        <span className="font-mono text-[10px] text-[#9CA3AF]">
                          HSN {item.hsnSac}
                        </span>
                      )}
                      {item.taxRate > 0 && (
                        <span className="font-mono text-[10px] text-[#9CA3AF]">
                          GST {item.taxRate}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    {item.stockQty === null ? (
                      <button
                        type="button"
                        onClick={() => startInlineEdit(item)}
                        title="Click to track stock quantity"
                        className="rounded border border-[#E5E7EB] bg-[#F6F8F9] px-2 py-0.5 font-mono text-[11px] text-[#6B7280] hover:border-[#2A9D8F] cursor-pointer"
                      >
                        Qty: ∞
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startInlineEdit(item)}
                          title="Edit quantity"
                          className={cn(
                            'rounded border px-2 py-0.5 font-mono text-[11px] font-medium cursor-pointer',
                            isLowStock
                              ? 'border-amber-200 bg-amber-50 text-amber-700'
                              : 'border-[#E5E7EB] bg-[#F6F8F9] text-[#6B7280]'
                          )}
                        >
                          Qty: {item.stockQty}
                        </button>
                        <button
                          type="button"
                          disabled={
                            updateMutation.isPending || item.id.startsWith('temp-')
                          }
                          onClick={() =>
                            updateMutation.mutate({
                              id: item.id,
                              payload: { stockQty: (item.stockQty ?? 0) + 1 },
                            })
                          }
                          title="Add 1 to stock"
                          className="inline-flex h-6 items-center rounded border border-[#E5E7EB] bg-white px-1.5 font-mono text-[11px] text-[#2A9D8F] hover:bg-[#E6F6F4] cursor-pointer"
                        >
                          +1
                        </button>
                      </div>
                    )}

                    <span className="w-20 text-right font-mono text-xs font-medium text-[#111315]">
                      {item.salePrice !== null ? `₹${item.salePrice}` : '—'}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={item.id.startsWith('temp-')}
                        onClick={() => startInlineEdit(item)}
                        title="Edit item"
                        className="rounded p-1.5 text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(item.id)}
                            className="rounded border border-[#9F1239]/25 bg-[#FCE7EA] px-2 py-0.5 text-[11px] font-medium text-[#9F1239] hover:bg-[#FCE7EA]/80 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded p-1 text-[#6B7280] hover:bg-[#F6F8F9] cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={item.id.startsWith('temp-')}
                          onClick={() => setConfirmDeleteId(item.id)}
                          title="Delete item"
                          className="rounded p-1.5 text-[#9CA3AF] hover:bg-[#FCE7EA] hover:text-[#9F1239] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(hasHiddenItems || (showAll && !isFiltered && filteredItems.length > INITIAL_VISIBLE_LIMIT)) && (
          <div className="border-t border-[#E5E7EB] bg-[#F6F8F9]/40 px-4 py-2 text-center">
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="text-xs font-medium text-[#2A9D8F] hover:underline cursor-pointer"
            >
              {showAll
                ? 'Show less'
                : `Show all (${filteredItems.length})`}
            </button>
          </div>
        )}
      </div>

      {finishedCount > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setFinishedOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111315] cursor-pointer"
          >
            {finishedOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            Finished / Out of stock ({finishedCount})
          </button>

          {finishedOpen && (
            <div className="mt-2 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F6F8F9]/60">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-2.5">
                <span className="text-xs font-medium text-[#6B7280]">
                  Out-of-stock items are hidden from billing and customer dropdowns.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={purgeMutation.isPending}
                  onClick={() => purgeMutation.mutate()}
                  className="h-7 px-2 text-xs text-[#9F1239] hover:bg-[#FCE7EA]"
                >
                  Purge all permanently
                </Button>
              </div>

              {finishedQuery.isLoading ? (
                <div className="p-4 text-xs text-[#6B7280]">
                  Loading finished stock...
                </div>
              ) : finishedItems.length === 0 ? (
                <div className="p-4 text-xs text-[#6B7280]">
                  No finished items.
                </div>
              ) : (
                <div className="divide-y divide-[#E5E7EB] bg-white">
                  {finishedItems.map((item) => {
                    const qtyInput = restockValues[item.id] ?? '1';
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-[#6B7280]">
                            {item.name}
                          </span>
                          {item.companyName && (
                            <Badge variant="outline" className="text-[11px]">
                              {item.companyName}
                            </Badge>
                          )}
                          <Badge variant="blush" className="text-[10px]">
                            Qty: {item.stockQty ?? 0}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min={1}
                            value={qtyInput}
                            onChange={(e) =>
                              setRestockValues((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="h-7 w-16 font-mono text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={updateMutation.isPending}
                            onClick={() => {
                              const nextQty = Math.max(1, Number(qtyInput) || 1);
                              updateMutation.mutate({
                                id: item.id,
                                payload: { stockQty: nextQty },
                              });
                            }}
                            className="h-7 gap-1 px-2.5 text-xs text-[#2A9D8F] hover:bg-[#E6F6F4]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restock
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(item.id)}
                            className="h-7 px-2 text-xs text-[#9F1239] hover:bg-[#FCE7EA]"
                          >
                            Remove permanently
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ColorsMasterWorkspace({
  colors,
  isLoading,
  onError,
}: {
  colors: ColorMaster[];
  isLoading: boolean;
  onError: (msg: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const [colorName, setColorName] = useState('');
  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredColors = useMemo(
    () => filterAndSortNamedRecords(colors, activeLetter, search),
    [colors, activeLetter, search]
  );

  const isFiltered = activeLetter !== null || search.trim().length > 0;
  const visibleColors =
    isFiltered || showAll
      ? filteredColors
      : filteredColors.slice(0, INITIAL_VISIBLE_LIMIT);
  const hasHiddenColors =
    !isFiltered && !showAll && filteredColors.length > INITIAL_VISIBLE_LIMIT;

  const createMutation = useMutation({
    mutationFn: createMasterColor,
    onMutate: async (name) => {
      onError(null);
      const key = masterQueryKeys.colors();
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ColorMaster[]>(key);
      if (previous) {
        const temp: ColorMaster = {
          id: `temp-${Date.now()}`,
          name,
          usageCount: 0,
          isActive: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        queryClient.setQueryData<ColorMaster[]>(key, [temp, ...previous]);
      }
      setColorName('');
      window.setTimeout(() => inputRef.current?.focus(), 0);
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(masterQueryKeys.colors(), context.previous);
      }
      onError(getApiErrorMessage(err));
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.colors() });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      updateMasterColor(id, { name }),
    onSuccess: async () => {
      onError(null);
      setEditingId(null);
      setEditValue('');
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.colors() });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMasterColor(id, true),
    onSuccess: async () => {
      onError(null);
      setConfirmDeleteId(null);
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.colors() });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = colorName.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    createMutation.mutate(trimmed);
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white p-4"
      >
        <Input
          ref={inputRef}
          value={colorName}
          onChange={(e) => setColorName(e.target.value)}
          placeholder="Add color (e.g. ROSE GOLD, TORTOISE) and press Enter..."
          className="h-9 flex-1 text-sm"
        />
        <Button
          type="submit"
          variant="teal"
          className="h-9 px-4"
          disabled={!colorName.trim() || createMutation.isPending}
        >
          <Plus className="h-4 w-4" />
          Add Color
        </Button>
      </form>

      <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
        <AlphabetStrip
          activeLetter={activeLetter}
          onSelectLetter={(l) => {
            setActiveLetter(l);
            setShowAll(false);
          }}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter colors..."
        />

        {isLoading ? (
          <div className="p-6 text-center text-xs text-[#6B7280]">
            Loading colors...
          </div>
        ) : visibleColors.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6B7280]">
            No matching colors found.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {visibleColors.map((color) => {
              const isEditing = editingId === color.id;
              const isConfirming = confirmDeleteId === color.id;

              if (isEditing) {
                return (
                  <div
                    key={color.id}
                    className="flex items-center gap-2 bg-[#F6F8F9]/60 px-4 py-2.5"
                  >
                    <Input
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && editValue.trim()) {
                          e.preventDefault();
                          updateMutation.mutate({
                            id: color.id,
                            name: editValue.trim(),
                          });
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      className="h-8 flex-1 bg-white text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="teal"
                      className="h-8 px-2.5"
                      disabled={!editValue.trim() || updateMutation.isPending}
                      onClick={() =>
                        updateMutation.mutate({
                          id: color.id,
                          name: editValue.trim(),
                        })
                      }
                    >
                      <Check className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 px-2.5"
                      onClick={() => setEditingId(null)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              }

              return (
                <div
                  key={color.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#F6F8F9]/60"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-[#E5E7EB]"
                      style={{ backgroundColor: resolveColorSwatch(color.name) }}
                    />
                    <span className="text-sm font-medium text-[#111315]">
                      {color.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={color.id.startsWith('temp-')}
                      onClick={() => {
                        setEditingId(color.id);
                        setEditValue(color.name);
                      }}
                      className="rounded p-1.5 text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(color.id)}
                          className="rounded border border-[#9F1239]/25 bg-[#FCE7EA] px-2 py-0.5 text-[11px] font-medium text-[#9F1239] cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded p-1 text-[#6B7280] hover:bg-[#F6F8F9] cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={color.id.startsWith('temp-')}
                        onClick={() => setConfirmDeleteId(color.id)}
                        className="rounded p-1.5 text-[#9CA3AF] hover:bg-[#FCE7EA] hover:text-[#9F1239] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(hasHiddenColors || (showAll && !isFiltered && filteredColors.length > INITIAL_VISIBLE_LIMIT)) && (
          <div className="border-t border-[#E5E7EB] bg-[#F6F8F9]/40 px-4 py-2 text-center">
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="text-xs font-medium text-[#2A9D8F] hover:underline cursor-pointer"
            >
              {showAll
                ? 'Show less'
                : `Show all (${filteredColors.length})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function PowersMasterWorkspace({
  powers,
  isLoading,
  onError,
}: {
  powers: PowerMaster[];
  isLoading: boolean;
  onError: (msg: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const powerInputRef = useRef<HTMLInputElement>(null);

  const [powerValue, setPowerValue] = useState('');
  const [powerType, setPowerType] = useState<PowerMasterType>('SPH');

  const [generateOpen, setGenerateOpen] = useState(false);
  const [rangeFrom, setRangeFrom] = useState('-6.00');
  const [rangeTo, setRangeTo] = useState('+4.00');
  const [rangeStep, setRangeStep] = useState('0.25');
  const [rangeType, setRangeType] = useState<PowerMasterType>('SPH');
  const [generateMessage, setGenerateMessage] = useState<string | null>(null);

  const [signFilter, setSignFilter] = useState<PowerSignFilter>('all');
  const [typeFilter, setTypeFilter] = useState<'ALL' | PowerMasterType>('ALL');
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredPowers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = powers.filter((p) => {
      if (signFilter === 'plano' && p.numericValue !== 0) return false;
      if (signFilter === 'minus' && p.numericValue >= 0) return false;
      if (signFilter === 'plus' && p.numericValue <= 0) return false;
      if (typeFilter !== 'ALL' && p.powerType !== typeFilter) return false;
      if (q && !p.label.toLowerCase().includes(q)) return false;
      return true;
    });

    if (q) {
      return [...filtered].sort((a, b) => {
        const aStarts = a.label.toLowerCase().startsWith(q);
        const bStarts = b.label.toLowerCase().startsWith(q);
        if (aStarts !== bStarts) return aStarts ? -1 : 1;
        return a.numericValue - b.numericValue;
      });
    }

    return filtered;
  }, [powers, search, signFilter, typeFilter]);

  const isFiltered =
    signFilter !== 'all' || typeFilter !== 'ALL' || search.trim().length > 0;
  const visiblePowers =
    isFiltered || showAll
      ? filteredPowers
      : filteredPowers.slice(0, INITIAL_VISIBLE_LIMIT);
  const hasHiddenPowers =
    !isFiltered && !showAll && filteredPowers.length > INITIAL_VISIBLE_LIMIT;

  const createMutation = useMutation({
    mutationFn: createMasterPower,
    onSuccess: async () => {
      onError(null);
      setPowerValue('');
      window.setTimeout(() => powerInputRef.current?.focus(), 0);
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.powers() });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const updateTypeMutation = useMutation({
    mutationFn: ({ id, nextType }: { id: string; nextType: PowerMasterType }) =>
      updateMasterPower(id, { powerType: nextType }),
    onSuccess: async () => {
      onError(null);
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.powers() });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMasterPower(id, true),
    onSuccess: async () => {
      onError(null);
      setConfirmDeleteId(null);
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.powers() });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const generateMutation = useMutation({
    mutationFn: generateMasterPowers,
    onSuccess: async (res) => {
      onError(null);
      setGenerateOpen(false);
      setGenerateMessage(
        `Added ${res.createdCount} new powers across ${res.totalInRange} steps.`
      );
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.powers() });
    },
    onError: (err) => onError(getApiErrorMessage(err)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const raw = powerValue.trim();
    if (!raw) {
      powerInputRef.current?.focus();
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < -30 || parsed > 30) {
      onError('Enter a valid diopter power between -30.00 and +30.00');
      return;
    }
    createMutation.mutate({ numericValue: parsed, powerType });
  };

  return (
    <div className="space-y-4">
      <div className="relative rounded-xl border border-[#E5E7EB] bg-white p-4">
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            ref={powerInputRef}
            value={powerValue}
            onChange={(e) => setPowerValue(e.target.value)}
            placeholder="Power (e.g. -1.25, 0.00, +2.50)"
            className="h-9 min-w-[200px] flex-1 font-mono text-sm"
          />

          <select
            value={powerType}
            onChange={(e) => setPowerType(e.target.value as PowerMasterType)}
            className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111315] focus:outline-none focus:ring-2 focus:ring-[#2A9D8F] cursor-pointer"
          >
            <option value="SPH">SPH</option>
            <option value="CYL">CYL</option>
            <option value="ADD">ADD</option>
          </select>

          <Button
            type="submit"
            variant="teal"
            className="h-9 px-4"
            disabled={!powerValue.trim() || createMutation.isPending}
          >
            <Plus className="h-4 w-4" />
            Add
          </Button>

          <Button
            type="button"
            variant="outline"
            className="h-9 gap-1.5 px-3 text-xs"
            onClick={() => {
              setGenerateMessage(null);
              setGenerateOpen((prev) => !prev);
            }}
          >
            <Sparkles className="h-3.5 w-3.5 text-[#2A9D8F]" />
            Generate Range
          </Button>
        </form>

        {generateMessage && (
          <p className="mt-2 text-xs text-[#2A9D8F]">{generateMessage}</p>
        )}

        {generateOpen && (
          <div className="mt-3 rounded-lg border border-[#E5E7EB] bg-[#F6F8F9] p-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 sm:items-end">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                  From
                </label>
                <Input
                  type="number"
                  step="0.25"
                  value={rangeFrom}
                  onChange={(e) => setRangeFrom(e.target.value)}
                  className="h-8 bg-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                  To
                </label>
                <Input
                  type="number"
                  step="0.25"
                  value={rangeTo}
                  onChange={(e) => setRangeTo(e.target.value)}
                  className="h-8 bg-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                  Step
                </label>
                <Input
                  type="number"
                  step="0.25"
                  min="0.1"
                  value={rangeStep}
                  onChange={(e) => setRangeStep(e.target.value)}
                  className="h-8 bg-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6B7280]">
                  Type
                </label>
                <select
                  value={rangeType}
                  onChange={(e) =>
                    setRangeType(e.target.value as PowerMasterType)
                  }
                  className="h-8 w-full rounded-lg border border-[#E5E7EB] bg-white px-2 text-xs text-[#111315] focus:outline-none focus:ring-2 focus:ring-[#2A9D8F]"
                >
                  <option value="SPH">SPH</option>
                  <option value="CYL">CYL</option>
                  <option value="ADD">ADD</option>
                </select>
              </div>
              <div className="col-span-2 flex gap-1.5 sm:col-span-1">
                <Button
                  type="button"
                  size="sm"
                  variant="teal"
                  className="h-8 flex-1 text-xs"
                  disabled={generateMutation.isPending}
                  onClick={() =>
                    generateMutation.mutate({
                      from: Number(rangeFrom),
                      to: Number(rangeTo),
                      step: Number(rangeStep),
                      powerType: rangeType,
                    })
                  }
                >
                  {generateMutation.isPending ? '...' : 'Generate'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2 text-xs"
                  onClick={() => setGenerateOpen(false)}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
        <div className="flex flex-col gap-2.5 border-b border-[#E5E7EB] bg-[#F6F8F9]/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'plano', label: 'Plano' },
                  { id: 'minus', label: 'Minus (-)' },
                  { id: 'plus', label: 'Plus (+)' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSignFilter(tab.id);
                    setShowAll(false);
                  }}
                  className={cn(
                    'rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                    signFilter === tab.id
                      ? 'bg-[#E6F6F4] text-[#2A9D8F] font-semibold'
                      : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-[#E5E7EB]" />

            <div className="flex items-center gap-1">
              {(['ALL', 'SPH', 'CYL', 'ADD'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t);
                    setShowAll(false);
                  }}
                  className={cn(
                    'rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                    typeFilter === t
                      ? 'bg-white text-[#111315] border border-[#E5E7EB] font-semibold'
                      : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
                  )}
                >
                  {t === 'ALL' ? 'All Types' : t}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full shrink-0 sm:w-48">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search e.g. -1.25..."
              className="h-8 bg-white pl-8 pr-7 font-mono text-xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#111315] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="p-6 text-center text-xs text-[#6B7280]">
            Loading powers...
          </div>
        ) : visiblePowers.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6B7280]">
            No powers match the current filter.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {visiblePowers.map((power) => {
              const isConfirming = confirmDeleteId === power.id;
              return (
                <div
                  key={power.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#F6F8F9]/60"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-20 font-mono text-sm font-semibold text-[#111315]">
                      {power.label}
                    </span>
                    <select
                      value={power.powerType}
                      onChange={(e) =>
                        updateTypeMutation.mutate({
                          id: power.id,
                          nextType: e.target.value as PowerMasterType,
                        })
                      }
                      className="h-6 rounded border border-[#E5E7EB] bg-[#F6F8F9] px-1.5 text-[11px] font-medium text-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#2A9D8F] cursor-pointer"
                    >
                      <option value="SPH">SPH</option>
                      <option value="CYL">CYL</option>
                      <option value="ADD">ADD</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(power.id)}
                          className="rounded border border-[#9F1239]/25 bg-[#FCE7EA] px-2 py-0.5 text-[11px] font-medium text-[#9F1239] cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded p-1 text-[#6B7280] hover:bg-[#F6F8F9] cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(power.id)}
                        className="rounded p-1.5 text-[#9CA3AF] hover:bg-[#FCE7EA] hover:text-[#9F1239] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(hasHiddenPowers || (showAll && !isFiltered && filteredPowers.length > INITIAL_VISIBLE_LIMIT)) && (
          <div className="border-t border-[#E5E7EB] bg-[#F6F8F9]/40 px-4 py-2 text-center">
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="text-xs font-medium text-[#2A9D8F] hover:underline cursor-pointer"
            >
              {showAll
                ? 'Show less'
                : `Show all (${filteredPowers.length})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function NameMasterPage() {
  const [activeTab, setActiveTab] = useState<MasterTab>('FRAME');
  const [pageError, setPageError] = useState<string | null>(null);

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

  const powersQuery = useQuery({
    queryKey: masterQueryKeys.powers(),
    queryFn: () => fetchMasterPowers(),
  });

  const counts = framesQuery.data?.counts ??
    lensesQuery.data?.counts ?? {
      activeFrames: framesQuery.data?.items.length ?? 0,
      activeLenses: lensesQuery.data?.items.length ?? 0,
      finishedFrames: 0,
      finishedLenses: 0,
    };

  const tabs: Array<{
    id: MasterTab;
    label: string;
    count: number;
    icon: typeof Glasses;
  }> = [
    {
      id: 'FRAME',
      label: 'Frames',
      count: counts.activeFrames,
      icon: Glasses,
    },
    {
      id: 'LENS',
      label: 'Lenses',
      count: counts.activeLenses,
      icon: Eye,
    },
    {
      id: 'COLOR',
      label: 'Colors',
      count: colorsQuery.data?.length ?? 0,
      icon: Palette,
    },
    {
      id: 'POWER',
      label: 'Powers',
      count: powersQuery.data?.length ?? 0,
      icon: Layers,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Catalog &amp; Optional Stock
          </p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#111315]">
            Name Master
          </h1>
        </div>
        <p className="text-xs text-[#6B7280]">
          Optional quick-select lists for Frames, Lenses, Colors, and Powers.
        </p>
      </div>

      {pageError && (
        <Alert variant="blush">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{pageError}</span>
            <button
              type="button"
              onClick={() => setPageError(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 lg:w-52">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F6F8F9] p-1.5 sm:grid-cols-4 lg:grid-cols-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setPageError(null);
                    setActiveTab(tab.id);
                  }}
                  className={cn(
                    'flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                    isActive
                      ? 'bg-white text-[#111315] shadow-xs border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:bg-white/60 hover:text-[#111315] border border-transparent'
                  )}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon
                      className={cn(
                        'h-4 w-4',
                        isActive ? 'text-[#2A9D8F]' : 'text-[#9CA3AF]'
                      )}
                    />
                    {tab.label}
                  </span>
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 font-mono text-[11px]',
                      isActive
                        ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                        : 'bg-white text-[#6B7280]'
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          {activeTab === 'FRAME' && (
            <ItemsMasterWorkspace
              itemType="FRAME"
              activeItems={framesQuery.data?.items ?? []}
              countsLoading={framesQuery.isLoading}
              finishedCount={counts.finishedFrames}
              colors={colorsQuery.data ?? []}
              onError={setPageError}
            />
          )}

          {activeTab === 'LENS' && (
            <ItemsMasterWorkspace
              itemType="LENS"
              activeItems={lensesQuery.data?.items ?? []}
              countsLoading={lensesQuery.isLoading}
              finishedCount={counts.finishedLenses}
              colors={colorsQuery.data ?? []}
              onError={setPageError}
            />
          )}

          {activeTab === 'COLOR' && (
            <ColorsMasterWorkspace
              colors={colorsQuery.data ?? []}
              isLoading={colorsQuery.isLoading}
              onError={setPageError}
            />
          )}

          {activeTab === 'POWER' && (
            <PowersMasterWorkspace
              powers={powersQuery.data ?? []}
              isLoading={powersQuery.isLoading}
              onError={setPageError}
            />
          )}
        </section>
      </div>
    </div>
  );
}
