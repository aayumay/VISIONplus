import type { CSSProperties } from 'react';
import type { Invoice } from '@/types/api';

const DEFAULT_SHOP_TERMS =
  '( Any Branded Glasses once ordered not cancel after 1 hour )';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function convertTwoDigits(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n] ?? '';
  const tenPart = TENS[Math.floor(n / 10)] ?? '';
  const onePart = ONES[n % 10] ?? '';
  return onePart ? `${tenPart} ${onePart}` : tenPart;
}

function convertBelowThousand(n: number): string {
  if (n === 0) return '';
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
  }
  if (rem > 0) {
    parts.push(convertTwoDigits(rem));
  }
  return parts.join(' ');
}

function convertIndianIntegerToWords(num: number): string {
  if (num <= 0) return 'Zero';
  const crores = Math.floor(num / 10_000_000);
  const lakhs = Math.floor((num % 10_000_000) / 100_000);
  const thousands = Math.floor((num % 100_000) / 1_000);
  const remainder = num % 1_000;

  const parts: string[] = [];
  if (crores > 0) {
    parts.push(`${convertIndianIntegerToWords(crores)} Crore`);
  }
  if (lakhs > 0) {
    parts.push(`${convertTwoDigits(lakhs)} Lakh`);
  }
  if (thousands > 0) {
    parts.push(`${convertTwoDigits(thousands)} Thousand`);
  }
  if (remainder > 0) {
    parts.push(convertBelowThousand(remainder));
  }
  return parts.join(' ').trim();
}

export function numberToIndianCurrencyWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Zero Only.';
  }
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);
  const rupeeWords = convertIndianIntegerToWords(rupees);
  if (paise > 0) {
    return `${rupeeWords} and ${convertTwoDigits(paise)} Paise Only.`;
  }
  return `${rupeeWords} Only.`;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function fmt2(n: number): string {
  return round2(n).toFixed(2);
}

function formatPct(n: number): string {
  const r = round2(n);
  if (r === 0) return '0';
  return Number.isInteger(r) ? String(r) : String(r);
}

