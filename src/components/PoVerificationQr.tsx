import React, { useMemo } from 'react';
import { buildQrSvgPath } from '../utils/poQrMatrix';

interface PoVerificationQrProps {
  payload: string;
  authCode: string;
  isApproved: boolean;
  sizePx?: number;
}

export const PoVerificationQr: React.FC<PoVerificationQrProps> = ({
  payload,
  authCode,
  isApproved,
  sizePx = 92,
}) => {
  const qrData = useMemo(() => buildQrSvgPath(payload), [payload]);
  const quietZone = 2;
  const viewSize = qrData.size + quietZone * 2;

  return (
    <div className="inline-flex flex-col items-center justify-center text-center select-none shrink-0">
      <div
        className="bg-white border border-black p-1 leading-none"
        title={isApproved ? `Original PO verification code ${authCode}` : 'Draft PO — pending approval'}
      >
        <svg
          width={sizePx}
          height={sizePx}
          viewBox={`0 0 ${viewSize} ${viewSize}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label={`Purchase Order QR verification ${authCode}`}
        >
          <rect width={viewSize} height={viewSize} fill="#ffffff" />
          <g transform={`translate(${quietZone}, ${quietZone})`}>
            <path d={qrData.path} fill="#000000" />
          </g>
        </svg>
      </div>
      {!isApproved && (
        <div className="mt-1 text-[7.5px] font-bold uppercase tracking-wider text-black leading-none">
          Draft — Unapproved
        </div>
      )}
      <div className="mt-1 font-mono text-[8.5px] text-slate-700 leading-none">
        {authCode}
      </div>
    </div>
  );
};
