import { useEffect, useState } from 'react';

/** The QR code of this site's /install page. The library is only fetched once `ready`. */
export function InstallQr({ ready = true }: { ready?: boolean }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void import('qrcode')
      .then((q) => q.toString(`${window.location.origin}/install`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#121826', light: '#FFFFFF' } }))
      .then((s) => live && setSvg(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ready]);
  return <div role="img" aria-label="Mã QR mở trang cài Kaned trên điện thoại" dangerouslySetInnerHTML={{ __html: svg }} />;
}
