export type Thread = { id: string; title: string; saved: number; report?: string; updated?: number };
export type Report = {
  id: string;
  name: string;
  company?: string;
  url?: string;
  pages: number;
  status: string;
  stage?: string;
  error?: string;
  progress: number;
  verified: number;
  extracted?: number;
};
export type Source = {
  report: string;
  page: number;
  year?: number;
  scope?: string;
  section: string;
  excerpt: string;
  name: string;
  company?: string;
  box?: number[];
  label?: string;
  metric?: string;
  value?: string;
  original?: string;
  unit?: string;
  fact?: number;
};
export type Detail = {
  name: string;
  inputs: Record<string, string>;
  steps: string[];
  formula: string;
  result: string;
  scale: string;
  year?: number;
  company?: string;
  substitution?: string;
  unit?: string;
  value?: string;
};
export type ChartData = {
  points: { name: string; value: number }[];
  unit: string;
  label: string;
  line: boolean;
};
export type Message = {
  role: 'user' | 'assistant';
  body: string;
  sources?: Source[];
  reference?: { name: string; url: string };
  chart?: ChartData;
  calculations?: Detail[];
  model?: string;
  calculator?: string;
  kind?: string;
};
export type Context = {
  companies?: string[];
  scope?: string;
  years?: number[];
  metric?: string;
  operation?: string;
  chart?: boolean;
};
export type Prefs = { theme: 'light' | 'dark' | 'system'; use_model: boolean };
export type Review = Source & {
  id: number;
  metric: string;
  value: string;
  unit: string;
  status: string;
  original: string;
};
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const form = data instanceof FormData;
  const res = await fetch('/api/' + path, {
    method,
    headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ? data : JSON.stringify(data),
  });
  const raw = await res.text();
  let result: { detail?: string | { msg?: string }[] } = {};
  try {
    result = raw ? JSON.parse(raw) : {};
  } catch {
    if (!res.ok) throw Error(`Request failed (${res.status}). Check the local server.`);
  }
  if (!res.ok)
    throw Error(
      typeof result.detail === 'string'
        ? result.detail
        : result.detail?.[0]?.msg || `Request failed (${res.status})`,
    );
  return result as T;
}
export function upload(file: File, progress: (n: number) => void): Promise<Report> {
  return new Promise((resolve, reject) => {
    const body = new FormData();
    body.append('file', file);
    const request = new XMLHttpRequest();
    request.open('POST', '/api/reports');
    request.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) progress(Math.round((20 * e.loaded) / e.total));
    };
    request.onload = () => {
      try {
        const r = JSON.parse(request.responseText);
        if (request.status === 202) resolve(r);
        else reject(Error(r.detail));
      } catch {
        reject(Error('Upload failed'));
      }
    };
    request.onerror = () => reject(Error('Upload interrupted'));
    request.send(body);
  });
}
export async function stream(
  data: unknown,
  signal: AbortSignal,
  update: (type: string, v: string | Message) => void,
) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const raw = await res.text();
    let detail = `Request failed (${res.status})`;
    try {
      const parsed = raw ? JSON.parse(raw) : {};
      if (typeof parsed.detail === 'string') detail = parsed.detail;
    } catch {
      // Non-JSON error body; keep status-based message.
    }
    throw Error(detail);
  }
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const handle = (line: string) => {
    if (!line.trim()) return;
    const e = JSON.parse(line);
    if (e.type === 'error') throw Error(e.text);
    update(e.type, e.message ?? e.text);
  };
  let buffer = '';
  while (true) {
    const r = await reader.read();
    if (r.done) break;
    buffer += r.value;
    const parts = buffer.split('\n');
    buffer = parts.pop()!;
    for (const line of parts) handle(line);
  }
  handle(buffer);
}
