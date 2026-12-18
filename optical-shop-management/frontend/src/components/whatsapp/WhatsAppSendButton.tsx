import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  FileText,
  Loader2,
  MessageCircle,
  Phone,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import {
  formatWhatsAppPhone,
  openWhatsAppChat,
  shareExistingPdfFile,
  shareOrDownloadCardPdf,
} from '@/lib/whatsapp';
import { cn } from '@/lib/utils';

interface WhatsAppSendButtonProps {
  mode: 'invoice' | 'prescription';
  defaultPhone?: string | null;
  recipientLabel?: string;
  buildText: () => string | Promise<string>;
  getPdfElement?: () => HTMLElement | null | Promise<HTMLElement | null>;
  pdfCaption?: string;
  fileBaseName: string;
  compact?: boolean;
  label?: string;
  disabled?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

export function WhatsAppSendButton({
  mode,
  defaultPhone,
  recipientLabel,
  buildText,
  getPdfElement,
  pdfCaption,
  fileBaseName,
  compact = false,
  label,
  disabled = false,
  align = 'right',
  className,
}: WhatsAppSendButtonProps) {
  const { showToast } = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const customInputRef = useRef<HTMLInputElement>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [customInputOpen, setCustomInputOpen] = useState(false);
  const [customPhone, setCustomPhone] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [cachedPdfFile, setCachedPdfFile] = useState<File | null>(null);
  const [pendingSharePhone, setPendingSharePhone] = useState<string | null>(null);
  const [usePortal, setUsePortal] = useState(true);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
  }>({ top: 0, left: 0 });

  const validDefaultPhone = formatWhatsAppPhone(defaultPhone);
  const primaryLabel = label ?? (mode === 'invoice' ? 'Send Bill' : 'Send Rx');
  const resolvedPdfCaption =
    pdfCaption ??
    `${mode === 'invoice' ? 'Invoice' : 'Eye Prescription'} ${fileBaseName}`;

  const updatePopoverPosition = () => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const insideDialog = Boolean(anchor.closest('[role="dialog"]'));
    setUsePortal(!insideDialog);
    if (insideDialog) return;

    const rect = anchor.getBoundingClientRect();
    const popoverWidth = 264;
    const approxHeight = 220;
    const margin = 8;

    let left = align === 'right' ? rect.right - popoverWidth : rect.left;
    left = Math.max(
      margin,
      Math.min(left, window.innerWidth - popoverWidth - margin)
    );

    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= approxHeight + margin || rect.top < approxHeight
        ? rect.bottom + 6
        : Math.max(margin, rect.top - approxHeight - 6);