function formatDDMMYYYY(rawDate: string | null | undefined): string {
  if (!rawDate) return '';
  const datePart = rawDate.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

const colWidths = [
  '4%',
  '24%',
  '7.5%',
  '5%',
  '8.5%',
  '7.5%',
  '9%',
  '5.5%',
  '7.5%',
  '5.5%',
  '7.5%',
  '8.5%',
] as const;

export function PrintableInvoiceSheet({ invoice }: { invoice: Invoice }) {
  const shop = invoice.shopSnapshot;
  const customer = invoice.customerSnapshot;
  const items = invoice.items ?? [];

  const gstinValue = shop.gstin?.trim() || 'No Need G.S.T.';
  const shopAddress =
    shop.address?.trim() ||
    [
      shop.addressLine1,
      shop.addressLine2,
      shop.city,
      shop.pincode ? `${shop.state} ${shop.pincode}` : shop.state,
    ]
      .filter(Boolean)
      .join(', ');
  const shopEmail = shop.email?.trim() || '';
  const shopPhone = [shop.phone, shop.alternatePhone]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' ');
  const rawTerms =
    shop.terms === undefined ? DEFAULT_SHOP_TERMS : (shop.terms ?? '');
  const shopTermsLines = rawTerms
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const watermarkLabel = (
    shop.watermarkText?.trim() ||
    shop.shopName ||
    'VISION + OPTICIAN'
  ).toUpperCase();
  const signatureLabel = (
    shop.signatureText?.trim() ||
    shop.shopName ||
    'VISION + OPTICIAN'
  ).toUpperCase();
  const customerAddress = [customer.address, customer.city, customer.pincode]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(', ');

  let totalQty = 0;
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;

  const computedRows = items.map((item) => {
    const qty = Number(item.quantity || 0);
    const price = Number(item.unitPrice || '0');
    const gstRate = Number(item.taxRate || '0');
    const gross = round2(qty * price);
    const storedDiscAmt = Number(item.discountAmount ?? item.discount ?? '0');
    const safeStoredDiscAmt = Math.min(
      gross,
      Math.max(0, Number.isFinite(storedDiscAmt) ? storedDiscAmt : 0)
    );
    const hasExplicitPct =
      item.discountPercent !== undefined && item.discountPercent !== null;
    const rawPct = hasExplicitPct
      ? Number(item.discountPercent)
      : gross > 0 && safeStoredDiscAmt > 0
        ? (safeStoredDiscAmt * 100) / gross
        : 0;
    const discPct = Math.min(
      100,
      Math.max(0, round2(Number.isFinite(rawPct) ? rawPct : 0))
    );
    const safeDisc =
      hasExplicitPct && discPct > 0 && safeStoredDiscAmt === 0
        ? round2((gross * discPct) / 100)
        : safeStoredDiscAmt;
    const taxable = round2(Math.max(0, gross - safeDisc));
    const halfPct = round2((Number.isFinite(gstRate) ? gstRate : 0) / 2);
    const cgstAmt = round2((taxable * halfPct) / 100);
    const sgstAmt = round2((taxable * halfPct) / 100);
    const amount = round2(taxable + cgstAmt + sgstAmt);

    totalQty += qty;
    totalTaxable = round2(totalTaxable + taxable);
    totalCgst = round2(totalCgst + cgstAmt);
    totalSgst = round2(totalSgst + sgstAmt);

    return {
      id: item.id,
      description: item.description,
      hsnSac: item.hsnSac ?? '',
      qty,
      price,
      discPct,
      taxable,
      cgstPct: halfPct,
      cgstAmt,
      sgstPct: halfPct,
      sgstAmt,
      amount,
    };
  });

  const grandTotal = round2(Number(invoice.totalAmount || '0'));
  const paidAmt = round2(Number(invoice.amountPaid || '0'));
  const dueAmt = round2(Number(invoice.balanceDue || '0'));
  const remarkText = invoice.remark ?? invoice.notes ?? '';
  const deliveryRaw = invoice.deliveryDate ?? invoice.dueDate ?? null;
  const deliveryFormatted = formatDDMMYYYY(deliveryRaw);

  const cellBorderRight = (idx: number): CSSProperties =>
    idx < 11 ? { borderRight: '1px solid #000000' } : {};

  const isCompactFit = computedRows.length <= 5 && shopTermsLines.length <= 3;

  return (
    <div
      className="optical-a4-portrait-sheet print-invoice-box"
      style={{
        position: 'relative',
        overflow: 'hidden',
        width: '200mm',
        minHeight: '138mm',
        height: isCompactFit ? '138mm' : 'auto',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#ffffff',
        color: '#000000',
        border: '1px solid #000000',
        borderRadius: 0,
        fontFamily: '"Times New Roman", Times, Georgia, serif',
      }}
    >
      <div
        aria-hidden="true"
        className="print-watermark pointer-events-none select-none"
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%) rotate(-26deg)',
          zIndex: 0,
          fontFamily: '"Times New Roman", Times, Georgia, serif',
          fontWeight: 700,
          fontSize: '38pt',
          letterSpacing: '0.08em',
          whiteSpace: 'nowrap',
          color: 'rgba(0, 0, 0, 0.08)',
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
      >
        {watermarkLabel}
      </div>
      <div
        style={{
          borderBottom: '1px solid #000000',
          padding: '3px 6px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            fontSize: '8.5pt',
            fontWeight: 700,
            lineHeight: 1.15,
          }}
        >
          <span>GSTIN</span>
          <span style={{ marginLeft: '12px' }}>{gstinValue}</span>
        </div>

        <div
          style={{
            textAlign: 'center',
            fontSize: '15.5pt',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '-0.015em',
            lineHeight: 1.12,
            marginTop: '1px',
          }}
        >
          {shop.shopName}
        </div>

        <div
          style={{
            textAlign: 'center',
            fontSize: '9.5pt',
            fontWeight: 700,
            lineHeight: 1.25,
            marginTop: '1px',
          }}
        >
          {shopAddress && (
            <div style={{ margin: '1px 0' }}>Address : {shopAddress}</div>
          )}
          {shopEmail && (
            <div style={{ margin: '1px 0' }}>Email : {shopEmail}</div>
          )}
          {shopPhone && (
            <div style={{ margin: '1px 0', whiteSpace: 'nowrap' }}>
              Mobile : {shopPhone}
            </div>
          )}
          {shopTermsLines.length > 0 && (
            <>
              <div style={{ margin: '1px 0' }}>
                Terms : {shopTermsLines[0]}
              </div>
              {shopTermsLines.slice(1).map((line, idx) => (
                <div key={idx} style={{ margin: '1px 0' }}>
                  {line}
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <div
        style={{
          borderBottom: '1px solid #000000',
          padding: '3px 6px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '12px',
          fontSize: '8.5pt',
          lineHeight: 1.25,
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '64px 8px 1fr',
            columnGap: '2px',
            flex: 1,
            minWidth: 0,
          }}
        >
          <span style={{ fontWeight: 700 }}>Name</span>
          <span style={{ fontWeight: 700 }}>:</span>
          <span style={{ fontWeight: 700, textTransform: 'uppercase' }}>
            {customer.name}
          </span>

          <span style={{ fontWeight: 700 }}>Mobile No.</span>
          <span style={{ fontWeight: 700 }}>:</span>
          <span style={{ fontWeight: 700 }}>{customer.phone}</span>

          <span style={{ fontWeight: 700 }}>Address</span>
          <span>:</span>
          <span>{customerAddress}</span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '64px 8px auto',
            columnGap: '2px',
            minWidth: '165px',
          }}
        >
          <span style={{ fontWeight: 700 }}>Invoice No</span>
          <span style={{ fontWeight: 700 }}>:</span>
          <span style={{ fontWeight: 700 }}>{invoice.invoiceNumber}</span>

          <span style={{ fontWeight: 700 }}>Date</span>
          <span style={{ fontWeight: 700 }}>:</span>
          <span style={{ fontWeight: 700 }}>
            {formatDDMMYYYY(invoice.invoiceDate)}
          </span>

          <span style={{ fontWeight: 700 }}>State</span>
          <span style={{ fontWeight: 700 }}>:</span>
          <span style={{ fontWeight: 700 }}>{shop.state}</span>
        </div>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <table
          style={{
            width: '100%',
            height: '100%',
            borderCollapse: 'collapse',
            tableLayout: 'fixed',
          }}
        >
          <colgroup>
            {colWidths.map((w, idx) => (
              <col key={idx} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr
              style={{
                fontSize: '8pt',
                fontWeight: 700,
                lineHeight: 1.15,
              }}
            >
              {[
                'SN',
                'Description of Goods',
                'HSN / SAC',
                'Qty.',
                'Price',
                'Dis. %',
                'Taxable',
                'CGST %',
                'CGST Amt',
                'SGST %',
                'SGST Amt',
                'Amount',
              ].map((label, idx) => (
                <th
                  key={label}
                  style={{
                    borderBottom: '1px solid #000000',
                    ...cellBorderRight(idx),
                    padding: '3px 2px',
                    textAlign: 'center',
                    verticalAlign: 'middle',
                    fontWeight: 700,
                  }}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {computedRows.map((row, idx) => (
              <tr
                key={row.id}
                style={{
                  fontSize: '8.5pt',
                  lineHeight: 1.2,
                }}
              >
                <td
                  style={{
                    ...cellBorderRight(0),
                    padding: '3px 2px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                    fontWeight: 700,
                  }}
                >
                  {idx + 1}
                </td>
                <td
                  style={{
                    ...cellBorderRight(1),
                    padding: '3px 4px',
                    textAlign: 'left',
                    verticalAlign: 'top',
                    whiteSpace: 'pre-line',
                    wordBreak: 'break-word',
                    fontWeight: 700,
                  }}
                >
                  {row.description}
                </td>
                <td
                  style={{
                    ...cellBorderRight(2),
                    padding: '3px 2px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                  }}
                >
                  {row.hsnSac}
                </td>
                <td
                  style={{
                    ...cellBorderRight(3),
                    padding: '3px 2px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                    fontWeight: 700,
                  }}
                >
                  {row.qty}
                </td>
                <td
                  style={{
                    ...cellBorderRight(4),
                    padding: '3px 3px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                  }}
                >
                  {fmt2(row.price)}
                </td>
                <td
                  style={{
                    ...cellBorderRight(5),
                    padding: '3px 2px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                  }}
                >
                  {formatPct(row.discPct)}
                </td>
                <td
                  style={{
                    ...cellBorderRight(6),
                    padding: '3px 3px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                  }}
                >
                  {fmt2(row.taxable)}
                </td>
                <td
                  style={{
                    ...cellBorderRight(7),
                    padding: '3px 2px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                  }}
                >
                  {formatPct(row.cgstPct)}
                </td>
                <td
                  style={{
                    ...cellBorderRight(8),
                    padding: '3px 3px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                  }}
                >
                  {fmt2(row.cgstAmt)}
                </td>
                <td
                  style={{
                    ...cellBorderRight(9),
                    padding: '3px 2px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                  }}
                >
                  {formatPct(row.sgstPct)}
                </td>
                <td
                  style={{
                    ...cellBorderRight(10),
                    padding: '3px 3px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                  }}
                >
                  {fmt2(row.sgstAmt)}
                </td>
                <td
                  style={{
                    padding: '3px 3px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                    fontWeight: 700,
                  }}
                >
                  {fmt2(row.amount)}
                </td>
              </tr>
            ))}

            <tr style={{ height: '100%' }}>
              {colWidths.map((_, idx) => (
                <td
                  key={idx}
                  style={{
                    ...cellBorderRight(idx),
                    padding: 0,
                  }}
                />
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div
        style={{
          borderTop: '1px solid #000000',
          display: 'flex',
          width: '100%',
        }}
      >
        <div
          style={{
            width: '35.5%',
            borderRight: '1px solid #000000',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              borderBottom: '1px solid #000000',
              padding: '4px 6px',
              fontSize: '8.5pt',
              fontWeight: 700,
              lineHeight: 1.2,
            }}
          >
            <div>Total Invoice Value (In Words)</div>
            <div style={{ marginTop: '1px' }}>
              {numberToIndianCurrencyWords(grandTotal)}
            </div>
          </div>

          <div
            style={{
              padding: '4px 6px',
              flex: 1,
              fontSize: '8.5pt',
              fontWeight: 700,
              lineHeight: 1.28,
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '78px 8px 1fr',
                rowGap: '2px',
              }}
            >
              <span>Remark</span>
              <span>:</span>
              <span style={{ fontWeight: 400 }}>{remarkText}</span>

              <span>Delivery Date</span>
              <span>:</span>
              <span>{deliveryFormatted}</span>
            </div>
          </div>
        </div>

        <div
          style={{
            width: '64.5%',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              borderBottom: '1px solid #000000',
              display: 'flex',
              width: '100%',
              fontSize: '8.5pt',
              fontWeight: 700,
              lineHeight: 1.15,
            }}
          >
            <div
              style={{
                width: '7.752%',
                borderRight: '1px solid #000000',
                padding: '3px 2px',
                textAlign: 'center',
                boxSizing: 'border-box',
              }}
            >
              {totalQty}
            </div>
            <div
              style={{
                width: '24.806%',
                borderRight: '1px solid #000000',
                padding: '3px 2px',
                boxSizing: 'border-box',
              }}
            />
            <div
              style={{
                width: '13.953%',
                borderRight: '1px solid #000000',
                padding: '3px 3px',
                textAlign: 'right',
                boxSizing: 'border-box',
              }}
            >
              {fmt2(totalTaxable)}
            </div>
            <div
              style={{
                width: '20.155%',
                borderRight: '1px solid #000000',
                padding: '3px 3px',
                textAlign: 'right',
                boxSizing: 'border-box',
              }}
            >
              {totalCgst === 0 ? '0' : fmt2(totalCgst)}
            </div>
            <div
              style={{
                width: '20.155%',
                borderRight: '1px solid #000000',
                padding: '3px 3px',
                textAlign: 'right',
                boxSizing: 'border-box',
              }}
            >
              {totalSgst === 0 ? '0' : fmt2(totalSgst)}
            </div>
            <div
              style={{
                width: '13.179%',
                padding: '3px 3px',
                textAlign: 'right',
                boxSizing: 'border-box',
              }}
            >
              {fmt2(grandTotal)}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              padding: '4px 8px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div
              style={{
                alignSelf: 'flex-end',
                fontSize: '9pt',
                fontWeight: 700,
                lineHeight: 1.35,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '66px 72px',
                  columnGap: '6px',
                }}
              >
                <span style={{ textAlign: 'left' }}>Paid Amt :</span>
                <span style={{ textAlign: 'right' }}>{fmt2(paidAmt)}</span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '66px 72px',
                  columnGap: '6px',
                }}
              >
                <span style={{ textAlign: 'left' }}>Due Amt :</span>
                <span style={{ textAlign: 'right' }}>{fmt2(dueAmt)}</span>
              </div>
            </div>

            <div
              style={{
                paddingTop: '10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                fontSize: '8.5pt',
                fontWeight: 700,
              }}
            >
              <span style={{ marginLeft: '24%' }}>For,</span>
              <span style={{ textTransform: 'uppercase' }}>
                {signatureLabel}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
