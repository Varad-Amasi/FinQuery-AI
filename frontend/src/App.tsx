import { useState, useEffect, useRef, lazy, Suspense, type DragEvent, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Calculator as Calc,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Ellipsis,
  FileText,
  Files,
  Layers,
  Menu,
  Moon,
  PanelLeft,
  Paperclip,
  Pencil,
  Percent,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Square,
  SquarePen,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  api,
  stream,
  upload,
  type Context,
  type Message,
  type Prefs,
  type Report,
  type Source,
  type Thread,
} from './api';
import {
  CalcDetails,
  CalculationCard,
  ComparisonSummary,
  ConceptCard,
  MetricCard,
  QuickActions,
  introLine,
} from './Cards';
import { FinBadge, FinLoadingMark } from './Mascot';
import { MobileWelcomePhotos, WelcomeCollage } from './WelcomeCollage';
import { Calculator, Documents, Icon, Modal, Settings } from './Panels';

const Chart = lazy(() => import('./Chart'));
const Pdf = lazy(() => import('./Pdf'));

const EASE_EDITORIAL = [0.22, 1, 0.36, 1] as const;

const BENTO_STARTERS = [
  {
    id: 'breakdown',
    tag: 'Reports',
    label: 'Break down the numbers.',
    sub: 'Infosys FY25',
    query: "Analyse Infosys's financial performance.",
    icon: ChartNoAxesCombined,
    tone: 'starter-lime',
  },
  {
    id: 'compare',
    tag: 'Head-to-head',
    label: 'Infosys vs TCS',
    sub: 'Revenue & growth',
    query: 'Compare Infosys and TCS revenue growth.',
    icon: Columns2,
    tone: 'starter-violet',
  },
  {
    id: 'concept',
    tag: 'Explainer',
    label: 'Make finance make sense.',
    sub: 'EBITDA & profit flow',
    query: 'Explain EBITDA in simple terms.',
    icon: BookOpen,
    tone: 'starter-sky',
  },
  {
    id: 'calc',
    tag: 'Math & EMI',
    label: 'Crunch the numbers.',
    sub: 'Margins, ratios & EMI',
    query: 'Calculate the net profit margin.',
    icon: Percent,
    tone: 'starter-coral',
  },
] as const;

const mobile = () => window.matchMedia('(max-width:768px)').matches;
const current = () => new URLSearchParams(location.search).get('chat') || '';

function groupThreads(list: Thread[]) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
  const groups: { label: string; items: Thread[] }[] = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Past 7 days', items: [] },
    { label: 'Earlier', items: [] },
  ];
  for (const t of list) {
    const ts = t.updated ?? 0;
    if (!ts || ts >= startToday) groups[0].items.push(t);
    else if (ts >= startToday - 86400) groups[1].items.push(t);
    else if (ts >= startToday - 86400 * 7) groups[2].items.push(t);
    else groups[3].items.push(t);
  }
  return groups.filter((g) => g.items.length > 0);
}

function formatFriendlyError(raw: string) {
  const text = raw.replace(/^Error:\s*/, '').trim();
  if (/Cannot connect|Failed to fetch|NetworkError/i.test(text))
    return "FinQuery couldn't connect to the local AI service. Check the server and try again.";
  return text || 'Something went wrong. Please retry.';
}

