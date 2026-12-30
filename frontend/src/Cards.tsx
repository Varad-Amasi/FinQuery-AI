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
  TrendingDown,
  TrendingUp,
  Layers,
} from 'lucide-react';
import type { Context, Detail, Message, Source } from './api';

const SPRING = { type: 'spring' as const, stiffness: 360, damping: 32, mass: 0.9 };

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
    const duration = 380;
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
      setText(
        hasLeadingMinusBeforePrefix
          ? sign + body + suffix
          : prefix + sign + body + suffix,
      );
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
  if (m.kind === 'definition') return 'Here’s the idea in simple terms.';
  if (m.kind === 'calculation') return 'Let’s break down the numbers.';
  if (m.kind === 'verified') {
    if (m.chart && m.chart.points.length >= 2) return 'Let’s see how they stack up.';
    if (m.calculations?.length) return 'The numbers tell an interesting story.';
    return 'Here’s what the financial report tells us.';
  }
  return null;
}

export function MetricCard({
  source,
  onOpenSource,
}: {
  source: Source;
  onOpenSource: (s: Source) => void;
}) {
  // Prefer the verified/corrected `value` over raw extracted `original` text.
  const display = source.value
    ? formatDecimalIndian(source.value, 2)
    : source.original || '—';
  const label = (source.metric && METRIC_LABELS[source.metric]) || source.metric || 'Reported value';
  return (
    <motion.div
      className="fq-card fq-metric-card"
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING}
    >
      <div className="fq-card-top">
        <span className="fq-eyebrow">{label}</span>
        <div className="fq-tags">
          {source.scope && <span className="fq-tag">{source.scope}</span>}
          {source.year && <span className="fq-tag fq-tag-violet">FY{source.year}</span>}
        </div>
      </div>
      <div className="fq-metric-row">
        <span className="fq-display-value">
          <AnimatedNumber display={`₹${display}`} raw={source.value} />
        </span>{' '}
        <span className="fq-unit">{source.unit || 'crore'}</span>
      </div>
      <div className="fq-card-foot">
        <span className="fq-company-name">{source.company || source.name}</span>
        <button type="button" className="fq-source-inline" onClick={() => onOpenSource(source)}>
          <FileText />
          {source.section || 'Report'} · p. {source.page}
          {source.label ? ` (printed ${source.label})` : ''}
        </button>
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

export function CalculationCard({
  detail,
  allDetails,
  sources,
}: {
  detail: Detail;
  allDetails: Detail[];
  sources?: Source[];
}) {
  const num = detail.value !== undefined ? Number(detail.value) : NaN;
  const isMovement =
    detail.name.includes('growth') || detail.name === 'margin change' || detail.name === 'absolute change';
  const negative = Number.isFinite(num) && num < 0;
  const positive = Number.isFinite(num) && num > 0 && isMovement;
  const toneClass = negative ? 'fq-tone-lavender' : positive ? 'fq-tone-lime' : 'fq-tone-violet';
  const scope = sources?.[0]?.scope;
  const years = sources?.length
    ? Array.from(new Set(sources.map((s) => s.year).filter(Boolean))).sort()
    : detail.year
      ? [detail.year]
      : [];
  const headline = detail.result;
  const prev = detail.inputs.previous;
  const curr = detail.inputs.current;

  return (
    <motion.div
      className="fq-card fq-calc-card"
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING}
    >
      <div className={'fq-calc-hero ' + toneClass}>
        <div className="fq-card-top">
          <span className="fq-eyebrow">
            {detail.company ? `${detail.company} · ` : ''}
            {formatTitle(detail.name)}
          </span>
          <div className="fq-tags">
            {scope && <span className="fq-tag-hero">{scope}</span>}
            {years.length > 0 && (
              <span className="fq-tag-hero">
                {years.length > 1 ? `FY${years[0]} → FY${years[years.length - 1]}` : `FY${years[0]}`}
              </span>
            )}
          </div>
        </div>
        <div className="fq-calc-result-row">
          <span className="fq-display-value">
            <AnimatedNumber display={headline} raw={detail.value} />
          </span>
          {isMovement && Number.isFinite(num) && (
            <span className="fq-delta-badge">
              {negative ? <TrendingDown /> : <TrendingUp />}
              {negative ? 'Decline' : 'Increase'}
            </span>
          )}
        </div>
        {prev && curr && (
          <p className="fq-operand-line tabular-nums">
            {prev} → {curr} {detail.scale === 'percent' ? '%' : detail.scale}
          </p>
        )}
      </div>
      <div className="fq-calc-meta">
        <div className="fq-formula-pill">
          <CalcIcon />
          <span>{detail.formula}</span>
        </div>
        <CalcDetails details={allDetails} />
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
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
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
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING}
    >
      <div className="fq-concept-head">
        <span className="fq-concept-kicker">
          <BookOpen /> Financial concept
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
          <span className="fq-example-label">Example</span>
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
  return (
    <div className="fq-compare-head">
      <div>
        <span className="fq-eyebrow">
          {label} {scope ? `· ${scope}` : ''}
          {years?.length ? ` · ${years.map((y) => 'FY' + y).join(' vs ')}` : ''}
        </span>
        <p className="fq-compare-verdict">
          {equal
            ? 'Both reported figures are equal.'
            : `${top.name} leads by ${formatIndian(diff, 2)}${unit === '%' ? ' pp' : unit === '×' || unit === 'pp' ? (unit === 'pp' ? ' pp' : unit) : ' ' + unit}.`}
        </p>
      </div>
      {!equal && (
        <span className="fq-leader-pill">
          <TrendingUp />
          {top.name}
        </span>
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

  if (message.kind === 'verified' && ctx?.companies?.length) {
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

    if (isSingle && !ctx.operation && ctx.metric === 'revenue' && year === 2025 && (company === 'Infosys' || company === 'TCS')) {
      actions.push({
        label: 'How did it grow?',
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
        label: 'What does this ratio mean?',
        icon: BookOpen,
        onClick: () => onAsk(`Explain ${ctx.operation} in simple terms.`),
      });
    }
    if (message.sources?.[0]) {
      actions.push({
        label: 'Open the annual report',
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
        label: 'Try the calculator',
        icon: CalcIcon,
        onClick: () => onOpenCalculator(match[1]),
      });
    }
    if (!hasUploadedReport && (t.includes('ebitda') || t.includes('margin') || t.includes('ratio'))) {
      actions.push({
        label: 'Compare Infosys & TCS margin',
        icon: Columns2,
        onClick: () => onAsk('Compare Infosys and TCS net profit margin for FY2025.'),
      });
    }
    if (!hasUploadedReport) {
      actions.push({
        label: 'Infosys FY25 overview',
        icon: TrendingUp,
        onClick: () => onAsk("Analyse Infosys's financial performance."),
      });
    }
  } else if (message.kind === 'calculation' && message.calculations?.[0]) {
    const name = message.calculations[0].name;
    actions.push({
      label: 'Explain this in simple terms',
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
      transition={{ duration: 0.22, delay: 0.08 }}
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
