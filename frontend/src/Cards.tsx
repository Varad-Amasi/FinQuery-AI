import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowUpRight,
  BookOpen,
  Calculator as CalcIcon,
  ChevronDown,
  Columns2,
  FileText,
  Layers,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { api, type Context, type Detail, type Message, type Source } from './api';

const SPRING = { type: 'spring' as const, stiffness: 390, damping: 28, mass: 0.85 };

const METRIC_LABELS: Record<string, string> = {
  revenue: 'Revenue from operations',
  'total income': 'Total income',
  profit: 'Profit after tax',
  'owners profit': 'Profit attributable to owners',
  'profit before tax': 'Profit before tax',
  assets: 'Total assets',
  equity: 'Total equity',
  'current assets': 'Total current assets',
  'current liabilities': 'Total current liabilities',
  'non-current liabilities': 'Total non-current liabilities',
  liabilities: 'Total liabilities',
  eps: 'Basic EPS',
};

const ACRONYMS: Record<string, string> = {
  emi: 'EMI',
  sip: 'SIP',
  cagr: 'CAGR',
  roi: 'ROI',
  eps: 'EPS',
  roe: 'ROE',
  roa: 'ROA',
};

export function formatTitle(name: string) {
  if (ACRONYMS[name]) return ACRONYMS[name];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function formatIndian(val: number, maxDecimals = 2) {
  return val.toLocaleString('en-IN', { maximumFractionDigits: maxDecimals });
}

export function formatDecimalIndian(raw?: string, maxDecimals = 2): string {
  if (!raw) return '—';
  const cleaned = raw.trim().replace(/,/g, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? formatIndian(n, maxDecimals) : raw;
  }
  const neg = cleaned.startsWith('-');
  const abs = neg ? cleaned.slice(1) : cleaned;
  let [intPart, frac = ''] = abs.split('.');
  if (frac && frac.length > maxDecimals) {
    const n = Number(abs);
    if (Number.isFinite(n)) return (neg ? '-' : '') + formatIndian(n, maxDecimals);
  }
  frac = frac.replace(/0+$/, '');
  const tail = intPart.slice(-3);
  let head = intPart.slice(0, -3);
  let grouped = tail;
  while (head.length > 0) {
    grouped = head.slice(-2) + ',' + grouped;
    head = head.slice(0, -2);
  }
  return (neg ? '-' : '') + grouped + (frac ? '.' + frac : '');
}

export function AnimatedNumber({ display, raw }: { display: string; raw?: string }) {
  const [text, setText] = useState(display);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const numeric = raw ? Number(raw) : NaN;
    if (
      reduced ||
      !Number.isFinite(numeric) ||
      numeric === 0 ||
      Math.abs(numeric) > 1e12 ||
      /[()]/.test(display)
    ) {
      setText(display);
      return;
    }
    const prefix = display.match(/^[^\d-]*/)?.[0] || '';
    const suffix = display.match(/[^\d]*$/)?.[0] || '';
    const hasLeadingMinusBeforePrefix = display.startsWith('-') && prefix === '';
    const decMatch = display.replace(/,/g, '').match(/\.(\d+)/);
    const decimals = decMatch ? decMatch[1].length : 0;
    const duration = 360;
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      if (t >= 1) {
        setText(display);
        return;
      }
      const val = numeric * eased;
      const body = Math.abs(val).toLocaleString('en-IN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
      const sign = val < 0 ? '-' : '';
      setText(hasLeadingMinusBeforePrefix ? sign + body + suffix : prefix + sign + body + suffix);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [display, raw]);

  return (
    <span className="tabular-nums" aria-label={display}>
      {text}
    </span>
  );
}

export function introLine(m: Message): string | null {
  if (m.kind === 'definition') return 'Plain English, no textbook fluff.';
  if (m.kind === 'calculation') return 'Crunched the exact numbers for you.';
  if (m.kind === 'extracted') {
    if (m.chart && m.chart.points.length >= 2) return 'Comparing extracted report data side by side.';
    if (m.calculations?.length) return 'Calculated from your uploaded report — check the source page.';
    return 'Extracted directly from your uploaded report (unreviewed).';
  }
  if (m.kind === 'verified') {
    if (m.chart && m.chart.points.length >= 2) return 'Time to put these numbers head-to-head.';
    if (m.calculations?.length) return 'Here is what the math actually says.';
    return 'Pulled straight from the annual report.';
  }
  return null;
}

export function MetricCard({
  source,
  tier = 'verified',
  onOpenSource,
}: {
  source: Source;
  tier?: 'verified' | 'extracted';
  onOpenSource: (s: Source) => void;
}) {
  // Prefer verified/corrected `value` over raw extracted `original`.
  const isEps = source.metric === 'eps';
  const unitText = isEps ? 'INR/share' : source.unit || 'crore';
  const display = source.value ? formatDecimalIndian(source.value, 2) : source.original || '—';
  const label = (source.metric && METRIC_LABELS[source.metric]) || source.metric || 'Reported value';
  return (
    <motion.div
      className="fq-card fq-metric-card"
      initial={{ opacity: 0, y: 14, rotate: -0.4 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={SPRING}
    >
      <div className="fq-metric-ribbon">
        <span className="fq-ribbon-label">{label}</span>
        <div className="fq-tags">
          {tier === 'extracted' && <span className="fq-stamp">Extracted · unreviewed</span>}
          {source.scope && <span className="fq-stamp">{source.scope}</span>}
          {source.year && <span className="fq-stamp fq-stamp-ink">FY{source.year}</span>}
        </div>
      </div>
      <div className="fq-metric-body">
        <div className="fq-metric-row">
          <span className="fq-display-value">
            <AnimatedNumber display={`₹${display}`} raw={source.value} />
          </span>{' '}
          <span className="fq-unit">{unitText}</span>
        </div>
        <div className="fq-card-foot">
          <span className="fq-company-name">{source.company || source.name}</span>
          <button type="button" className="fq-source-inline" onClick={() => onOpenSource(source)}>
            <FileText />
            {source.section || 'Report'} · p. {source.page}
            {source.label ? ` (printed ${source.label})` : ''}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export function CalcDetails({ details }: { details: Detail[] }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="fq-calc-details"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <span>Show calculation{details.length > 1 ? 's' : ''}</span>
        <ChevronDown className={'fq-chev ' + (open ? 'open' : '')} />
      </summary>
      <div className="fq-calc-body">
        {details.map((d, j) => (
          <div className="steps" key={j}>
            <div className="fq-step-head">
              <strong>
                {[d.company, d.year && 'FY' + d.year, formatTitle(d.name)]
                  .filter(Boolean)
                  .join(' · ')}
              </strong>
              <span className="fq-scale-note">
                {d.name === 'margin change' ? 'Percent / pp' : `INR ${d.scale}`}
              </span>
            </div>
            <p className="fq-formula">{d.formula}</p>
            <div className="fq-inputs-grid">
              {Object.entries(d.inputs).map(([k, v]) => (
                <div key={k} className="fq-input-cell">
                  <span>{k.replaceAll('_', ' ')}</span>
                  <strong className="tabular-nums">{v}</strong>
                </div>
              ))}
            </div>
            <div className="fq-step-list">
              {d.steps.map((s, i) => (
                <p key={i} className="tabular-nums">
                  {s}
                </p>
              ))}
            </div>
            <div className="fq-step-final">
              <span>Verified result</span>
              <strong className="tabular-nums">{d.result}</strong>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

function InteractiveEmiControls({
  initial,
  onChange,
}: {
  initial: Detail;
  onChange: (d: Detail) => void;
}) {
  const scaleMult = initial.scale === 'crore' ? 10000000 : initial.scale === 'lakh' ? 100000 : 1;
  const initPrincipal = Math.max(
    1000,
    Math.round((Number((initial.inputs.principal || '500000').replace(/,/g, '')) || 500000) * scaleMult),
  );
  const initRate = Math.max(0, Math.min(100, Number((initial.inputs.rate || '10').replace(/,/g, '')) || 10));
  const initMonths = Math.max(
    1,
    Math.min(360, Math.round(Number((initial.inputs.months || '60').replace(/,/g, '')) || 60)),
  );
  const stepMonths = initMonths % 12 === 0 ? 12 : 1;

  const [principal, setPrincipal] = useState(initPrincipal);
  const [rate, setRate] = useState(initRate);
  const [months, setMonths] = useState(initMonths);
  const [live, setLive] = useState<Detail>(initial);
  const [tuned, setTuned] = useState(false);

  useEffect(() => {
    setPrincipal(initPrincipal);
    setRate(initRate);
    setMonths(initMonths);
    setLive(initial);
    setTuned(false);
  }, [initial, initPrincipal, initRate, initMonths]);

  useEffect(() => {
    if (!tuned) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      api<Detail>('calculations', 'POST', {
        name: 'emi',
        inputs: { principal: String(principal), rate: String(rate), months: String(months) },
        scale: 'rupees',
      })
        .then((next) => {
          if (!alive) return;
          setLive(next);
          onChange(next);
        })
        .catch(() => {});
    }, 120);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [principal, rate, months, tuned, onChange]);

  const livePrincipal = Math.round(
    (Number((live.inputs.principal || String(principal)).replace(/,/g, '')) || principal) *
      (live.scale === 'crore' ? 10000000 : live.scale === 'lakh' ? 100000 : 1),
  );
  const liveMonths = Math.max(
    1,
    Math.round(Number((live.inputs.months || String(months)).replace(/,/g, '')) || months),
  );
  const emiNum = Number(live.value || '0');
  const totalPay = emiNum * liveMonths;
  const totalInterest = Math.max(0, totalPay - livePrincipal);
  const principalPct = totalPay > 0 ? (livePrincipal / totalPay) * 100 : 50;
  const minPrincipal = Math.min(50000, initPrincipal);
  const maxPrincipal = Math.max(10000000, initPrincipal);
  const maxRate = Math.max(24, Math.ceil(initRate));
  const durationLabel =
    months % 12 === 0
      ? `${months / 12} ${months === 12 ? 'year' : 'years'}`
      : `${months} ${months === 1 ? 'month' : 'months'}`;

  return (
    <div className="fq-interactive-box">
      <div className="fq-interactive-head">
        <span>
          <SlidersHorizontal /> Tweak the numbers live
        </span>
        {tuned && <span className="fq-live-dot">Backend Decimal</span>}
      </div>

      <div className="fq-split-bar" aria-label="Principal vs interest breakdown">
        <div className="fq-split-principal" style={{ width: `${principalPct}%` }} />
        <div className="fq-split-interest" style={{ width: `${100 - principalPct}%` }} />
      </div>
      <div className="fq-split-legend tabular-nums">
        <span>
          <i className="dot-p" /> Principal: <strong>₹{formatIndian(livePrincipal, 0)}</strong>
        </span>
        <span>
          <i className="dot-i" /> Interest: <strong>₹{formatIndian(totalInterest, 0)}</strong>
        </span>
      </div>
      {tuned && (
        <div className="fq-live-emi tabular-nums">
          <span>Updated EMI</span>
          <strong>{live.result} / mo</strong>
        </div>
      )}

      <div className="fq-sliders">
        <label>
          <span>
            Loan amount <strong className="tabular-nums">₹{formatIndian(principal, 0)}</strong>
          </span>
          <input
            type="range"
            min={minPrincipal}
            max={maxPrincipal}
            step={50000}
            value={principal}
            onChange={(e) => {
              setPrincipal(Number(e.target.value));
              setTuned(true);
            }}
          />
        </label>
        <label>
          <span>
            Interest rate <strong className="tabular-nums">{rate.toFixed(1)}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={maxRate}
            step={0.5}
            value={rate}
            onChange={(e) => {
              setRate(Number(e.target.value));
              setTuned(true);
            }}
          />
        </label>
        <label>
          <span>
            Duration <strong className="tabular-nums">{durationLabel}</strong>
          </span>
          <input
            type="range"
            min={stepMonths === 12 ? 12 : 1}
            max={Math.max(360, initMonths)}
            step={stepMonths}
            value={months}
            onChange={(e) => {
              setMonths(Number(e.target.value));
              setTuned(true);
            }}
          />
        </label>
      </div>
    </div>
  );
}

export function CalculationCard({
  detail,
  allDetails,
  sources,
  tier = 'verified',
}: {
  detail: Detail;
  allDetails: Detail[];
  sources?: Source[];
  tier?: 'verified' | 'extracted';
}) {
  const [liveDetail, setLiveDetail] = useState<Detail>(detail);
  useEffect(() => setLiveDetail(detail), [detail]);
  const active = liveDetail;
  const num = active.value !== undefined ? Number(active.value) : NaN;
  const isMovement =
    active.name.includes('growth') ||
    active.name === 'margin change' ||
    active.name === 'absolute change';
  const negative = Number.isFinite(num) && num < 0;
  const positive = Number.isFinite(num) && num > 0 && isMovement;
  const toneClass = negative ? 'fq-tone-coral' : positive ? 'fq-tone-lime' : 'fq-tone-violet';
  const scope = sources?.[0]?.scope;
  const years = sources?.length
    ? Array.from(new Set(sources.map((s) => s.year).filter(Boolean))).sort()
    : active.year
      ? [active.year]
      : [];
  const prev = active.inputs.previous;
  const curr = active.inputs.current;

  return (
    <motion.div
      className="fq-card fq-calc-card"
      initial={{ opacity: 0, y: 14, rotate: -0.35 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={SPRING}
    >
      <div className={'fq-calc-hero ' + toneClass}>
        <div className="fq-card-top">
          <span className="fq-eyebrow">
            {active.company ? `${active.company} · ` : ''}
            {formatTitle(active.name)}
          </span>
          <div className="fq-tags">
            {tier === 'extracted' && <span className="fq-stamp-hero">Extracted · unreviewed</span>}
            {scope && <span className="fq-stamp-hero">{scope}</span>}
            {years.length > 0 && (
              <span className="fq-stamp-hero">
                {years.length > 1 ? `FY${years[0]} → FY${years[years.length - 1]}` : `FY${years[0]}`}
              </span>
            )}
          </div>
        </div>
        <div className="fq-calc-result-row">
          <span className="fq-display-value">
            <AnimatedNumber display={active.result} raw={active.value} />
          </span>
          {isMovement && Number.isFinite(num) && (
            <span className="fq-delta-badge">
              {negative ? <TrendingDown /> : <TrendingUp />}
              {negative ? 'Down' : 'Up'}
            </span>
          )}
        </div>
        {prev && curr && (
          <p className="fq-operand-line tabular-nums">
            {prev} → {curr} {active.scale === 'percent' ? '%' : active.scale}
          </p>
        )}
      </div>

      {detail.name === 'emi' && !sources?.length && (
        <InteractiveEmiControls initial={detail} onChange={setLiveDetail} />
      )}

      <div className="fq-calc-meta">
        <div className="fq-formula-pill">
          <CalcIcon />
          <span>{active.formula}</span>
        </div>
        <CalcDetails details={liveDetail === detail ? allDetails : [liveDetail]} />
      </div>
    </motion.div>
  );
}

export function parseConcept(body: string) {
  const parts = body.split(/\n\n+/);
  const term = (parts[0] || '').replaceAll('**', '').trim();
  const definition = (parts[1] || '').trim();
  const exampleRaw = (parts[2] || '').replace(/^\*\*Illustration\*\*\s*·?\s*/, '').trim();
  return { term, definition, example: exampleRaw };
}

function ConceptVisual({ title, body }: { title: string; body: string }) {
  const low = (title + ' ' + body).toLowerCase();
  if (low.includes('shared numerical example') && body.includes('₹200') && body.includes('₹80')) {
    const bars = [
      { label: 'Revenue', amount: '₹200', pct: 100, cls: 'wf-violet' },
      { label: 'Gross profit (−₹120 COGS)', amount: '₹80', pct: 40, cls: 'wf-sky' },
      { label: 'Net profit (−₹50 opex & tax)', amount: '₹30', pct: 15, cls: 'wf-lime' },
    ];
    return (
      <div className="fq-waterfall" aria-label="Revenue to net profit breakdown">
        <span className="fq-wf-kicker">Visual breakdown · ₹200 example</span>
        {bars.map((b) => (
          <div key={b.label} className="fq-wf-row">
            <div className="fq-wf-meta">
              <span>{b.label}</span>
              <strong className="tabular-nums">{b.amount}</strong>
            </div>
            <div className="fq-wf-track">
              <motion.div
                className={'fq-wf-fill ' + b.cls}
                initial={{ width: 0 }}
                animate={{ width: `${b.pct}%` }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (low.includes('balance sheet relationship') && body.includes('₹500')) {
    return (
      <div className="fq-eq-box" aria-label="Assets equals liabilities plus equity">
        <div className="fq-eq-cell wf-lime">
          <small>Assets</small>
          <strong className="tabular-nums">₹500</strong>
        </div>
        <span className="fq-eq-op">=</span>
        <div className="fq-eq-cell wf-coral">
          <small>Liabilities</small>
          <strong className="tabular-nums">₹200</strong>
        </div>
        <span className="fq-eq-op">+</span>
        <div className="fq-eq-cell wf-violet">
          <small>Equity</small>
          <strong className="tabular-nums">₹300</strong>
        </div>
      </div>
    );
  }
  if (low.includes('how they step down') && body.includes('₹120')) {
    const bars = [
      { label: 'EBITDA', amount: '₹120', pct: 100, cls: 'wf-violet' },
      { label: 'Operating profit (−₹20 D&A)', amount: '₹100', pct: 83, cls: 'wf-sky' },
      { label: 'Net profit (−₹30 interest & tax)', amount: '₹70', pct: 58, cls: 'wf-lime' },
    ];
    return (
      <div className="fq-waterfall" aria-label="EBITDA to net profit breakdown">
        <span className="fq-wf-kicker">Step-down view · ₹120 example</span>
        {bars.map((b) => (
          <div key={b.label} className="fq-wf-row">
            <div className="fq-wf-meta">
              <span>{b.label}</span>
              <strong className="tabular-nums">{b.amount}</strong>
            </div>
            <div className="fq-wf-track">
              <motion.div
                className={'fq-wf-fill ' + b.cls}
                initial={{ width: 0 }}
                animate={{ width: `${b.pct}%` }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export function ConceptCard({
  body,
  reference,
}: {
  body: string;
  reference?: { name: string; url: string };
}) {
  const parts = body.split(/\n\n+/);
  const isSingle = parts.length <= 3 && (parts[2] || '').startsWith('**Illustration**');
  if (!isSingle) {
    const title = (parts[0] || '').replaceAll('**', '').trim();
    const rest = parts.slice(1).join('\n\n');
    return (
      <motion.div
        className="fq-card fq-concept-card"
        initial={{ opacity: 0, y: 14, rotate: 0.3 }}
        animate={{ opacity: 1, y: 0, rotate: 0 }}
        transition={SPRING}
      >
        <div className="fq-concept-head">
          <span className="fq-concept-kicker">
            <BookOpen /> Financial concepts
          </span>
          {reference && (
            <a className="fq-ref-link" target="_blank" rel="noreferrer" href={reference.url}>
              {reference.name}
              <ArrowUpRight />
            </a>
          )}
        </div>
        <h3 className="fq-concept-term">{title}</h3>
        <ConceptVisual title={title} body={body} />
        <div className="prose fq-concept-multi">
          <Markdown skipHtml remarkPlugins={[remarkGfm]}>
            {rest}
          </Markdown>
        </div>
      </motion.div>
    );
  }
  const { term, definition, example } = parseConcept(body);
  return (
    <motion.div
      className="fq-card fq-concept-card"
      initial={{ opacity: 0, y: 14, rotate: 0.3 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={SPRING}
    >
      <div className="fq-concept-head">
        <span className="fq-concept-kicker">
          <BookOpen /> Concept card
        </span>
        {reference && (
          <a className="fq-ref-link" target="_blank" rel="noreferrer" href={reference.url}>
            {reference.name}
            <ArrowUpRight />
          </a>
        )}
      </div>
      <h3 className="fq-concept-term">{term}</h3>
      <p className="fq-concept-def">{definition}</p>
      {example && (
        <div className="fq-concept-example">
          <span className="fq-example-label">Quick example</span>
          <p>{example}</p>
        </div>
      )}
    </motion.div>
  );
}

export function ComparisonSummary({
  label,
  unit,
  points,
  scope,
  years,
}: {
  label: string;
  unit: string;
  points: { name: string; value: number }[];
  scope?: string;
  years?: number[];
}) {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => b.value - a.value);
  const top = sorted[0];
  const runner = sorted[1];
  const diff = Math.abs(top.value - runner.value);
  const equal = diff < 0.0001;
  const unitSuffix = unit === '%' || unit === 'pp' ? ' pp' : unit === '×' ? '×' : ' ' + unit;

  return (
    <div className="fq-h2h">
      <div className="fq-compare-head">
        <div>
          <span className="fq-eyebrow">
            {label} {scope ? `· ${scope}` : ''}
            {years?.length ? ` · ${years.map((y) => 'FY' + y).join(' vs ')}` : ''}
          </span>
          <p className="fq-compare-verdict">
            {equal ? 'Dead heat — equal reported values.' : `${top.name} leads by ${formatIndian(diff, 2)}${unitSuffix}.`}
          </p>
        </div>
        {!equal && (
          <span className="fq-leader-pill">
            <TrendingUp />
            Leader
          </span>
        )}
      </div>
      {points.length === 2 && (
        <div className="fq-vs-grid">
          <div className={'fq-vs-side ' + (points[0].value >= points[1].value ? 'vs-violet' : 'vs-cream')}>
            <small>{points[0].name}</small>
            <strong className="tabular-nums">
              {formatIndian(points[0].value, 2)}
              {unit === '%' || unit === '×' ? unit : ''}
            </strong>
            {unit !== '%' && unit !== '×' && <span className="fq-vs-unit">{unit}</span>}
          </div>
          <span className="fq-vs-badge" aria-hidden="true">
            VS
          </span>
          <div className={'fq-vs-side ' + (points[1].value > points[0].value ? 'vs-violet' : 'vs-sky')}>
            <small>{points[1].name}</small>
            <strong className="tabular-nums">
              {formatIndian(points[1].value, 2)}
              {unit === '%' || unit === '×' ? unit : ''}
            </strong>
            {unit !== '%' && unit !== '×' && <span className="fq-vs-unit">{unit}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function QuickActions({
  message,
  onAsk,
  onOpenCalculator,
  onOpenSource,
  disabled,
  hasUploadedReport = false,
}: {
  message: Message & { context?: Context };
  onAsk: (q: string) => void;
  onOpenCalculator: (formula: string) => void;
  onOpenSource: (s: Source) => void;
  disabled: boolean;
  hasUploadedReport?: boolean;
}) {
  const actions: { label: string; icon: typeof Columns2; onClick: () => void }[] = [];
  const ctx = message.context;

  if ((message.kind === 'verified' || message.kind === 'extracted') && ctx?.companies?.length) {
    const isSingle = ctx.companies.length === 1;
    const company = ctx.companies[0];
    const other =
      !hasUploadedReport && company === 'Infosys'
        ? 'TCS'
        : !hasUploadedReport && company === 'TCS'
          ? 'Infosys'
          : null;
    const year = ctx.years?.[0];
    const otherScope = ctx.scope === 'consolidated' ? 'standalone' : 'consolidated';

    if (
      isSingle &&
      !ctx.operation &&
      ctx.metric === 'revenue' &&
      year === 2025 &&
      (company === 'Infosys' || company === 'TCS')
    ) {
      actions.push({
        label: 'Break it down',
        icon: TrendingUp,
        onClick: () => onAsk('How much did it grow?'),
      });
    }
    if (isSingle && other) {
      actions.push({
        label: `Compare with ${other}`,
        icon: Columns2,
        onClick: () => onAsk(`Compare it with ${other}.`),
      });
    }
    if (ctx.scope && !hasUploadedReport) {
      actions.push({
        label: `Switch to ${otherScope}`,
        icon: Layers,
        onClick: () => onAsk(`What about ${otherScope}?`),
      });
    }
    if (ctx.operation && ['current ratio', 'net profit margin', 'roe', 'roa'].includes(ctx.operation)) {
      actions.push({
        label: 'Explain it simply',
        icon: BookOpen,
        onClick: () => onAsk(`Explain ${ctx.operation} in simple terms.`),
      });
    }
    if (message.sources?.[0]) {
      actions.push({
        label: 'Where did that number come from?',
        icon: FileText,
        onClick: () => onOpenSource(message.sources![0]),
      });
    }
  } else if (message.kind === 'definition') {
    const { term } = parseConcept(message.body);
    const t = term.toLowerCase();
    const calcMap: Record<string, string> = {
      'net profit margin': 'net profit margin',
      'current ratio': 'current ratio',
      'return on equity': 'roe',
      'return on assets': 'roa',
      cagr: 'cagr',
      emi: 'emi',
      sip: 'sip',
      roi: 'roi',
      eps: 'eps',
      'compound interest': 'compound interest',
      'simple interest': 'simple interest',
    };
    const match = Object.entries(calcMap).find(([k]) => t.includes(k));
    if (match) {
      actions.push({
        label: 'Crunch the numbers',
        icon: CalcIcon,
        onClick: () => onOpenCalculator(match[1]),
      });
    }
    if (!hasUploadedReport && (t.includes('ebitda') || t.includes('margin') || t.includes('ratio'))) {
      actions.push({
        label: 'Compare Infosys & TCS',
        icon: Columns2,
        onClick: () => onAsk('Compare Infosys and TCS net profit margin for FY2025.'),
      });
    }
    if (!hasUploadedReport) {
      actions.push({
        label: 'Show me the numbers',
        icon: TrendingUp,
        onClick: () => onAsk("Analyse Infosys's financial performance."),
      });
    }
  } else if (message.kind === 'calculation' && message.calculations?.[0]) {
    const name = message.calculations[0].name;
    actions.push({
      label: 'Explain it simply',
      icon: BookOpen,
      onClick: () => onAsk(`Explain ${name} in simple terms.`),
    });
    actions.push({
      label: 'Open calculator',
      icon: CalcIcon,
      onClick: () => onOpenCalculator(name),
    });
  }

  if (!actions.length) return null;
  return (
    <motion.div
      className="fq-quick-actions"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: 0.06 }}
    >
      {actions.slice(0, 4).map((a) => {
        const Icon = a.icon;
        return (
          <button
            key={a.label}
            type="button"
            disabled={disabled}
            className="fq-quick-btn"
            onClick={a.onClick}
          >
            <Icon />
            {a.label}
          </button>
        );
      })}
    </motion.div>
  );
}
