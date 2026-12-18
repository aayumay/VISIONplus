import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface ComboboxOption {
  id: string;
  label: string;
  value: string;
  companyName?: string | null;
  itemType?: string | null;
  price?: number | null;
  stockQty?: number | null;
  usageCount?: number;
  meta?: string | null;
  raw?: unknown;
}

interface SmartAlphabetComboboxProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectOption?: (option: ComboboxOption) => void;
  onClearSelection?: () => void;
  onEnterAdvance?: (direction: 1 | -1) => void;
  'data-rx-field'?: string;
  'data-counter-first-item'?: string;
  options: ComboboxOption[];
  placeholder?: string;
  disabled?: boolean;
  isLoading?: boolean;
  className?: string;
  inputClassName?: string;
  dropdownClassName?: string;
  allowQuickAdd?: boolean;
  onQuickAdd?: (text: string) => Promise<ComboboxOption | void>;
  initialLimit?: number;
  emptyMessage?: string;
  compact?: boolean;
  sortAlphabetically?: boolean;
  portal?: boolean;
}

export function SmartAlphabetCombobox({
  id,
  value,
  onChange,
  onSelectOption,
  onClearSelection,
  onEnterAdvance,
  'data-rx-field': dataRxField,
  'data-counter-first-item': dataCounterFirstItem,
  options,
  placeholder = 'Select or type...',
  disabled = false,
  isLoading = false,
  className,
  inputClassName,
  dropdownClassName,
  allowQuickAdd = false,
  onQuickAdd,
  initialLimit = 5,
  emptyMessage = 'No matching items',
  compact = false,
  sortAlphabetically = true,
  portal = false,
}: SmartAlphabetComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [quickAdding, setQuickAdding] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [portalStyle, setPortalStyle] = useState<CSSProperties | null>(null);

  const updatePortalPosition = useCallback(() => {
    if (!portal || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    const minW = compact ? Math.max(rect.width, 176) : Math.max(rect.width, 240);
    const width = Math.min(minW, Math.max(180, vw - 24));
    const left = Math.max(12, Math.min(rect.left, vw - width - 12));
    const spaceBelow = vh - rect.bottom;
    const openUpward = spaceBelow < 220 && rect.top > 240;

    setPortalStyle(
      openUpward
        ? {
            position: 'fixed',
            bottom: vh - rect.top + 4,
            left,
            width,
          }
        : {
            position: 'fixed',
            top: rect.bottom + 4,
            left,
            width,
          }
    );
  }, [compact, portal]);

  useEffect(() => {
    if (!portal || !open || disabled) {
      setPortalStyle(null);
      return;
    }

    updatePortalPosition();
    window.addEventListener('scroll', updatePortalPosition, true);
    window.addEventListener('resize', updatePortalPosition);
    return () => {
      window.removeEventListener('scroll', updatePortalPosition, true);
      window.removeEventListener('resize', updatePortalPosition);
    };
  }, [disabled, open, portal, updatePortalPosition]);

  useEffect(() => {
    const handleOutsideMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const inContainer = containerRef.current?.contains(target);
      const inList = listRef.current?.contains(target);
      if (!inContainer && !inList) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };

    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () =>
      document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, []);

  const trimmedQuery = value.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const { primaryMatches, secondaryMatches, hasMoreToExpand, showQuickAdd } =
    useMemo(() => {
      if (!normalizedQuery) {
        const sliced = showAll ? options : options.slice(0, initialLimit);
        return {
          primaryMatches: sliced,
          secondaryMatches: [] as ComboboxOption[],
          hasMoreToExpand: !showAll && options.length > initialLimit,
          showQuickAdd: false,
        };
      }

      const starts: ComboboxOption[] = [];
      const contains: ComboboxOption[] = [];

      for (const option of options) {
        const labelLower = option.label.toLowerCase();
        const valueLower = option.value.toLowerCase();
        const companyLower = option.companyName?.toLowerCase() ?? '';
        const metaLower = option.meta?.toLowerCase() ?? '';

        if (
          labelLower.startsWith(normalizedQuery) ||
          valueLower.startsWith(normalizedQuery) ||
          companyLower.startsWith(normalizedQuery)
        ) {
          starts.push(option);
        } else if (
          labelLower.includes(normalizedQuery) ||
          valueLower.includes(normalizedQuery) ||
          companyLower.includes(normalizedQuery) ||
          metaLower.includes(normalizedQuery)
        ) {
          contains.push(option);
        }
      }

      if (sortAlphabetically) {
        starts.sort((a, b) =>
          a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
        );
        contains.sort((a, b) =>
          a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
        );
      }

      const exactMatchExists = options.some(
        (opt) =>
          opt.label.toLowerCase() === normalizedQuery ||
          opt.value.toLowerCase() === normalizedQuery
      );

      return {
        primaryMatches: starts,
        secondaryMatches: contains,
        hasMoreToExpand: false,
        showQuickAdd: Boolean(
          allowQuickAdd && onQuickAdd && trimmedQuery.length > 0 && !exactMatchExists
        ),
      };
    }, [
      allowQuickAdd,
      initialLimit,
      normalizedQuery,
      onQuickAdd,
      options,
      showAll,
      sortAlphabetically,
      trimmedQuery.length,
    ]);

  const flatItems = useMemo(
    () => [...primaryMatches, ...secondaryMatches],
    [primaryMatches, secondaryMatches]
  );

  const totalNavigable = flatItems.length + (showQuickAdd ? 1 : 0);

  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const target = listRef.current.querySelector<HTMLElement>(
      `[data-combo-index="${activeIndex}"]`
    );
    target?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const closeDropdown = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
    setShowAll(false);
  }, []);

  const commitOption = (option: ComboboxOption) => {
    setQuickAddError(null);
    onChange(option.value);
    onSelectOption?.(option);
    closeDropdown();
  };

  const handleOptionClick = (option: ComboboxOption) => {
    commitOption(option);
    if (onEnterAdvance) {
      requestAnimationFrame(() => {
        onEnterAdvance(1);
      });
    }
  };

  const handleQuickAdd = async (shouldAdvance = false) => {
    if (!onQuickAdd || !trimmedQuery || quickAdding) return;
    setQuickAdding(true);
    setQuickAddError(null);
    try {
      const created = await onQuickAdd(trimmedQuery);
      if (created) {
        onChange(created.value);
        onSelectOption?.(created);
      } else {
        onChange(trimmedQuery);
      }
      closeDropdown();
      if (shouldAdvance && onEnterAdvance) {
        requestAnimationFrame(() => {
          onEnterAdvance(1);
        });
      }
    } catch (err) {
      setQuickAddError(
        err instanceof Error ? err.message : 'Unable to save to Master'
      );
    } finally {
      setQuickAdding(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(totalNavigable > 0 ? 0 : -1);
        return;
      }
      if (totalNavigable > 0) {
        setActiveIndex((prev) => (prev + 1) % totalNavigable);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(totalNavigable > 0 ? totalNavigable - 1 : -1);
        return;
      }
      if (totalNavigable > 0) {
        setActiveIndex((prev) =>
          prev <= 0 ? totalNavigable - 1 : prev - 1
        );
      }
      return;
    }

    if (event.key === 'Enter') {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.shiftKey) {
        if (!onEnterAdvance) return;
        event.preventDefault();
        closeDropdown();
        onEnterAdvance(-1);
        return;
      }

      if (!open && !onEnterAdvance) {
        return;
      }

      event.preventDefault();

      if (open) {
        const highlightedOption =
          activeIndex >= 0 && activeIndex < flatItems.length
            ? flatItems[activeIndex]
            : undefined;
        if (highlightedOption) {
          commitOption(highlightedOption);
          onEnterAdvance?.(1);
          return;
        }
        if (showQuickAdd && activeIndex === flatItems.length) {
          void handleQuickAdd(Boolean(onEnterAdvance));
          return;
        }
      }

      closeDropdown();
      onEnterAdvance?.(1);
      return;
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeDropdown();
      return;
    }

    if (event.key === 'Tab') {
      closeDropdown();
    }
  };

  const renderOptionRow = (option: ComboboxOption, index: number) => {
    const isActive = index === activeIndex;
    const isLowStock =
      option.stockQty !== null &&
      option.stockQty !== undefined &&
      option.stockQty <= 2;

    return (
      <button
        key={option.id}
        type="button"
        data-combo-index={index}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleOptionClick(option)}
        className={cn(
          'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer',
          isActive
            ? 'bg-[#E6F6F4] text-[#111315]'
            : 'bg-white text-[#111315] hover:bg-[#F6F8F9]'
        )}
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="truncate font-medium text-[#111315]">
            {option.label}
          </span>
          {option.companyName && (
            <span className="shrink-0 rounded border border-[#E5E7EB] bg-[#F6F8F9] px-1.5 py-0.5 text-[10px] font-medium text-[#6B7280]">
              {option.companyName}
            </span>
          )}
          {option.itemType && (
            <span className="shrink-0 rounded border border-[#2A9D8F]/20 bg-[#E6F6F4]/70 px-1.5 py-0.5 text-[10px] font-medium text-[#2A9D8F]">
              {option.itemType}
            </span>
          )}
          {option.meta && (
            <span className="shrink-0 text-[10px] text-[#9CA3AF]">
              {option.meta}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {option.price !== null && option.price !== undefined && (
            <span className="font-mono text-[11px] font-medium text-[#111315]">
              ₹{option.price}
            </span>
          )}
          {option.stockQty !== null && option.stockQty !== undefined && (
            <span
              className={cn(
                'rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium',
                isLowStock
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-[#E5E7EB] bg-[#F6F8F9] text-[#6B7280]'
              )}
            >
              Qty: {option.stockQty}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div className="relative">
        <Input
          ref={inputRef}
          id={id}
          data-rx-field={dataRxField}
          data-counter-first-item={dataCounterFirstItem}
          value={value}
          disabled={disabled}
          autoComplete="off"
          placeholder={placeholder}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
              setActiveIndex(-1);
            }
          }}
          onBlur={(e) => {
            const nextTarget = e.relatedTarget as Node | null;
            if (
              nextTarget &&
              (containerRef.current?.contains(nextTarget) ||
                listRef.current?.contains(nextTarget))
            ) {
              return;
            }
            setOpen(false);
            setActiveIndex(-1);
          }}
          onClick={() => {
            if (!disabled && !open) {
              setOpen(true);
            }
          }}
          onChange={(e) => {
            const nextVal = e.target.value;
            onChange(nextVal);
            if (!nextVal.trim()) {
              setShowAll(false);
            }
            setOpen(true);
            setActiveIndex(-1);
            setQuickAddError(null);
          }}
          onKeyDown={handleKeyDown}
          className={cn(compact ? 'pr-2' : 'pr-8', inputClassName)}
        />

        {!compact && (
          <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
            {value && !disabled ? (
              <button
                type="button"
                tabIndex={-1}
                aria-label="Clear selection"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange('');
                  onClearSelection?.();
                  setShowAll(false);
                  setActiveIndex(-1);
                  setOpen(true);
                  inputRef.current?.focus();
                }}
                className="rounded p-1 text-[#9CA3AF] hover:bg-[#F6F8F9] hover:text-[#111315] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                tabIndex={-1}
                disabled={disabled}
                aria-label="Toggle suggestions"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (disabled) return;
                  setOpen((prev) => !prev);
                  inputRef.current?.focus();
                }}
                className="rounded p-1 text-[#9CA3AF] hover:text-[#111315] cursor-pointer"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {open && !disabled && (() => {
        const dropdownContent = (
          <div
            ref={listRef}
            onMouseDown={(e) => e.preventDefault()}
            style={portal ? portalStyle ?? undefined : undefined}
            className={cn(
              portal
                ? 'z-50 max-h-64 overflow-y-auto rounded-lg border border-[#E5E7EB] bg-white shadow-md'
                : 'absolute left-0 top-full z-50 mt-1 max-h-64 w-full min-w-[220px] overflow-y-auto rounded-lg border border-[#E5E7EB] bg-white shadow-md',
              !portal && dropdownClassName
            )}
          >
            {isLoading ? (
              <div className="px-3 py-2.5 text-xs text-[#6B7280]">Loading...</div>
            ) : flatItems.length === 0 && !showQuickAdd ? (
              <div className="px-3 py-2.5 text-xs text-[#9CA3AF]">
                {emptyMessage}
              </div>
            ) : (
              <div>
                {primaryMatches.map((option, idx) => renderOptionRow(option, idx))}

                {secondaryMatches.length > 0 && (
                  <>
                    <div className="border-t border-[#E5E7EB] bg-[#F6F8F9]/80 px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                      Other matches
                    </div>
                    {secondaryMatches.map((option, idx) =>
                      renderOptionRow(option, primaryMatches.length + idx)
                    )}
                  </>
                )}

                {hasMoreToExpand && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowAll(true)}
                    className="flex w-full items-center justify-center border-t border-[#E5E7EB] bg-[#F6F8F9]/60 px-3 py-1.5 text-[11px] font-medium text-[#2A9D8F] hover:bg-[#E6F6F4]/50 cursor-pointer"
                  >
                    Show all ({options.length})
                  </button>
                )}

                {showQuickAdd && (
                  <button
                    type="button"
                    data-combo-index={flatItems.length}
                    disabled={quickAdding}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void handleQuickAdd(Boolean(onEnterAdvance))}
                    className={cn(
                      'flex w-full items-center gap-1.5 border-t border-[#E5E7EB] px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                      activeIndex === flatItems.length
                        ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                        : 'bg-[#F6F8F9]/50 text-[#2A9D8F] hover:bg-[#E6F6F4]/60'
                    )}
                  >
                    <span className="truncate">
                      {quickAdding
                        ? `Saving "${trimmedQuery}"...`
                        : `+ Save "${trimmedQuery}" to Master`}
                    </span>
                  </button>
                )}

                {quickAddError && (
                  <div className="border-t border-[#9F1239]/20 bg-[#FCE7EA] px-3 py-1.5 text-[11px] text-[#9F1239]">
                    {quickAddError}
                  </div>
                )}
              </div>
            )}
          </div>
        );

        if (portal) {
          if (!portalStyle || typeof document === 'undefined') return null;
          return createPortal(dropdownContent, document.body);
        }

        return dropdownContent;
      })()}
    </div>
  );
}