export default function App() {
  const [prefs, preferences] = useState<Prefs>({ theme: 'system', use_model: true });
  const [open, toggle] = useState(() => !mobile());
  const [modal, panel] = useState('');
  const [popover, pop] = useState('');
  const [docs, setDocs] = useState<Report[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [id, setId] = useState(current);
  const [report, select] = useState('');
  const [ctx, context] = useState<Context>({});
  const [messages, setMessages] = useState<(Message & { context?: Context })[]>([]);
  const [draft, write] = useState('');
  const [error, warn] = useState('');
  const [busy, status] = useState('');
  const [progress, showProgress] = useState(-1);
  const [uploadStage, setUploadStage] = useState('');
  const [down, showDown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [source, preview] = useState<Source>();
  const [target, edit] = useState<Thread>();
  const [deleted, discard] = useState<Report>();
  const [copied, copy] = useState(-1);
  const [formula, calculate] = useState('net profit margin');
  const [search, find] = useState('');
  const [results, showResults] = useState<Thread[]>([]);

  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const follow = useRef(true);
  const cancelPath = useRef('');
  const dragDepth = useRef(0);
  const prefsRef = useRef<Prefs>(prefs);
  prefsRef.current = prefs;

  const selected = docs.find((d) => d.id === report);
  const active = threads.find((t) => t.id === id);
  const empty = !messages.length;
  const prefersReduced = useReducedMotion();

  const toggleTheme = (e: MouseEvent<HTMLButtonElement>) => {
    const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    document.documentElement.style.setProperty('--vt-x', `${x}px`);
    document.documentElement.style.setProperty('--vt-y', `${y}px`);
    document.documentElement.style.setProperty('--vt-r', `${endRadius}px`);

    const applyTheme = () => {
      document.documentElement.dataset.theme = nextTheme;
      preferences((prev) => ({ ...prev, theme: nextTheme }));
    };

    if (!prefersReduced && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(() => {
        flushSync(applyTheme);
      });
    } else {
      applyTheme();
    }
    const payload = { ...prefsRef.current, theme: nextTheme };
    api<Prefs>('settings', 'PUT', payload)
      .then(preferences)
      .catch((err) => warn(formatFriendlyError(String(err))));
  };

  const reload = async () => {
    setDocs(await api('reports'));
    setThreads(await api('threads'));
  };

  const load = async (tid: string) => {
    if (tid) {
      const t = await api<Thread & { messages: (Message & { context?: Context })[]; context: Context }>(
        'threads/' + tid,
      );
      setMessages(t.messages);
      select(t.report || '');
      context(t.context);
    } else {
      setMessages([]);
      select('');
      context({});
    }
    setId(tid);
    follow.current = true;
  };

  const go = (tid = '') => {
    if (busy) return;
    history.pushState({}, '', tid ? '?chat=' + tid : '/');
    write('');
    warn('');
    panel('');
    pop('');
    if (mobile()) toggle(false);
    load(tid).catch((e) => warn(formatFriendlyError(e.message)));
    input.current?.focus();
  };

  useEffect(() => {
    reload().catch(() =>
      warn("FinQuery couldn't connect to the local server. Let's reconnect and try again."),
    );
    api<Prefs>('settings')
      .then(preferences)
      .catch(() => {});
    load(current()).catch(() => go());
    const back = () => {
      abort.current?.abort();
      load(current()).catch(() => go());
    };
    const close = () => pop('');
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        pop('');
        if (mobile()) toggle(false);
      }
    };
    const size = () => toggle(!mobile());
    const media = window.matchMedia('(max-width:768px)');
    media.addEventListener('change', size);
    window.addEventListener('popstate', back);
    window.addEventListener('click', close);
    window.addEventListener('keydown', key);
    return () => {
      media.removeEventListener('change', size);
      window.removeEventListener('popstate', back);
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', key);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      (document.documentElement.dataset.theme =
        prefs.theme === 'system' ? (media.matches ? 'dark' : 'light') : prefs.theme);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [prefs]);

  useEffect(() => {
    if (modal === 'Search chats') {
      let ok = true;
      api<Thread[]>('threads?search=' + encodeURIComponent(search))
        .then((x) => {
          if (ok) showResults(x);
        })
        .catch((e) => {
          if (ok) warn(formatFriendlyError(String(e)));
        });
      return () => {
        ok = false;
      };
    }
  }, [modal, search]);

  useEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = Math.min(180, el.scrollHeight) + 'px';
    }
  }, [draft]);

  useEffect(() => {
    const scrollBottom = () => {
      if (follow.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    };
    scrollBottom();
    const timer = window.setTimeout(scrollBottom, 160);
    return () => window.clearTimeout(timer);
  }, [messages, busy]);

  useEffect(() => {
    const node = scroller.current;
    if (!node || !node.firstElementChild) return;
    const resize = new ResizeObserver(() => {
      if (follow.current) node.scrollTop = node.scrollHeight;
    });
    resize.observe(node.firstElementChild);
    return () => resize.disconnect();
  }, [empty, id]);

  const change = async (p: Prefs) => {
    try {
      preferences(await api('settings', 'PUT', p));
    } catch (e) {
      warn(formatFriendlyError(String(e)));
    }
  };

  const choose = async (r?: Report) => {
    const value = r?.id || '';
    select(value);
    panel('');
    context({});
    input.current?.focus();
    if (id)
      await api('threads/' + id, 'PATCH', { report: value || null }).catch((e) =>
        warn(formatFriendlyError(String(e))),
      );
  };

  async function patch(t: Thread, v: Partial<Thread>) {
    try {
      await api('threads/' + t.id, 'PATCH', v);
      panel('');
      await reload();
    } catch (e) {
      warn(formatFriendlyError(String(e)));
    }
  }

  async function submit(raw = draft, retry = false) {
    const question = raw.trim();
    if (!question || busy || progress >= 0) return;
    if (retry && messages.length < 2) return;
    const controller = new AbortController();
    abort.current = controller;
    warn('');
    status('Checking sources…');
    follow.current = true;
    const base: (Message & { context?: Context })[] = retry
      ? messages.slice(0, -1)
      : [...messages, { role: 'user', body: question }];
    const update = (v: Partial<Message & { context?: Context }>) =>
      setMessages([...base, { role: 'assistant', body: '', ...v }]);
    if (!retry) write('');
    update({});
    let tid = id;
    try {
      if (!tid) {
        tid = (await api<Thread>('threads', 'POST', { report: report || null })).id;
        history.pushState({}, '', '?chat=' + tid);
        setId(tid);
      }
      let text = '';
      const request_id = crypto.randomUUID();
      cancelPath.current = 'threads/' + tid + '/cancel/' + request_id;
      await stream(
        {
          thread_id: tid,
          question,
          request_id,
          report_ids: report ? [report] : [],
          regenerate: retry,
        },
        controller.signal,
        (kind, value) => {
          if (kind === 'status') status(String(value));
          if (kind === 'answer') {
            text += value;
            update({ body: text });
          }
          if (kind === 'done') {
            const msg = value as Message & { context?: Context };
            update(msg);
            context(msg.context || {});
          }
        },
      );
    } catch (e) {
      update({
        body: controller.signal.aborted
          ? 'Generation stopped. Response incomplete.'
          : formatFriendlyError(String(e)),
      });
    } finally {
      status('');
      abort.current = null;
      cancelPath.current = '';
      reload().catch(() => {});
      input.current?.focus();
    }
  }

  async function stopGeneration() {
    const path = cancelPath.current;
    abort.current?.abort();
    if (path) await api(path, 'POST').catch((e) => warn(formatFriendlyError(String(e))));
  }

  async function attach(f?: File) {
    if (!f) return;
    warn('');
    showProgress(0);
    setUploadStage('Uploading…');
    panel('');
    try {
      let d = await upload(f, showProgress);
      setUploadStage('Extracting content…');
      while (d.status === 'processing') {
        await new Promise((r) => setTimeout(r, 500));
        d = await api('reports/' + d.id);
        setUploadStage(d.stage ? d.stage + '…' : 'Extracting content…');
        showProgress(20 + Math.floor(d.progress * 0.8));
      }
      if (d.status !== 'ready')
        throw Error(d.error || "This report couldn't be processed. Try uploading a text-based PDF.");
      setUploadStage('Ready to chat');
      await choose(d);
    } catch (e) {
      warn(formatFriendlyError(String(e)));
    } finally {
      showProgress(-1);
      setUploadStage('');
      reload().catch(() => {});
    }
  }

  const onDragEnter = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  };
  const onDragLeave = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && !busy && progress < 0) attach(dropped);
  };

  const threadList = (list: Thread[], full = false) =>
    list.map((t) => (
      <div key={t.id} className={'history ' + (t.id === id ? 'selected' : '')}>
        <button disabled={!!busy} className="truncate flex-1 text-left" onClick={() => go(t.id)}>
          {t.title}
        </button>
        {!full && (
          <button
            className="more"
            aria-label={'Actions for ' + t.title}
            onClick={(e) => {
              e.stopPropagation();
              pop(popover === t.id ? '' : t.id);
            }}
          >
            <Ellipsis />
          </button>
        )}
        {popover === t.id && (
          <div className="floating actions">
            <button onClick={() => patch(t, { saved: t.saved ? 0 : 1 })}>
              <Bookmark />
              {t.saved ? 'Unsave' : 'Save'}
            </button>
            <button
              onClick={() => {
                edit(t);
                panel('Rename chat');
              }}
            >
              <Pencil />
              Rename
            </button>
            <button
              onClick={() => {
                edit(t);
                panel('Delete chat');
              }}
            >
              <Trash2 />
              Delete
            </button>
          </div>
        )}
      </div>
    ));

  const dark =
    prefs.theme === 'dark' ||
    (prefs.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const pick = (q: string) => {
    if (q.startsWith('Summarise') && !selected) {
      panel('Select a report');
      write(q);
      return;
    }
    if (q.startsWith('Calculate') && !selected) {
      calculate('net profit margin');
      panel('Calculator');
      return;
    }
    submit(q);
  };

  const sourceLink = (s: Source) => {
    preview(s);
    panel('Source preview');
  };

  const renderAssistantBody = (m: Message & { context?: Context }, isStreaming: boolean) => {
    if (!m.body) {
      return (
        <div className="fq-loading" role="status">
          <FinLoadingMark />
          <span>{busy || 'Thinking through the numbers…'}</span>
          <span className="fq-pulse-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </div>
      );
    }

    const intro = !isStreaming ? introLine(m) : null;
    const isMetric =
      !isStreaming &&
      (m.kind === 'verified' || m.kind === 'extracted') &&
      !m.chart &&
      (!m.calculations || m.calculations.length === 0) &&
      m.sources &&
      m.sources.length === 1 &&
      Boolean(m.sources[0].original || m.sources[0].value);
    const isCalcCard =
      !isStreaming && !m.chart && Boolean(m.calculations && m.calculations.length === 1);
    const isConcept = !isStreaming && m.kind === 'definition';
    const isComparison = !isStreaming && Boolean(m.chart);

    if (isMetric) {
      return (
        <>
          {intro && <p className="fq-intro">{intro}</p>}
          <MetricCard
            source={m.sources![0]}
            tier={m.kind === 'extracted' ? 'extracted' : 'verified'}
            onOpenSource={sourceLink}
          />
        </>
      );
    }

    if (isCalcCard) {
      const extraNotes = m.body
        .split(/\n\n+/)
        .slice(1)
        .filter(
          (p) =>
            p &&
            !/\b(?:was|is)\s+\*\*/.test(p) &&
            !p.startsWith('**' + (m.calculations?.[0]?.company || '__NONE__')),
        );
      return (
        <>
          {intro && <p className="fq-intro">{intro}</p>}
          <CalculationCard
            detail={m.calculations![0]}
            allDetails={m.calculations!}
            sources={m.sources}
            tier={m.kind === 'extracted' ? 'extracted' : 'verified'}
          />
          {extraNotes.map((note, idx) => (
            <p key={idx} className="fq-footnote">
              {note.replaceAll('**', '').replaceAll('*', '')}
            </p>
          ))}
        </>
      );
    }

    if (isConcept) {
      return (
        <>
          {intro && <p className="fq-intro">{intro}</p>}
          <ConceptCard body={m.body} reference={m.reference} />
        </>
      );
    }

    if (isComparison && m.chart) {
      const blocks = m.body.split(/\n\n+/);
      const tableOnly = blocks.filter((b) => b.trim().startsWith('|')).join('\n\n');
      const trailingNotes = blocks
        .slice(1)
        .filter(
          (b) =>
            !b.trim().startsWith('|') &&
            !b.includes('has the higher') &&
            !b.includes('Both values are equal'),
        );
      return (
        <>
          {intro && <p className="fq-intro">{intro}</p>}
          <motion.div
            className="fq-card fq-compare-card"
            initial={{ opacity: 0, y: 14, rotate: -0.25 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          >
            <ComparisonSummary
              label={m.chart.label}
              unit={m.chart.unit}
              points={m.chart.points}
              scope={m.context?.scope}
              years={m.context?.years}
            />
            {tableOnly && (
              <div className="prose fq-compare-table">
                <Markdown
                  skipHtml
                  remarkPlugins={[remarkGfm]}
                  components={{
                    img: () => null,
                    a: ({ children }) => <span>{children}</span>,
                    table: ({ children }) => (
                      <div className="overflow-x-auto">
                        <table>{children}</table>
                      </div>
                    ),
                  }}
                >
                  {tableOnly}
                </Markdown>
              </div>
            )}
            <Suspense fallback={<div className="fq-chart-skeleton">Drawing chart…</div>}>
              <Chart data={m.chart} />
            </Suspense>
            {!!m.calculations?.length && <CalcDetails details={m.calculations} />}
            {trailingNotes.map((note, idx) => (
              <p key={idx} className="fq-footnote">
                {note.replaceAll('**', '').replaceAll('*', '')}
              </p>
            ))}
          </motion.div>
        </>
      );
    }

    return (
      <>
        <div className="prose fq-plain-card">
          <Markdown
            skipHtml
            remarkPlugins={[remarkGfm]}
            components={{
              img: () => null,
              a: ({ children }) => <span>{children}</span>,
              table: ({ children }) => (
                <div className="overflow-x-auto">
                  <table>{children}</table>
                </div>
              ),
            }}
          >
            {m.body}
          </Markdown>
        </div>
        {m.chart && (
          <Suspense fallback={<div className="fq-chart-skeleton">Drawing chart…</div>}>
            <Chart data={m.chart} />
          </Suspense>
        )}
        {!!m.calculations?.length && <CalcDetails details={m.calculations} />}
      </>
    );
  };

  const grouped = groupThreads(threads);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={'shell flex ' + (open ? 'expanded' : '')}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <AnimatePresence>
          {dragging && (
            <motion.div
              className="drop-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              <div className="drop-card">
                <Upload />
                <strong>Drop that PDF right here!</strong>
                <span>Text-based reports up to 25 MB</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {open && <button aria-label="Dismiss menu" className="scrim" onClick={() => toggle(false)} />}

        {/* Seamless integrated sidebar sharing the workspace canvas */}
        <aside inert={!open}>
          <div className="side">
            <div className="brand">
              <FinBadge size={28} />
              <div className="wordmark-sticker">
                finquery<span className="dot">.</span>
              </div>
              <Icon label="Collapse sidebar" onClick={() => toggle(false)}>
                <PanelLeft />
              </Icon>
            </div>
            <nav aria-label="Main navigation">
              <button className="row new" disabled={!!busy} onClick={() => go()}>
                <SquarePen />
                New chat
              </button>
              <button
                className="row side-link"
                onClick={() => {
                  find('');
                  panel('Search chats');
                }}
              >
                <Search />
                Search chats
              </button>
              <button className="row side-link" onClick={() => panel('Financial documents')}>
                <Files />
                Financial documents
              </button>
              <button
                className="row side-link"
                onClick={() => {
                  calculate('net profit margin');
                  panel('Calculator');
                }}
              >
                <Calc />
                Financial tools
              </button>
              <button className="row side-link" onClick={() => panel('Saved conversations')}>
                <Bookmark />
                Saved conversations
              </button>
            </nav>

            <div className="recent flex-1 min-h-0">
              <div className="scroll">
                {grouped.length ? (
                  grouped.map((g) => (
                    <div key={g.label}>
                      <h4>{g.label}</h4>
                      {threadList(g.items)}
                    </div>
                  ))
                ) : (
                  <div className="side-empty">
                    <span>Start asking.</span>
                    <small>Your threads stay saved locally.</small>
                  </div>
                )}
              </div>
            </div>

            <button className="row side-link" onClick={() => panel('Settings')}>
              <Settings2 />
              Settings
            </button>
            <div className="profile">
              <span>LU</span>
              <div>
                Local user
                <small>Money made clear.</small>
              </div>
            </div>
          </div>
        </aside>

        <main className="flex flex-col flex-1 min-w-0">
          <header>
            <div className="flex items-center gap-2 min-w-0">
              {!open && (
                <Icon label="Open sidebar" onClick={() => toggle(true)}>
                  {mobile() ? <Menu /> : <PanelLeft />}
                </Icon>
              )}
              <div className="relative min-w-0">
                <button
                  disabled={!!busy}
                  className="picker"
                  onClick={(e) => {
                    e.stopPropagation();
                    pop(popover === 'reports' ? '' : 'reports');
                  }}
                >
                  <Layers />
                  <span className="truncate">{selected?.name || 'All reports'}</span>
                  <ChevronDown size={15} />
                </button>
                {popover === 'reports' && (
                  <div className="floating reports">
                    <button onClick={() => choose()}>
                      <Layers />
                      All reports {!report && <Check />}
                    </button>
                    {docs
                      .filter((d) => d.status === 'ready')
                      .map((d) => (
                        <button key={d.id} onClick={() => choose(d)}>
                          <FileText />
                          {d.name}
                          {selected === d && <Check />}
                        </button>
                      ))}
                    <button onClick={() => panel('Financial documents')}>
                      <Plus />
                      Manage reports
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-2 ml-auto items-center">
              {active && (
                <Icon
                  label={active.saved ? 'Remove bookmark' : 'Save chat'}
                  onClick={() => patch(active, { saved: active.saved ? 0 : 1 })}
                >
                  <Bookmark fill={active.saved ? 'currentColor' : 'none'} />
                </Icon>
              )}
              <button
                type="button"
                className="icon theme-btn"
                aria-label="Toggle theme"
                onClick={toggleTheme}
              >
                {dark ? <Sun /> : <Moon />}
              </button>
            </div>
          </header>

          <div className={'conversation ' + (empty ? 'welcome' : '')}>
            <AnimatePresence>
              {empty && <WelcomeCollage key="welcome-collage" />}
            </AnimatePresence>

            {!empty && (
              <div
                ref={scroller}
                className="feed"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 100;
                  showDown(!follow.current);
                }}
              >
                <div className="measure">
                  {messages.map((m, i) =>
                    m.role === 'user' ? (
                      <motion.div
                        key={i}
                        className="bubble"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      >
                        {m.body}
                      </motion.div>
                    ) : (
                      <article key={i}>
                        <div className="byline">
                          <FinBadge size={24} />
                          <span className="wordmark-sm">
                            finquery<span className="dot">.</span>
                          </span>
                          {m.model && <small className="model-tag">{m.model}</small>}
                        </div>
                        {renderAssistantBody(m, Boolean(busy && i === messages.length - 1))}
                        {m.calculator && (
                          <button
                            className="secondary mt-3"
                            onClick={() => {
                              calculate(m.calculator!);
                              panel('Calculator');
                            }}
                          >
                            <Calc /> Open calculator
                          </button>
                        )}
                        {m.kind !== 'definition' &&
                          (m.reference || (m.sources && m.sources.length > 0)) && (
                            <div className="sources">
                              {m.reference && (
                                <a className="chip" target="_blank" rel="noreferrer" href={m.reference.url}>
                                  <BookOpen />
                                  {m.reference.name}
                                  <ArrowUpRight />
                                </a>
                              )}
                              {m.sources?.map((s, j) => (
                                <button key={j} className="chip" onClick={() => sourceLink(s)}>
                                  <FileText />
                                  {s.company || s.name} {s.year ? 'FY' + s.year : ''} · p. {s.page}
                                </button>
                              ))}
                            </div>
                          )}
                        {i === messages.length - 1 && m.body && !busy && (
                          <QuickActions
                            message={m}
                            disabled={!!busy}
                            hasUploadedReport={Boolean(selected && !selected.url)}
                            onAsk={(q) => submit(q)}
                            onOpenCalculator={(f) => {
                              calculate(f);
                              panel('Calculator');
                            }}
                            onOpenSource={sourceLink}
                          />
                        )}
                        {m.body && !(busy && i === messages.length - 1) && (
                          <div className="msg-actions">
                            <Icon
                              label="Copy response"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(m.body);
                                  copy(i);
                                  setTimeout(() => copy(-1), 1500);
                                } catch {
                                  warn('Clipboard unavailable. Select the response to copy it.');
                                }
                              }}
                            >
                              {copied === i ? <Check /> : <Copy />}
                            </Icon>
                            {i > 0 && i === messages.length - 1 && (
                              <Icon
                                label="Regenerate response"
                                onClick={() => submit(messages[i - 1].body, true)}
                              >
                                <RotateCcw />
                              </Icon>
                            )}
                          </div>
                        )}
                      </article>
                    ),
                  )}
                </div>
              </div>
            )}

            <div className={'measure relative ' + (empty ? 'welcome-core' : 'active-dock')}>
              <AnimatePresence>
                {empty && (
                  <motion.section
                    key="welcome-hero"
                    className="hero-editorial"
                    aria-label="Welcome to FinQuery AI"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{
                      opacity: 0,
                      y: -18,
                      transition: { duration: 0.24, ease: EASE_EDITORIAL },
                    }}
                    transition={{ duration: 0.3 }}
                  >
                    <MobileWelcomePhotos />
                    <h1>
                      <span className="mask-line">
                        <motion.span
                          className="mask-inner"
                          initial={prefersReduced ? false : { y: '110%' }}
                          animate={{ y: '0%' }}
                          transition={{ duration: 0.56, delay: 0.04, ease: EASE_EDITORIAL }}
                        >
                          Money <span className="hl-lime">talks.</span>
                        </motion.span>
                      </span>
                      <span className="mask-line">
                        <motion.span
                          className="mask-inner"
                          initial={prefersReduced ? false : { y: '110%' }}
                          animate={{ y: '0%' }}
                          transition={{ duration: 0.58, delay: 0.14, ease: EASE_EDITORIAL }}
                        >
                          Let’s make sense of <span className="hl-coral">it.</span>
                        </motion.span>
                      </span>
                    </h1>
                    <motion.p
                      className="hero-sub"
                      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.44, delay: 0.24, ease: EASE_EDITORIAL }}
                    >
                      Ask about company reports, check real ratios, or drop in a PDF — every number cites its page.
                    </motion.p>
                  </motion.section>
                )}
              </AnimatePresence>

              {!empty && down && (
                <Icon
                  label="Scroll to bottom"
                  cls="down"
                  onClick={() => {
                    follow.current = true;
                    scroller.current?.scrollTo({
                      top: scroller.current.scrollHeight,
                      behavior: 'smooth',
                    });
                  }}
                >
                  <ArrowDown />
                </Icon>
              )}

              {error && (
                <p role="alert" className="fq-alert">
                  <span>{error}</span>
                  <Icon label="Dismiss" onClick={() => warn('')}>
                    <X />
                  </Icon>
                </p>
              )}

              <motion.div
                layout="position"
                transition={
                  prefersReduced
                    ? { duration: 0 }
                    : { layout: { type: 'spring', stiffness: 320, damping: 32 } }
                }
                className="composer"
              >
                {progress >= 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    role="status"
                    className="upload-progress"
                  >
                    <span>{uploadStage || 'Processing PDF'} · {progress}%</span>
                    <progress value={progress} max="100" />
                  </motion.div>
                )}
                {selected && (
                  <motion.div
                    initial={{ opacity: 0, y: 4, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    className="chip max-w-full"
                  >
                    <button
                      className="truncate"
                      onClick={() =>
                        sourceLink({
                          report: selected.id,
                          page: 1,
                          name: selected.name,
                          section: '',
                          excerpt: '',
                        })
                      }
                    >
                      <FileText /> {selected.name}
                    </button>
                    <Icon label="Remove attachment" disabled={!!busy} onClick={() => choose()}>
                      <X />
                    </Icon>
                  </motion.div>
                )}
                <textarea
                  value={draft}
                  onChange={(e) => write(e.target.value)}
                  rows={1}
                  aria-label="Ask FinQuery"
                  ref={input}
                  placeholder="Ask me anything about money, companies, or PDFs..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      submit();
                    }
                  }}
                />
                <div className="flex items-center gap-2">
                  <input
                    ref={file}
                    hidden
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => {
                      attach(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    className="tool"
                    disabled={!!busy || progress >= 0}
                    onClick={() => file.current?.click()}
                  >
                    <Paperclip /> Attach PDF
                  </button>
                  <button
                    className="tool"
                    onClick={() => {
                      calculate('net profit margin');
                      panel('Calculator');
                    }}
                  >
                    <Calc /> Calculator
                  </button>
                  {busy ? (
                    <Icon key="stop" cls="send stop" label="Stop generation" onClick={stopGeneration}>
                      <Square fill="currentColor" />
                    </Icon>
                  ) : (
                    <Icon
                      key="send"
                      cls="send"
                      label="Send message"
                      disabled={!draft.trim() || progress >= 0}
                      onClick={() => submit()}
                    >
                      <ArrowUp />
                    </Icon>
                  )}
                </div>
              </motion.div>

              <AnimatePresence>
                {empty && (
                  <motion.div
                    key="welcome-starters"
                    className="starter-strip"
                    aria-label="Suggested questions"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{
                      opacity: 0,
                      y: 10,
                      transition: { duration: 0.22, ease: EASE_EDITORIAL },
                    }}
                  >
                    {BENTO_STARTERS.map((s, idx) => {
                      const I = s.icon;
                      return (
                        <motion.button
                          key={s.id}
                          type="button"
                          disabled={progress >= 0}
                          className={'starter-chip ' + s.tone}
                          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          whileHover={prefersReduced ? undefined : { y: -2 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          transition={{
                            duration: 0.36,
                            delay: 0.28 + 0.055 * idx,
                            ease: EASE_EDITORIAL,
                          }}
                          onClick={() => pick(s.query)}
                        >
                          <span className="starter-icon">
                            <I />
                          </span>
                          <span className="starter-text">
                            <strong>{s.label}</strong>
                            <small>{s.sub}</small>
                          </span>
                        </motion.button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>

              {!empty && !!ctx.companies?.length && (
                <p className="context">
                  {ctx.companies.join(' + ')} · {ctx.scope} ·{' '}
                  {ctx.years?.map((y) => 'FY' + y).join(' / ')}
                </p>
              )}
            </div>
          </div>
          <footer>
            For educational purposes only. Verify financial figures with the original source.
          </footer>
        </main>

        {modal && (
          <Modal
            key={modal}
            title={modal}
            close={() => {
              panel('');
              input.current?.focus();
            }}
            drawer={modal === 'Source preview' || modal === 'Financial documents'}
          >
            {modal === 'Calculator' && <Calculator initial={formula} />}
            {modal === 'Settings' && <Settings prefs={prefs} change={change} />}
            {modal === 'Search chats' && (
              <>
                <input
                  aria-label="Search"
                  placeholder="Search titles and messages"
                  value={search}
                  onChange={(e) => find(e.target.value)}
                />
                {threadList(results, true)}
                {!results.length && <p className="sub">No matching chats.</p>}
              </>
            )}
            {modal === 'Saved conversations' &&
              (threads.some((t) => t.saved) ? (
                threadList(
                  threads.filter((t) => t.saved),
                  true,
                )
              ) : (
                <p className="sub">Use the bookmark in a chat to save it here.</p>
              ))}
            {modal === 'Rename chat' && target && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const title = String(new FormData(e.currentTarget).get('title') || '').trim();
                  if (!title) {
                    warn('Enter a chat title.');
                    return;
                  }
                  patch(target, { title });
                }}
              >
                <input
                  aria-label="Chat title"
                  name="title"
                  maxLength={100}
                  required
                  defaultValue={target.title}
                />
                <button className="primary">Rename</button>
              </form>
            )}
            {modal === 'Delete chat' && target && (
              <>
                <p>Delete “{target.title}” and its messages?</p>
                <button
                  className="danger"
                  onClick={async () => {
                    try {
                      await api('threads/' + target.id, 'DELETE');
                      if (id === target.id) go();
                      panel('');
                      await reload();
                    } catch (e) {
                      warn(formatFriendlyError(String(e)));
                    }
                  }}
                >
                  Delete
                </button>
              </>
            )}
            {modal === 'Delete report' && deleted && (
              <>
                <p>
                  Remove {deleted.name}, its index and related answers? Bundled reports can be restored
                  with setup.
                </p>
                <button
                  className="danger"
                  onClick={async () => {
                    try {
                      await api('reports/' + deleted.id, 'DELETE');
                      panel('');
                      await reload();
                      if (id) await load(id);
                      else if (report === deleted.id) select('');
                    } catch (e) {
                      warn(formatFriendlyError(String(e)));
                    }
                  }}
                >
                  Delete
                </button>
              </>
            )}
            {modal === 'Select a report' &&
              docs
                .filter((d) => d.status === 'ready')
                .map((d) => (
                  <button className="row" key={d.id} onClick={() => choose(d)}>
                    <FileText />
                    {d.name}
                  </button>
                ))}
            {modal === 'Select a report' && (
              <button className="row" onClick={() => file.current?.click()}>
                <Plus />
                Upload PDF
              </button>
            )}
            {modal === 'Financial documents' && (
              <Documents
                docs={docs}
                reload={() => {
                  reload();
                  if (id) load(id);
                }}
                attach={() => file.current?.click()}
                choose={choose}
                preview={sourceLink}
                remove={(d) => {
                  discard(d);
                  panel('Delete report');
                }}
              />
            )}
            {modal === 'Source preview' && source && (
              <Suspense fallback="Opening report…">
                <Pdf source={source} />
              </Suspense>
            )}
          </Modal>
        )}
      </div>
    </MotionConfig>
  );
}
