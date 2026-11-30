import {
  PRINT_MAX_ATTEMPTS,
  PRINT_RETRY_BASE_MS,
  PRINT_RETRY_MAX_MS,
  parseAgentRoutes,
  printRetryDelayMs,
  printShouldRetry,
  resolveAgentPrinter,
} from './print.constants';

describe('print agent routing', () => {
  it('keeps a printer chosen on the job', () => {
    expect(
      resolveAgentPrinter({
        jobPrinterName: 'TSC MH241',
        templateId: 'tpl-1',
        routes: [{ templateId: 'tpl-1', printerName: 'Zebra B' }],
        defaultPrinter: 'Default',
      }),
    ).toBe('TSC MH241');
  });

  it('routes by template before falling back to the station default', () => {
    const routes = [{ templateId: 'tpl-client', printerName: 'TSC Client' }];
    expect(
      resolveAgentPrinter({
        jobPrinterName: null,
        templateId: 'tpl-client',
        routes,
        defaultPrinter: 'Default',
      }),
    ).toBe('TSC Client');
    expect(
      resolveAgentPrinter({
        jobPrinterName: undefined,
        templateId: 'tpl-other',
        routes,
        defaultPrinter: 'Default',
      }),
    ).toBe('Default');
  });

  it('returns null when nothing is configured', () => {
    expect(
      resolveAgentPrinter({
        jobPrinterName: null,
        templateId: 'tpl',
        routes: [],
        defaultPrinter: '  ',
      }),
    ).toBeNull();
  });

  it('ignores malformed route payloads', () => {
    expect(parseAgentRoutes(null)).toEqual([]);
    expect(
      parseAgentRoutes([
        { templateId: 'a', printerName: 'P1' },
        { templateId: '', printerName: 'P2' },
        { printerName: 'P3' },
        { templateId: 'b', printerName: 42 },
        'nope',
      ]),
    ).toEqual([{ templateId: 'a', printerName: 'P1' }]);
  });
});

describe('print retry policy', () => {
  it('backs off exponentially up to the cap', () => {
    expect(printRetryDelayMs(1)).toBe(PRINT_RETRY_BASE_MS);
    expect(printRetryDelayMs(2)).toBe(PRINT_RETRY_BASE_MS * 2);
    expect(printRetryDelayMs(10)).toBe(PRINT_RETRY_MAX_MS);
    expect(printRetryDelayMs(0)).toBe(PRINT_RETRY_BASE_MS);
  });

  it('retries only under the attempt budget', () => {
    expect(printShouldRetry(1)).toBe(true);
    expect(printShouldRetry(PRINT_MAX_ATTEMPTS - 1)).toBe(true);
    expect(printShouldRetry(PRINT_MAX_ATTEMPTS)).toBe(false);
    expect(printShouldRetry(PRINT_MAX_ATTEMPTS + 1)).toBe(false);
  });
});
