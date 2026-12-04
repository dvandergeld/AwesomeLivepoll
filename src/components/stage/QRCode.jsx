import { useEffect, useState } from 'react';
import QR from 'qrcode';

export default function QRCode({ value, dark = '#111111', light = '#FFFFFF', className, alt = 'QR-code' }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    QR.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark, light } })
      .then((svg) => { if (alive) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); })
      .catch(() => {});
    return () => { alive = false; };
  }, [value, dark, light]);
  return src ? <img className={className} src={src} alt={alt} draggable={false} /> : <div className={className} />;
}
