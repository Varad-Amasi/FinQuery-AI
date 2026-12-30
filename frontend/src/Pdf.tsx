import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Source } from './api';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
GlobalWorkerOptions.workerSrc = worker;
export default function Pdf({ source: s }: { source: Source }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(s.page),
    [max, setMax] = useState(0),
    [error, setError] = useState('');
  const url = '/api/reports/' + s.report + '/pdf';
  useEffect(() => {
    setPage(s.page);
    setError('');
  }, [s.report, s.page]);
  useEffect(() => {
    let alive = true;
    const task = getDocument({ url });
    task.promise
      .then(async (pdf) => {
        if (!alive) return;
        setMax(pdf.numPages);
        const p = await pdf.getPage(page);
        if (!alive || !canvas.current) return;
        const viewport = p.getViewport({ scale: 2 });
        const c = canvas.current;
        c.width = viewport.width;
        c.height = viewport.height;
        await p.render({ canvas: c, viewport }).promise;
        if (s.box && page === s.page) {
          const [x, y, r, b] = s.box;
          const ctx = c.getContext('2d')!;
          ctx.fillStyle = '#ffcb005e';
          ctx.fillRect(x * c.width - 3, y * c.height - 3, (r - x) * c.width + 6, (b - y) * c.height + 6);
        }
      })
      .catch(() => {
        if (alive) setError('Could not render this page. Try opening the PDF directly.');
      });
    return () => {
      alive = false;
      void task.destroy();
    };
  }, [url, page, s]);
  return (
    <div>
      <h3>{s.name}</h3>
      <p className="sub">
        {[s.company, s.year && 'FY' + s.year, s.scope, s.section].filter(Boolean).join(' · ')}
      </p>
      {s.excerpt && <blockquote className="excerpt">{s.excerpt}</blockquote>}
      <div className="flex items-center justify-between my-3 text-sm">
        <button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft />
        </button>
        Page {page} of {max || '…'} {s.label && page === s.page ? ' · Printed ' + s.label : ''}
        <button aria-label="Next page" disabled={page >= max} onClick={() => setPage(page + 1)}>
          <ChevronRight />
        </button>
        <a target="_blank" rel="noreferrer" href={url + '#page=' + page}>
          Open PDF <ArrowUpRight />
        </a>
      </div>
      {error || (
        <canvas ref={canvas} className="w-full border rounded-md" aria-label={'PDF page ' + page} />
      )}
    </div>
  );
}
