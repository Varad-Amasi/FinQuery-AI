import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type Detail, type Prefs, type Report, type Review, type Source } from './api';
import { X, ExternalLink, FileText, Trash2, Check, ArrowLeft } from 'lucide-react';

export function Icon({
  label,
  onClick,
  children,
  disabled = false,
  cls = '',
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  cls?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={'icon ' + cls}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={drawer ? 'drawer' : ''}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <div className="flex items-center justify-between mb-5">
          <h2>{title}</h2>
          <Icon label="Close" onClick={close}>
            <X />
          </Icon>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Steps({ d }: { d: Detail }) {
  return (
    <div className="steps">
      <h3>
        {d.company} {d.year && 'FY' + d.year} {d.name}
      </h3>
      <p>{d.formula}</p>
      <p>
        {Object.entries(d.inputs)
          .map(([k, v]) => k.replaceAll('_', ' ') + ' = ' + v)
          .join(' · ')}
      </p>
      <p>
        {d.name === 'margin change'
          ? 'Inputs in percent · change in percentage points'
          : 'Amount scale · INR ' + d.scale}
      </p>
      {d.steps.map((s, i) => (
        <p key={i}>{s}</p>
      ))}
      <strong>{d.result}</strong>
    </div>
  );
}

export function Calculator({ initial = 'net profit margin' }: { initial?: string }) {
  const [rules, set] = useState<Record<string, { fields: string[]; formula: string }>>({});
  const [name, select] = useState(initial),
    [result, show] = useState<Detail>(),
    [error, warn] = useState('');
  useEffect(() => {
    api<typeof rules>('calculations')
      .then(set)
      .catch((e) => warn(e.message));
  }, []);
  const rule = rules[name];
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const inputs = Object.fromEntries(rule.fields.map((k) => [k, data.get(k)]));
        warn('');
        show(undefined);
        try {
          show(await api('calculations', 'POST', { name, inputs, scale: data.get('scale') }));
        } catch (e) {
          warn(String(e));
        }
      }}
    >
      <label>
        Formula
        <select
          value={name}
          onChange={(e) => {
            select(e.target.value);
            show(undefined);
            warn('');
          }}
        >
          {Object.keys(rules).map((k) => (
            <option key={k} value={k}>
              {k.length <= 4 ? k.toUpperCase() : k}
            </option>
          ))}
        </select>
      </label>
      {rule && (
        <div key={name} onChange={() => show(undefined)}>
          <p className="sub">{rule.formula}</p>
          {name === 'margin change' && (
            <p className="sub">Enter the earlier and later margins as percentages.</p>
          )}
          <label hidden={name === 'margin change'}>
            Amount scale
            <select name="scale">
              <option>rupees</option>
              <option>lakh</option>
              <option>million</option>
              <option>crore</option>
              <option>billion</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-x-3">
            {rule.fields.map((k) => (
              <label key={k}>
                {k === 'rate' ? 'Annual rate (%)' : k.replaceAll('_', ' ')}
                <input required name={k} inputMode="decimal" />
              </label>
            ))}
          </div>
          <p className="sub">
            {name === 'sip'
              ? 'Payments at the start of each month. Constant hypothetical rate.'
              : name === 'compound interest'
                ? 'Annual compounding. Result excludes principal.'
                : name === 'eps'
                  ? 'Use individual shares, not scaled counts.'
                  : ''}
          </p>
          <button className="primary w-full mt-3">Calculate</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {result && <Steps d={result} />}
    </form>
  );
}
export function Settings({ prefs, change }: { prefs: Prefs; change: (v: Prefs) => void }) {
  const [state, set] = useState<{ model: string; available: boolean; embeddings: boolean }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api<typeof state>('models')
      .then(set)
      .catch(() => setFailed(true));
  }, []);
  return (
    <>
      <label>
        Appearance
        <select
          aria-label="Appearance"
          value={prefs.theme}
          onChange={(e) => change({ ...prefs, theme: e.target.value as Prefs['theme'] })}
        >
          <option value="system">Use device theme</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={prefs.use_model}
          onChange={(e) => change({ ...prefs, use_model: e.target.checked })}
        />{' '}
        Use Ollama for document explanations
      </label>
      <div className="steps">
        {failed ? (
          <p role="alert">Unable to check local model status.</p>
        ) : state ? (
          <>
            <p>
              {state.model} · {state.available ? 'Available' : 'Offline'}
            </p>
            <p>MiniLM · {state.embeddings ? 'Installed' : 'Unavailable'}</p>
          </>
        ) : (
          'Checking local models…'
        )}
      </div>
      <p className="sub">
        Your documents and history stay on this device. Verified figures and calculations work without
        Ollama. Company questions default to consolidated FY2025.
      </p>
    </>
  );
}

