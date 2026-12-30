import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookOpen,
  ChartNoAxesCombined,
  PanelLeft,
  SquarePen,
  Search,
  Files,
  Settings2,
  Ellipsis,
  Paperclip,
  Calculator as Calc,
  FileText,
  Columns2,
  Square,
  X,
  Check,
  Copy,
  RotateCcw,
  Trash2,
  Pencil,
  ChevronDown,
  Menu,
  Layers,
  Plus,
  Sun,
  Moon,
  ArrowUpRight,
  Percent,
} from 'lucide-react';
import { motion } from 'motion/react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  api,
  stream,
  upload,
  type Context,
  type Thread,
  type Report,
  type Source,
  type Prefs,
  type Message,
} from './api';
import { Icon, Modal, Calculator, Steps, Documents, Settings } from './Panels';
const Chart = lazy(() => import('./Chart')),
  Pdf = lazy(() => import('./Pdf'));
const prompts = [
  ['Explain EBITDA in simple terms.', BookOpen],
  ["Analyse Infosys's financial performance.", ChartNoAxesCombined],
  ['Compare Infosys and TCS revenue growth.', Columns2],
  ['Calculate the net profit margin.', Percent],
  ['Summarise an annual report.', FileText],
] as const;
const mobile = () => window.matchMedia('(max-width:768px)').matches;
const current = () => new URLSearchParams(location.search).get('chat') || '';
function Mark() {
  return <img alt="" src="/mark.svg" width="31" height="31" />;
}

