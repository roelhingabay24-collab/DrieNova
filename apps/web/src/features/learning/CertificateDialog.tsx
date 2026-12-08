import { Award, Check, Copy, Download, FileCode2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';

function fnv1a(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const partA = h1.toString(36).toUpperCase().padStart(4, '0').slice(0, 4);
  const partB = h2.toString(36).toUpperCase().padStart(4, '0').slice(0, 4);
  return `DN-CERT-${partA}-${partB}`;
}

/** Deterministic verification code for a learner's completed course. */
export function certificateId(userId: string, courseId: string): string {
  return fnv1a(`${userId}:${courseId}`);
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export interface CertificateData {
  recipientName: string;
  courseTitle: string;
  issuedDate: string;
  verificationId: string;
}

/** Generates a crisp, self-contained vector SVG certificate suitable for direct download or PNG rasterization. */
export function buildCertificateSvg({ recipientName, courseTitle, issuedDate, verificationId }: CertificateData): string {
  const safeName = escapeXml(recipientName.trim() || 'DrieNova Member');
  const safeCourse = escapeXml(courseTitle.trim());
  const safeDate = escapeXml(issuedDate);
  const safeId = escapeXml(verificationId);
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 840" width="1200" height="840">',
    '<defs><linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#2563eb"/><stop offset="100%" stop-color="#3b82f6"/></linearGradient></defs>',
    '<rect width="1200" height="840" rx="24" fill="#0b0f17"/>',
    '<rect x="32" y="32" width="1136" height="776" rx="18" fill="#111827" stroke="#243044" stroke-width="2"/>',
    '<rect x="48" y="48" width="1104" height="744" rx="12" fill="none" stroke="#1f2a3d" stroke-width="1" stroke-dasharray="6 6"/>',
    '<rect x="96" y="96" width="1008" height="4" rx="2" fill="url(#accent)"/>',
    '<text x="96" y="164" fill="#93c5fd" font-family="Inter, system-ui, sans-serif" font-size="18" font-weight="600" letter-spacing="4">DRIENOVA TRADING EDUCATION</text>',
    '<text x="96" y="232" fill="#f8fafc" font-family="Inter, system-ui, sans-serif" font-size="48" font-weight="700">Certificate of Completion</text>',
    '<text x="96" y="310" fill="#94a3b8" font-family="Inter, system-ui, sans-serif" font-size="20">This certifies that</text>',
    `<text x="96" y="384" fill="#ffffff" font-family="Inter, system-ui, sans-serif" font-size="52" font-weight="700">${safeName}</text>`,
    '<line x1="96" y1="412" x2="720" y2="412" stroke="#243044" stroke-width="2"/>',
    '<text x="96" y="468" fill="#94a3b8" font-family="Inter, system-ui, sans-serif" font-size="20">has completed all lessons in the curriculum</text>',
    `<text x="96" y="528" fill="#93c5fd" font-family="Inter, system-ui, sans-serif" font-size="34" font-weight="600">${safeCourse}</text>`,
    '<line x1="96" y1="628" x2="1104" y2="628" stroke="#1f2a3d" stroke-width="1.5"/>',
    '<text x="96" y="676" fill="#94a3b8" font-family="Inter, system-ui, sans-serif" font-size="15">ISSUED (PHT)</text>',
    `<text x="96" y="708" fill="#f8fafc" font-family="ui-monospace, monospace" font-size="20" font-weight="600">${safeDate}</text>`,
    '<text x="480" y="676" fill="#94a3b8" font-family="Inter, system-ui, sans-serif" font-size="15">VERIFICATION ID</text>',
    `<text x="480" y="708" fill="#f8fafc" font-family="ui-monospace, monospace" font-size="20" font-weight="600">${safeId}</text>`,
    '<text x="96" y="762" fill="#64748b" font-family="Inter, system-ui, sans-serif" font-size="14">DrieNova curriculum completion record. Educational content only — not investment advice or a promise of trading performance.</text>',
    '</svg>',
  ].join('');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CertificateDialog({
  recipientName,
  courseTitle,
  courseSlug,
  userId,
  courseId,
  onClose,
}: {
  recipientName: string;
  courseTitle: string;
  courseSlug: string;
  userId: string;
  courseId: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  const issuedDate = useMemo(
    () => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date()),
    [],
  );
  const verificationId = useMemo(() => certificateId(userId, courseId), [userId, courseId]);
  const svgString = useMemo(
    () => buildCertificateSvg({ recipientName, courseTitle, issuedDate, verificationId }),
    [recipientName, courseTitle, issuedDate, verificationId],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function downloadSvg() {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `DrieNova-${courseSlug}-certificate.svg`);
    toast.success('Certificate SVG downloaded');
  }

  async function downloadPng() {
    setExporting(true);
    try {
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.width = 1600;
      img.height = 1120;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not render certificate image.'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 1120;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!pngBlob) throw new Error('PNG export failed.');
      triggerDownload(pngBlob, `DrieNova-${courseSlug}-certificate.png`);
      toast.success('Certificate PNG downloaded');
    } catch {
      downloadSvg();
    } finally {
      setExporting(false);
    }
  }

  function copyId() {
    void navigator.clipboard?.writeText(verificationId).then(() => {
      setCopied(true);
      toast.success('Verification ID copied');
      window.setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) dialogRef.current?.close(); }}
      className="motion-pop m-auto w-[min(780px,95vw)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl shadow-black/50 backdrop:bg-black/65"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id={titleId} className="inline-flex items-center gap-2 text-base font-semibold">
          <Award aria-hidden className="size-4 text-accent-text" />
          Course completion certificate
        </h2>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close certificate"
          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink pointer-coarse:size-11"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>

      <div className="p-4 sm:p-6">
        <div className="relative overflow-hidden rounded-xl border border-line bg-chart-bg p-6 text-chart-ink sm:p-8">
          <div className="h-1 w-full rounded-full bg-accent" />
          <p className="mt-5 font-mono text-[11px] uppercase tracking-[0.2em] text-chart-accent">DrieNova Trading Education</p>
          <p className="font-display mt-2 text-2xl font-semibold text-white sm:text-3xl">Certificate of Completion</p>
          <p className="mt-5 text-xs text-chart-muted">This certifies that</p>
          <p className="mt-1 border-b border-line/40 pb-2 text-xl font-semibold text-white sm:text-2xl">{recipientName || 'DrieNova Member'}</p>
          <p className="mt-4 text-xs text-chart-muted">has completed all lessons in the curriculum</p>
          <p className="mt-1 text-lg font-medium text-chart-accent">{courseTitle}</p>
          <div className="mt-6 grid gap-4 border-t border-line/40 pt-4 sm:grid-cols-2">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-chart-muted">Issued (PHT)</p>
              <p className="mt-0.5 font-mono text-sm text-white">{issuedDate}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-chart-muted">Verification ID</p>
              <div className="mt-0.5 flex items-center gap-2">
                <p className="font-mono text-sm text-white">{verificationId}</p>
                <button
                  type="button"
                  onClick={copyId}
                  aria-label="Copy verification ID"
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-line/50 text-chart-muted transition-colors hover:text-white"
                >
                  {copied ? <Check aria-hidden className="size-3.5 text-long" /> : <Copy aria-hidden className="size-3.5" />}
                </button>
              </div>
            </div>
          </div>
          <p className="mt-5 text-[11px] text-chart-muted">
            DrieNova curriculum completion record. Educational content only — not investment advice.
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button size="sm" loading={exporting} onClick={() => void downloadPng()}>
            <Download aria-hidden className="size-4" /> Download PNG
          </Button>
          <Button size="sm" variant="secondary" onClick={downloadSvg}>
            <FileCode2 aria-hidden className="size-4" /> Download SVG
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => dialogRef.current?.close()}>
            Close
          </Button>
        </div>
      </div>
    </dialog>
  );
}