const metrics = [
  'revenue',
  'total income',
  'profit',
  'owners profit',
  'profit before tax',
  'assets',
  'equity',
  'current assets',
  'current liabilities',
  'non-current liabilities',
  'liabilities',
  'eps',
];
export function Documents({
  docs,
  attach,
  choose,
  remove,
  preview,
  reload,
}: {
  docs: Report[];
  attach: () => void;
  choose: (d: Report) => void;
  remove: (d: Report) => void;
  preview: (s: Source) => void;
  reload: () => void;
}) {
  const [doc, set] = useState<Report>(),
    [facts, list] = useState<Review[]>([]),
    [err, warn] = useState('');
  const inspect = (d: Report) => {
    set(d);
    api<Review[]>('reports/' + d.id + '/facts')
      .then(list)
      .catch((e) => warn(e.message));
  };
  const parseBox = (raw?: Review['box']) => {
    if (!raw || typeof raw !== 'string') return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  };
  const view = (d: Report, f?: Review) =>
    preview({
      ...f,
      report: d.id,
      name: d.name,
      section: f?.section || '',
      excerpt: f?.excerpt || '',
      page: f?.page || 1,
      box: parseBox(f?.box),
    });
  if (doc)
    return (
      <>
        <button
          className="row"
          onClick={() => {
            set(undefined);
            list([]);
          }}
        >
          <ArrowLeft /> All documents
        </button>
        <h3 className="mt-5">{doc.name}</h3>
        <p className="sub">
          {doc.url
            ? 'Reviewed INR figures from the exchange filing.'
            : 'Check each row against the original PDF. Only approve annual INR values.'}
        </p>
        {err && <p role="alert">{err}</p>}
        {!facts.length && <p>No candidate rows found. Use the report for text questions.</p>}
        {facts.map((f) => (
          <details key={f.id}>
            <summary>
              {f.metric} · {f.year} · {f.value} {f.unit} · {f.status}
            </summary>
            <p className="excerpt">{f.excerpt}</p>
            <button className="link" onClick={() => view(doc, f)}>
              View page {f.page}
            </button>
            {doc.url ? (
              <p>{f.scope} · ₹ crore</p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const data = Object.fromEntries(new FormData(e.currentTarget));
                  warn('');
                  try {
                    await api('facts/' + f.id, 'PATCH', {
                      ...data,
                      year: Number(data.year),
                      status: (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value'),
                    });
                    inspect(doc);
                    reload();
                  } catch (e) {
                    warn(String(e));
                  }
                }}
              >
                <label>
                  Company
                  <input
                    name="company"
                    required
                    defaultValue={f.company || docs.find((x) => x.id === doc.id)?.company}
                  />
                </label>
                <div className="grid grid-cols-2 gap-x-3">
                  <label>
                    Financial year ending
                    <input name="year" type="number" required defaultValue={f.year} />
                  </label>
                  <label>
                    Scope
                    <select name="scope" required defaultValue={f.scope || ''}>
                      <option value="">Choose</option>
                      <option>consolidated</option>
                      <option>standalone</option>
                    </select>
                  </label>
                  <label>
                    Metric
                    <select name="metric" defaultValue={f.metric}>
                      {metrics.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    INR scale
                    <select name="unit" defaultValue={f.unit}>
                      <option>rupees</option>
                      <option>lakh</option>
                      <option>million</option>
                      <option>crore</option>
                      <option>billion</option>
                    </select>
                  </label>
                </div>
                <label>
                  Value · original {f.original}
                  <input required name="value" defaultValue={f.value} />
                </label>
                <button className="primary" value="verified">
                  <Check /> Approve
                </button>{' '}
                <button className="secondary" value="rejected">
                  Reject
                </button>
              </form>
            )}
          </details>
        ))}
      </>
    );
  return (
    <>
      <button className="primary mb-4" onClick={attach}>
        Upload PDF
      </button>
      {docs.map((d) => (
        <div key={d.id} className="doc">
          <div className="flex gap-3 items-center">
            <FileText />
            <div className="flex-1 min-w-0">
              <h3>{d.name}</h3>
              <p className="sub">
                {d.pages} pages ·{' '}
                {d.error ||
                  (d.status !== 'ready'
                    ? `${d.stage || 'Processing'} · ${d.progress}%`
                    : d.verified
                      ? `Ready to chat · ${d.verified} reviewed values`
                      : d.extracted
                        ? `Ready to chat · ${d.extracted} extracted (unreviewed)`
                        : 'Ready to chat · Text only')}
              </p>
            </div>
            <Icon
              label={'Delete ' + d.name}
              disabled={d.status === 'processing'}
              onClick={() => remove(d)}
            >
              <Trash2 />
            </Icon>
          </div>
          {d.status === 'ready' && (
            <div className="flex flex-wrap items-center gap-4 mt-3 text-sm">
              <button className="link" onClick={() => choose(d)}>
                Use in chat
              </button>
              <button onClick={() => view(d)}>Preview</button>
              <button onClick={() => inspect(d)}>Review values</button>
              {d.url && (
                <a href={d.url} target="_blank" rel="noreferrer">
                  Filing <ExternalLink />
                </a>
              )}
            </div>
          )}
        </div>
      ))}
      <p className="sub">Upload a text-based PDF. Scanned pages require OCR before import.</p>
    </>
  );
}