    setCoords({ top, left });
  };

  useEffect(() => {
    if (!menuOpen) return;

    updatePopoverPosition();

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    const handleViewportChange = () => {
      setMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (menuOpen && customInputOpen) {
      window.setTimeout(() => customInputRef.current?.focus(), 0);
    }
  }, [menuOpen, customInputOpen]);

  const sendTextToPhone = async (targetPhone: string) => {
    setBusy(true);
    try {
      const maybeText = buildText();
      const text =
        typeof maybeText === 'string' ? maybeText : await maybeText;
      const win = openWhatsAppChat(targetPhone, text);
      if (!win && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text).catch(() => undefined);
        showToast(
          'Popup blocked — message copied. Open WhatsApp and paste to send.'
        );
      }
      setMenuOpen(false);
      setCustomError(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to prepare WhatsApp message.';
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePdfAction = async (targetPhone?: string | null) => {
    if (!getPdfElement) return;
    setBusy(true);
    setPdfBusy(true);
    setCachedPdfFile(null);
    try {
      const maybeEl = getPdfElement();
      const element =
        maybeEl instanceof Promise ? await maybeEl : maybeEl;
      if (!element) {
        showToast('Preview not ready for PDF export.', 'error');
        return;
      }
      const result = await shareOrDownloadCardPdf(
        element,
        fileBaseName,
        targetPhone,
        resolvedPdfCaption
      );
      if (result.status === 'shared' || result.status === 'cancelled') {
        setCachedPdfFile(null);
        setMenuOpen(false);
        setCustomError(null);
        return;
      }
      if (result.status === 'gesture_expired') {
        setCachedPdfFile(result.file);
        setPendingSharePhone(targetPhone ?? null);
        setCustomError(null);
        return;
      }
      showToast(
        `${result.file.name} downloaded — this browser does not support direct Share Panel; drag the PDF into WhatsApp.`
      );
      setMenuOpen(false);
      setCustomError(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to generate PDF for WhatsApp.';
      showToast(msg, 'error');
    } finally {
      setPdfBusy(false);
      setBusy(false);
    }
  };

  const handlePrimaryClick = () => {
    if (disabled || busy) return;
    if (validDefaultPhone) {
      void sendTextToPhone(validDefaultPhone);
      return;
    }
    setCachedPdfFile(null);
    setCustomError(null);
    setCustomInputOpen(true);
    setMenuOpen(true);
  };

  const handleToggleMenu = () => {
    if (disabled || busy) return;
    if (!menuOpen) {
      setCachedPdfFile(null);
      setCustomError(null);
      setCustomInputOpen(!validDefaultPhone);
      setMenuOpen(true);
      return;
    }
    setMenuOpen(false);
  };

  const handleCustomSubmit = (sendMode: 'text' | 'pdf') => {
    const validCustom = formatWhatsAppPhone(customPhone);
    if (!validCustom) {
      setCustomError('Enter a valid 10-digit Indian WhatsApp number.');
      return;
    }
    setCustomError(null);
    if (sendMode === 'text') {
      void sendTextToPhone(validCustom);
      return;
    }
    void handlePdfAction(validCustom);
  };

  const menuContent = (
    <div
      ref={popoverRef}
      onClick={(e) => e.stopPropagation()}
      style={
        usePortal
          ? {
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: '264px',
            }
          : {
              position: 'absolute',
              top: 'calc(100% + 6px)',
              width: '264px',
              ...(align === 'right' ? { right: 0 } : { left: 0 }),
            }
      }
      className="no-print z-[80] rounded-xl border border-[#E5E7EB] bg-white p-2 text-left text-xs text-[#111315] shadow-lg print:hidden"
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-[#E5E7EB] px-1.5 pb-1.5">
        <span className="truncate font-semibold text-[#111315]">
          {recipientLabel ||
            (mode === 'invoice' ? 'Send Bill on WhatsApp' : 'Send Rx on WhatsApp')}
        </span>
        <button
          type="button"
          onClick={() => setMenuOpen(false)}
          className="rounded p-0.5 text-[#9CA3AF] hover:bg-[#F6F8F9] hover:text-[#111315] cursor-pointer"
          aria-label="Close WhatsApp menu"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-1">
        {cachedPdfFile && (
          <Button
            type="button"
            size="sm"
            variant="teal"
            onClick={() => {
              const fileToShare = cachedPdfFile;
              const fallbackPhone = pendingSharePhone;
              void shareExistingPdfFile(fileToShare, fileBaseName).then(
                (status) => {
                  setCachedPdfFile(null);
                  if (status === 'unsupported') {
                    const validFallback = formatWhatsAppPhone(fallbackPhone);
                    if (validFallback) {
                      openWhatsAppChat(validFallback, resolvedPdfCaption);
                    }
                    showToast(
                      `${fileToShare.name} downloaded — this browser does not support direct Share Panel; drag the PDF into WhatsApp.`
                    );
                  }
                  setMenuOpen(false);
                }
              );
            }}
            className="h-8 w-full gap-1.5 text-xs"
          >
            <Share2 className="h-3.5 w-3.5" />
            Open Share Panel Now
          </Button>
        )}

        {validDefaultPhone && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendTextToPhone(validDefaultPhone)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-[#111315] transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
            <div className="min-w-0 flex-1">
              <div className="truncate">Send Text to Customer</div>
              <div className="truncate font-mono text-[10px] text-[#6B7280]">
                +{validDefaultPhone.slice(0, 2)} {validDefaultPhone.slice(2)}
              </div>
            </div>
          </button>
        )}

        {getPdfElement && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePdfAction(validDefaultPhone)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-[#111315] transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D] disabled:opacity-50 cursor-pointer"
          >
            {pdfBusy ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#2A9D8F]" />
            ) : (
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#2A9D8F]" />
            )}
            <span>{pdfBusy ? 'Generating PDF...' : 'Share / Send PDF'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setCustomError(null);
            setCustomInputOpen((prev) => !prev);
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-[#6B7280] transition-colors hover:bg-[#F8FAFC] hover:text-[#111315] cursor-pointer"
        >
          <Phone className="h-3.5 w-3.5 shrink-0" />
          <span>Send to Another Number...</span>
        </button>
      </div>

      {customInputOpen && (
        <div className="mt-2 space-y-2 border-t border-[#E5E7EB] pt-2">
          <label className="block text-[11px] font-medium text-[#6B7280]">
            Enter WhatsApp mobile number
          </label>
          <Input
            ref={customInputRef}
            type="tel"
            inputMode="tel"
            value={customPhone}
            onChange={(e) => {
              setCustomPhone(e.target.value);
              if (customError) setCustomError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleCustomSubmit('text');
              }
            }}
            placeholder="e.g. 9876543210"
            className="h-8 font-mono text-xs"
          />
          {customError && (
            <p className="text-[11px] text-[#9F1239]">{customError}</p>
          )}
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="teal"
              disabled={busy}
              onClick={() => handleCustomSubmit('text')}
              className="h-7 flex-1 gap-1 px-2 text-[11px]"
            >
              <Send className="h-3 w-3" />
              Send
            </Button>
            {getPdfElement && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => handleCustomSubmit('pdf')}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                {pdfBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <FileText className="h-3 w-3" />
                )}
                PDF
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'no-print relative inline-flex shrink-0 items-center print:hidden',
        className
      )}
    >
      <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white shadow-2xs">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={handlePrimaryClick}
          title={
            validDefaultPhone
              ? `${primaryLabel} (+${validDefaultPhone})`
              : `${primaryLabel} (enter WhatsApp number)`
          }
          className={cn(
            'inline-flex items-center gap-1.5 rounded-l-lg font-medium text-[#15803D] transition-colors hover:bg-[#F0FDF4] disabled:pointer-events-none disabled:opacity-45 cursor-pointer',
            compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
          )}
        >
          {pdfBusy ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          ) : (
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          {(!compact || label) && (
            <span className="whitespace-nowrap">{primaryLabel}</span>
          )}
        </button>

        <button
          type="button"
          disabled={disabled || busy}
          onClick={handleToggleMenu}
          aria-label="WhatsApp options"
          aria-expanded={menuOpen}
          className={cn(
            'inline-flex items-center justify-center rounded-r-lg border-l border-[#E5E7EB] text-[#6B7280] transition-colors hover:bg-[#F6F8F9] hover:text-[#111315] disabled:pointer-events-none disabled:opacity-45 cursor-pointer',
            compact ? 'h-7 w-5' : 'h-8 w-6'
          )}
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>

      {menuOpen &&
        (usePortal ? createPortal(menuContent, document.body) : menuContent)}
    </div>
  );
}