export default function App() {
  const [prefs, preferences] = useState<Prefs>({ theme: 'system', use_model: true });
  const [open, toggle] = useState(() => !mobile()),
    [modal, panel] = useState(''),
    [popover, pop] = useState('');
  const [docs, setDocs] = useState<Report[]>([]),
    [threads, setThreads] = useState<Thread[]>([]);
  const [id, setId] = useState(current),
    [report, select] = useState(''),
    [ctx, context] = useState<Context>({});
  const [messages, setMessages] = useState<Message[]>([]),
    [draft, write] = useState(''),
    [error, warn] = useState('');
  const [busy, status] = useState(''),
    [progress, showProgress] = useState(-1),
    [down, showDown] = useState(false);
  const [source, preview] = useState<Source>(),
    [target, edit] = useState<Thread>(),
    [deleted, discard] = useState<Report>();
  const [copied, copy] = useState(-1),
    [formula, calculate] = useState('net profit margin');
  const [search, find] = useState(''),
    [results, showResults] = useState<Thread[]>([]);
  const file = useRef<HTMLInputElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null),
    follow = useRef(true),
    cancelPath = useRef('');
  const selected = docs.find((d) => d.id === report),
    active = threads.find((t) => t.id === id),
    empty = !messages.length;
  const reload = async () => {
    setDocs(await api('reports'));
    setThreads(await api('threads'));
  };
  const load = async (tid: string) => {
    if (tid) {
      const t = await api<Thread & { messages: Message[]; context: Context }>('threads/' + tid);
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
    load(tid).catch((e) => warn(e.message));
    input.current?.focus();
  };
  useEffect(() => {
    reload().catch(() => warn('Cannot connect to FinQuery. Check the local server.'));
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
          if (ok) warn(String(e));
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
      el.style.height = Math.min(190, el.scrollHeight) + 'px';
    }
  }, [draft]);
  useEffect(() => {
    if (follow.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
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
      warn(String(e));
    }
  };
  const choose = async (r?: Report) => {
    const value = r?.id || '';
    select(value);
    panel('');
    context({});
    input.current?.focus();
    if (id) await api('threads/' + id, 'PATCH', { report: value || null }).catch((e) => warn(String(e)));
  };
  async function patch(t: Thread, v: Partial<Thread>) {
    try {
      await api('threads/' + t.id, 'PATCH', v);
      panel('');
      await reload();
    } catch (e) {
      warn(String(e));
    }
  }
  async function submit(raw = draft, retry = false) {
    const question = raw.trim();
    if (!question || busy || progress >= 0) return;
    const controller = new AbortController();
    abort.current = controller;
    warn('');
    status('Checking sources…');
    follow.current = true;
    const base: Message[] = retry
      ? messages.slice(0, -1)
      : [...messages, { role: 'user', body: question }];
    const update = (v: Partial<Message>) =>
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
        { thread_id: tid, question, request_id, report_ids: report ? [report] : [], regenerate: retry },
        controller.signal,
        (kind, value) => {
          if (kind === 'status') status(String(value));
          if (kind === 'answer') {
            text += value;
            update({ body: text });
          }
          if (kind === 'done') {
            update(value as Message);
            context((value as Message & { context: Context }).context || {});
          }
        },
      );
    } catch (e) {
      update({
        body: controller.signal.aborted ? 'Generation stopped. Response incomplete.' : String(e),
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
    if (path) await api(path, 'POST').catch((e) => warn(String(e)));
  }
  async function attach(f?: File) {
    if (!f) return;
    warn('');
    showProgress(0);
    panel('');
    try {
      let d = await upload(f, showProgress);
      while (d.status === 'processing') {
        await new Promise((r) => setTimeout(r, 500));
        d = await api('reports/' + d.id);
        showProgress(20 + Math.floor(d.progress * 0.8));
      }
      if (d.status !== 'ready') throw Error(d.error);
      await choose(d);
    } catch (e) {
      warn(String(e));
    } finally {
      showProgress(-1);
      reload().catch(() => {});
    }
  }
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
  return (
    <div className={'shell flex ' + (open ? 'expanded' : '')}>
      {open && <button aria-label="Dismiss menu" className="scrim" onClick={() => toggle(false)} />}
      <aside inert={!open}>
        <div className="side">
          <div className="brand">
            <Mark />
            FinQuery <span>AI</span>
            <Icon label="Collapse sidebar" onClick={() => toggle(false)}>
              <PanelLeft />
            </Icon>
          </div>
          <nav>
            <button className="row new" disabled={!!busy} onClick={() => go()}>
              <SquarePen />
              New chat
            </button>
            <button
              className="row"
              onClick={() => {
                find('');
                panel('Search chats');
              }}
            >
              <Search />
              Search chats
            </button>
            <button className="row" onClick={() => panel('Financial documents')}>
              <Files />
              Financial documents
            </button>
            <button className="row" onClick={() => panel('Saved conversations')}>
              <Bookmark />
              Saved conversations
            </button>
          </nav>
          <div className="recent flex-1 min-h-0">
            <h4>Recent chats</h4>
            <div className="scroll">
              {threads.length ? (
                threadList(threads)
              ) : (
                <p className="sub px-3">Your chats will appear here.</p>
              )}
            </div>
          </div>
          <button className="row" onClick={() => panel('Settings')}>
            <Settings2 />
            Settings
          </button>
          <div className="profile">
            <span>LU</span>
            <div>
              Local user<small>On this device</small>
            </div>
          </div>
        </div>
      </aside>
      <main className="flex flex-col flex-1 min-w-0">
        <header>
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
          <div className="flex gap-1 ml-auto">
            {active && (
              <Icon
                label={active.saved ? 'Remove bookmark' : 'Save chat'}
                onClick={() => patch(active, { saved: active.saved ? 0 : 1 })}
              >
                <Bookmark fill={active.saved ? 'currentColor' : 'none'} />
              </Icon>
            )}
            <Icon
              label="Toggle theme"
              onClick={() =>
                change({
                  ...prefs,
                  theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark',
                })
              }
            >
              {dark ? <Sun /> : <Moon />}
            </Icon>
          </div>
        </header>
        <div className={'conversation ' + (empty ? 'welcome' : '')}>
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
                    <div key={i} className="bubble">
                      {m.body}
                    </div>
                  ) : (
                    <article key={i}>
                      <div className="byline">
                        <Mark /> FinQuery AI {m.model && <small>{m.model}</small>}
                      </div>
                      {!m.body ? (
                        <div className="loading" role="status">
                          {busy}
                        </div>
                      ) : (
                        <div className="prose">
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
                      )}
                      {m.chart && (
                        <Suspense fallback="Preparing chart…">
                          <Chart data={m.chart} />
                        </Suspense>
                      )}
                      {!!m.calculations?.length && (
                        <details>
                          <summary>Show calculation{m.calculations.length > 1 ? 's' : ''}</summary>
                          {m.calculations.map((d, j) => (
                            <Steps key={j} d={d} />
                          ))}
                        </details>
                      )}
                      {m.calculator && (
                        <button
                          className="secondary"
                          onClick={() => {
                            calculate(m.calculator!);
                            panel('Calculator');
                          }}
                        >
                          Open calculator
                        </button>
                      )}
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
                      {m.body && !(busy && i === messages.length - 1) && (
                        <div className="flex gap-1 mt-1">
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
          <div className="measure relative">
            {empty && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="intro"
              >
                <Mark />
                <h1>
                  What would you like to know
                  <br /> about <em>finance?</em>
                </h1>
              </motion.div>
            )}
            {!empty && down && (
              <Icon
                label="Scroll to bottom"
                cls="down"
                onClick={() => {
                  follow.current = true;
                  scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
                }}
              >
                <ArrowDown />
              </Icon>
            )}
            {error && (
              <p role="alert" className="flex justify-between">
                {error}
                <Icon label="Dismiss" onClick={() => warn('')}>
                  <X />
                </Icon>
              </p>
            )}
            <div className="composer">
              {progress >= 0 && (
                <div role="status" className="text-sm">
                  Processing PDF · {progress}% <progress value={progress} max="100" />
                </div>
              )}
              {selected && (
                <div className="chip max-w-full">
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
                </div>
              )}
              <textarea
                value={draft}
                onChange={(e) => write(e.target.value)}
                rows={1}
                aria-label="Ask FinQuery"
                ref={input}
                placeholder="Ask about finance or a financial report…"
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
                  <Icon key="stop" cls="send" label="Stop generation" onClick={stopGeneration}>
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
            </div>
            {empty ? (
              <div className="prompts">
                {prompts.map(([q, I]) => (
                  <button disabled={progress >= 0} key={q} onClick={() => pick(q)}>
                    <I />
                    {q.slice(0, -1)}
                  </button>
                ))}
              </div>
            ) : (
              !!ctx.companies?.length && (
                <p className="context">
                  {ctx.companies.join(' + ')} · {ctx.scope} ·{' '}
                  {ctx.years?.map((y) => 'FY' + y).join(' / ')}
                </p>
              )
            )}
          </div>
        </div>
        <footer>
          For educational purposes only. Verify financial information with the original source.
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
                    warn(String(e));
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
                    warn(String(e));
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
  );
}
