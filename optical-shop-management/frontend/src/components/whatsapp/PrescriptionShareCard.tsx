import type { RefObject } from 'react';
import {
  formatDateDDMMYYYY,
  prescriptionToShareable,
  resolveShopAddress,
  resolveShopPhones,
  type ShareablePrescription,
  type WhatsAppShopInfo,
} from '@/lib/whatsapp';
import type { Prescription } from '@/types/api';

interface PrescriptionShareCardProps {
  rx: Prescription | ShareablePrescription | null;
  customer: {
    name: string;
    phone?: string | null;
    customerCode?: string | null;
  };
  shopInfo?: WhatsAppShopInfo | null;
  cardRef?: RefObject<HTMLDivElement | null>;
}

function isShareableRx(
  rx: Prescription | ShareablePrescription
): rx is ShareablePrescription {
  return 'odDv' in rx;
}

export function PrescriptionShareCard({
  rx,
  customer,
  shopInfo,
  cardRef,
}: PrescriptionShareCardProps) {
  if (!rx) return null;

  const data = isShareableRx(rx) ? rx : prescriptionToShareable(rx);
  const shopName = (shopInfo?.shopName || 'VISION + OPTICIAN')
    .trim()
    .toUpperCase();
  const watermarkLabel = (
    shopInfo?.watermarkText?.trim() ||
    shopName ||
    'VISION + OPTICIAN'
  ).toUpperCase();
  const shopAddress = resolveShopAddress(shopInfo);
  const shopPhones = resolveShopPhones(shopInfo);
  const formattedDate = formatDateDDMMYYYY(data.prescriptionDate);

  const cellStyle = {
    border: '1px solid #cbd5e1',
    padding: '6px 8px',
    textAlign: 'center' as const,
    fontSize: '10.5pt',
  };

  const headStyle = {
    border: '1px solid #cbd5e1',
    backgroundColor: 'rgba(248, 250, 252, 0.65)',
    padding: '5px 8px',
    textAlign: 'center' as const,
    fontSize: '9pt',
    fontWeight: 700,
  };

  return (
    <div
      aria-hidden="true"
      className="no-print print:hidden"
      style={{
        position: 'fixed',
        left: '-9999px',
        top: 0,
        pointerEvents: 'none',
        zIndex: -1,
      }}
    >
      <div
        ref={cardRef}
        style={{
          position: 'relative',
          overflow: 'hidden',
          width: '680px',
          backgroundColor: '#ffffff',
          color: '#000000',
          border: '1.5px solid #000000',
          borderRadius: 0,
          boxSizing: 'border-box',
          fontFamily: '"Times New Roman", Times, Georgia, serif',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none select-none"
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%) rotate(-24deg)',
            zIndex: 0,
            fontFamily: '"Times New Roman", Times, Georgia, serif',
            fontWeight: 700,
            fontSize: '34pt',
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
            position: 'relative',
            zIndex: 1,
            borderBottom: '1.5px solid #000000',
            padding: '10px 14px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontSize: '18pt',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '-0.01em',
                lineHeight: 1.15,
              }}
            >
              {shopName}
            </div>
            {shopAddress && (
              <div style={{ marginTop: '3px', fontSize: '9.5pt', fontWeight: 700 }}>
                {shopAddress}
              </div>
            )}
            {shopPhones && (
              <div style={{ marginTop: '2px', fontSize: '9.5pt', fontWeight: 700 }}>
                Mobile : {shopPhones}
              </div>
            )}
          </div>

          <div
            style={{
              border: '1px solid #000000',
              padding: '4px 10px',
              fontSize: '9pt',
              fontWeight: 700,
              letterSpacing: '0.06em',
              whiteSpace: 'nowrap',
            }}
          >
            EYE PRESCRIPTION
          </div>
        </div>

        <div
          style={{
            position: 'relative',
            zIndex: 1,
            borderBottom: '1px solid #cbd5e1',
            padding: '8px 14px',
            display: 'flex',
            justifyContent: 'space-between',
            gap: '16px',
            fontSize: '10pt',
            lineHeight: 1.4,
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '78px 10px 1fr',
              flex: 1,
            }}
          >
            <span style={{ fontWeight: 700 }}>Name</span>
            <span style={{ fontWeight: 700 }}>:</span>
            <span style={{ fontWeight: 700, textTransform: 'uppercase' }}>
              {customer.name}
            </span>

            <span style={{ fontWeight: 700 }}>Mobile No.</span>
            <span style={{ fontWeight: 700 }}>:</span>
            <span style={{ fontWeight: 700 }}>{customer.phone || '—'}</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '74px 10px auto',
              minWidth: '190px',
            }}
          >
            {data.prescriptionCode && (
              <>
                <span style={{ fontWeight: 700 }}>Rx No.</span>
                <span style={{ fontWeight: 700 }}>:</span>
                <span style={{ fontWeight: 700 }}>{data.prescriptionCode}</span>
              </>
            )}

            {formattedDate && (
              <>
                <span style={{ fontWeight: 700 }}>Date</span>
                <span style={{ fontWeight: 700 }}>:</span>
                <span style={{ fontWeight: 700 }}>{formattedDate}</span>
              </>
            )}

            {data.rxType && (
              <>
                <span style={{ fontWeight: 700 }}>Rx Type</span>
                <span style={{ fontWeight: 700 }}>:</span>
                <span style={{ fontWeight: 700 }}>{data.rxType}</span>
              </>
            )}
          </div>
        </div>

        <div
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '12px',
            padding: '12px 14px',
          }}
        >
          <div>
            <div
              style={{
                border: '1px solid #cbd5e1',
                borderBottom: 'none',
                backgroundColor: 'rgba(241, 245, 249, 0.7)',
                padding: '5px 8px',
                fontSize: '9.5pt',
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              Right Eye (RE / OD)
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...headStyle, width: '14%' }} />
                  <th style={headStyle}>SPH</th>
                  <th style={headStyle}>CYL</th>
                  <th style={headStyle}>AXIS</th>
                  <th style={headStyle}>VA</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ ...headStyle, textAlign: 'center' }}>DV</td>
                  <td style={{ ...cellStyle, fontWeight: 700 }}>
                    {data.odDv.sph || '—'}
                  </td>
                  <td style={cellStyle}>{data.odDv.cyl || '—'}</td>
                  <td style={cellStyle}>
                    {data.odDv.axis ? `${data.odDv.axis}°` : '—'}
                  </td>
                  <td style={cellStyle}>{data.odDv.va || '—'}</td>
                </tr>
                <tr>
                  <td style={{ ...headStyle, textAlign: 'center' }}>NV</td>
                  <td style={{ ...cellStyle, fontWeight: 700 }}>
                    {data.odNv.sph || '—'}
                  </td>
                  <td style={cellStyle}>{data.odNv.cyl || '—'}</td>
                  <td style={cellStyle}>
                    {data.odNv.axis ? `${data.odNv.axis}°` : '—'}
                  </td>
                  <td style={cellStyle}>{data.odNv.va || '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <div
              style={{
                border: '1px solid #cbd5e1',
                borderBottom: 'none',
                backgroundColor: 'rgba(241, 245, 249, 0.7)',
                padding: '5px 8px',
                fontSize: '9.5pt',
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              Left Eye (LE / OS)
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...headStyle, width: '14%' }} />
                  <th style={headStyle}>SPH</th>
                  <th style={headStyle}>CYL</th>
                  <th style={headStyle}>AXIS</th>
                  <th style={headStyle}>VA</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ ...headStyle, textAlign: 'center' }}>DV</td>
                  <td style={{ ...cellStyle, fontWeight: 700 }}>
                    {data.osDv.sph || '—'}
                  </td>
                  <td style={cellStyle}>{data.osDv.cyl || '—'}</td>
                  <td style={cellStyle}>
                    {data.osDv.axis ? `${data.osDv.axis}°` : '—'}
                  </td>
                  <td style={cellStyle}>{data.osDv.va || '—'}</td>
                </tr>
                <tr>
                  <td style={{ ...headStyle, textAlign: 'center' }}>NV</td>
                  <td style={{ ...cellStyle, fontWeight: 700 }}>
                    {data.osNv.sph || '—'}
                  </td>
                  <td style={cellStyle}>{data.osNv.cyl || '—'}</td>
                  <td style={cellStyle}>
                    {data.osNv.axis ? `${data.osNv.axis}°` : '—'}
                  </td>
                  <td style={cellStyle}>{data.osNv.va || '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {(data.odAdd ||
          data.osAdd ||
          data.pd ||
          data.nearPd ||
          data.lensRecommendation ||
          data.notes) && (
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              borderTop: '1px solid #cbd5e1',
              padding: '8px 14px 10px 14px',
              fontSize: '9.5pt',
              lineHeight: 1.4,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
              {(data.odAdd || data.osAdd) && (
                <div>
                  <strong>ADD : </strong>
                  {[
                    data.odAdd ? `RE ${data.odAdd}` : '',
                    data.osAdd ? `LE ${data.osAdd}` : '',
                  ]
                    .filter(Boolean)
                    .join(' / ')}
                </div>
              )}
              {data.pd && (
                <div>
                  <strong>PD : </strong>
                  {data.pd} mm
                </div>
              )}
              {data.nearPd && (
                <div>
                  <strong>Near PD : </strong>
                  {data.nearPd} mm
                </div>
              )}
              {data.doctorName && (
                <div>
                  <strong>Optometrist / Doctor : </strong>
                  {data.doctorName}
                </div>
              )}
            </div>

            {data.lensRecommendation && (
              <div style={{ marginTop: '4px' }}>
                <strong>Lens : </strong>
                {data.lensRecommendation}
              </div>
            )}

            {data.notes && (
              <div style={{ marginTop: '4px' }}>
                <strong>Notes : </strong>
                {data.notes}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
