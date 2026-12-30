import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import App from './App';
import { ComparisonSummary, MetricCard, QuickActions, formatDecimalIndian } from './Cards';
import { api, stream, upload } from './api';

vi.mock('./api', () => ({ api: vi.fn(), stream: vi.fn(), upload: vi.fn() }));
beforeEach(() => {
  window.history.replaceState({}, '', '/');
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.mocked(api).mockImplementation(async (path, method, data) => {
    if (path === 'settings') return data || { theme: 'light', use_model: true };
    if (path === 'threads' && method === 'POST') return { id: 'current' };
    if (path === 'reports/demo') return { id: 'demo', status: 'ready', progress: 100 };
    if (path === 'reports') return [{ id: 'demo', name: 'Annual.pdf', verified: 1, status: 'ready' }];
    return [];
  });
  vi.mocked(stream).mockImplementation(async (_, __, update) =>
    update('done', { role: 'assistant', body: 'Test result' }),
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it('supports multiline drafts and Enter to send', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByLabelText('Ask FinQuery'), 'one{Shift>}{Enter}{/Shift}two{Enter}');
  await screen.findByText('Test result');
  expect(stream).toHaveBeenCalledWith(
    expect.objectContaining({ question: 'one\ntwo' }),
    expect.anything(),
    expect.anything(),
  );
});
it('collapses and restores navigation', async () => {
  render(<App />);
  await userEvent.click(screen.getByLabelText('Collapse sidebar'));
  await userEvent.click(screen.getByLabelText('Open sidebar'));
  expect(document.querySelector('aside')?.hasAttribute('inert')).toBe(false);
});
it('persists appearance', async () => {
  render(<App />);
  await userEvent.click(screen.getByLabelText('Toggle theme'));
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
});
it('can attach and remove a processed report', async () => {
  vi.mocked(upload).mockResolvedValue({
    id: 'demo',
    name: 'Annual.pdf',
    progress: 0,
    pages: 1,
    status: 'processing',
    verified: 0,
  });
  render(<App />);
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: { files: [new File(['x'], 'Annual.pdf')] },
  });
  await userEvent.click(await screen.findByLabelText('Remove attachment'));
  expect(screen.queryByLabelText('Remove attachment')).toBeNull();
});
it('opens calculator and validates the requested operation', async () => {
  vi.mocked(api).mockImplementation(async (path) =>
    path === 'calculations'
      ? { 'net profit margin': { fields: ['profit', 'revenue'], formula: 'profit divided by revenue' } }
      : path === 'settings'
        ? { theme: 'light', use_model: true }
        : [],
  );
  render(<App />);
  await userEvent.click(screen.getByText('Calculator'));
  expect(await screen.findByText('profit divided by revenue')).toBeTruthy();
});
it('prefers verified value over stale original text and handles Indian formatting', () => {
  expect(formatDecimalIndian('162990')).toBe('1,62,990');
  expect(formatDecimalIndian('-1234567.50')).toBe('-12,34,567.5');
  expect(formatDecimalIndian('123456789012345678')).toBe('1,23,45,67,89,01,23,45,678');
  render(
    <MetricCard
      source={{
        report: 'custom',
        page: 2,
        name: 'Custom.pdf',
        section: 'Results',
        excerpt: 'Revenue 120',
        metric: 'revenue',
        original: '120',
        value: '125',
        unit: 'crore',
        year: 2025,
        scope: 'consolidated',
        company: 'CustomCo',
      }}
      onOpenSource={() => {}}
    />,
  );
  expect(screen.getByLabelText('₹125')).toBeTruthy();
  expect(screen.queryByLabelText('₹120')).toBeNull();
});
it('uses pp for percentage comparison leads and hides issuer quick actions on uploads', () => {
  render(
    <>
      <ComparisonSummary
        label="Revenue growth"
        unit="%"
        points={[
          { name: 'Infosys FY2025', value: 6.06 },
          { name: 'TCS FY2025', value: 5.99 },
        ]}
      />
      <QuickActions
        message={{ role: 'assistant', kind: 'definition', body: '**EBITDA**\n\nDef.\n\n**Illustration** · Ex.' }}
        disabled={false}
        hasUploadedReport
        onAsk={() => {}}
        onOpenCalculator={() => {}}
        onOpenSource={() => {}}
      />
    </>,
  );
  expect(screen.getByText(/leads by 0\.07 pp\./)).toBeTruthy();
  expect(screen.queryByText(/Infosys FY25 overview/)).toBeNull();
});
it('renders full body text when verified response carries multiple sources without a chart', async () => {
  vi.mocked(stream).mockImplementationOnce(async (_, __, update) =>
    update('done', {
      role: 'assistant',
      kind: 'verified',
      body: '**Infosys** · Consolidated\n\nRevenue was **₹1,62,990 crore**.\n\n**Report commentary** · Demand remained resilient.',
      sources: [
        { report: 'infosys', page: 31, name: 'Infosys.pdf', section: 'Board report', excerpt: '1,62,990', company: 'Infosys', metric: 'revenue', value: '162990', unit: 'crore', year: 2025, scope: 'consolidated' },
        { report: 'infosys', page: 42, name: 'Infosys.pdf', section: 'MD&A', excerpt: 'Demand remained resilient.', company: 'Infosys' },
      ],
    }),
  );
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByLabelText('Ask FinQuery'), 'Why did Infosys revenue grow?{Enter}');
  expect(await screen.findByText(/Demand remained resilient\./)).toBeTruthy();
});
