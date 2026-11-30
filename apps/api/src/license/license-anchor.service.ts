import { Injectable } from '@nestjs/common';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface LicenseAnchorSnapshot {
  /** Earliest demo start ever observed on this machine (ISO). */
  demoStartedAt: string | null;
  /** Latest time the app was seen running (ISO). */
  lastSeenAt: string | null;
  /** True when the system clock went backwards since lastSeenAt. */
  clockAnomaly: boolean;
}

interface AnchorFileState {
  demoStartedAt?: string | null;
  lastSeenAt?: string | null;
}

interface AnchorState {
  demoStartedAt: string | null;
  lastSeenAt: string | null;
}

const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const TOUCH_INTERVAL_MS = 30 * 60 * 1000;
const REG_PATH = 'HKCU\\Software\\AUTHORITY\\License';

/**
 * Multi-location anchor for the free trial: DB row plus files under
 * %PROGRAMDATA% / %APPDATA% and the HKCU registry, so reinstalling the app or
 * wiping one location does not reopen the demo.
 */
@Injectable()
export class LicenseAnchorService {
  private readonly filePaths = resolveAnchorPaths();

  snapshot(now = new Date()): LicenseAnchorSnapshot {
    const state = this.merge(this.readAll());
    const lastSeenMs = state.lastSeenAt ? Date.parse(state.lastSeenAt) : null;
    return {
      demoStartedAt: state.demoStartedAt,
      lastSeenAt: state.lastSeenAt,
      clockAnomaly:
        lastSeenMs !== null && now.getTime() + CLOCK_TOLERANCE_MS < lastSeenMs,
    };
  }

  hasPriorDemo(): boolean {
    return Boolean(this.snapshot().demoStartedAt);
  }

  recordDemoStart(at = new Date()): void {
    const current = this.merge(this.readAll());
    this.persist({
      demoStartedAt: earliestDate(current.demoStartedAt, at.toISOString()),
      lastSeenAt: current.lastSeenAt,
    });
  }

  touch(now = new Date()): void {
    const current = this.merge(this.readAll());
    const lastSeenMs = current.lastSeenAt
      ? Date.parse(current.lastSeenAt)
      : null;
    const stale =
      lastSeenMs === null ||
      now.getTime() - lastSeenMs > TOUCH_INTERVAL_MS ||
      // Record the regression too, so the anomaly stays detectable.
      now.getTime() + CLOCK_TOLERANCE_MS < lastSeenMs;
    if (!stale) {
      return;
    }
    this.persist({
      demoStartedAt: current.demoStartedAt,
      lastSeenAt: now.toISOString(),
    });
  }

  private readAll(): AnchorState[] {
    const states: AnchorState[] = [];
    for (const file of this.filePaths) {
      states.push(readAnchorFile(file));
    }
    states.push(readRegistryAnchor());
    return states;
  }

  private merge(states: AnchorState[]): AnchorState {
    return {
      demoStartedAt: earliestDate(...states.map((s) => s.demoStartedAt)),
      lastSeenAt: latestDate(...states.map((s) => s.lastSeenAt)),
    };
  }

  private persist(state: AnchorState): void {
    const body = JSON.stringify(
      { demoStartedAt: state.demoStartedAt, lastSeenAt: state.lastSeenAt },
      null,
      2,
    );
    for (const file of this.filePaths) {
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, body, 'utf8');
      } catch {
        // Best effort: ProgramData may be read-only for this user.
      }
    }
    if (process.platform !== 'win32') {
      return;
    }
    const args = ['add', REG_PATH, '/f'];
    if (state.demoStartedAt) {
      args.push(
        '/v',
        'DemoStartedAt',
        '/t',
        'REG_SZ',
        '/d',
        state.demoStartedAt,
      );
    }
    if (state.lastSeenAt) {
      args.push('/v', 'LastSeenAt', '/t', 'REG_SZ', '/d', state.lastSeenAt);
    }
    try {
      spawnSync('reg', args, { windowsHide: true, timeout: 5000 });
    } catch {
      // Registry writes are best effort as well.
    }
  }
}

function resolveAnchorPaths(): string[] {
  const paths: string[] = [];
  const programData = process.env.PROGRAMDATA;
  if (programData) {
    paths.push(join(programData, 'AUTHORITY', 'license-anchor.json'));
  }
  const appData = process.env.APPDATA;
  if (appData) {
    paths.push(join(appData, 'AUTHORITY', 'license-anchor.json'));
  }
  return paths;
}

function readAnchorFile(file: string): AnchorState {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as AnchorFileState;
    return {
      demoStartedAt: validIso(raw.demoStartedAt),
      lastSeenAt: validIso(raw.lastSeenAt),
    };
  } catch {
    return { demoStartedAt: null, lastSeenAt: null };
  }
}

function readRegistryAnchor(): AnchorState {
  if (process.platform !== 'win32') {
    return { demoStartedAt: null, lastSeenAt: null };
  }
  try {
    const result = spawnSync('reg', ['query', REG_PATH], {
      windowsHide: true,
      timeout: 5000,
      encoding: 'utf8',
    });
    const output = result.stdout ?? '';
    return {
      demoStartedAt: validIso(registryValue(output, 'DemoStartedAt')),
      lastSeenAt: validIso(registryValue(output, 'LastSeenAt')),
    };
  } catch {
    return { demoStartedAt: null, lastSeenAt: null };
  }
}

function registryValue(output: string, name: string): string | null {
  const match = output.match(
    new RegExp(`${name}\\s+REG_SZ\\s+([^\\r\\n]+)`, 'i'),
  );
  return match ? match[1].trim() : null;
}

function validIso(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    return null;
  }
  return value;
}

function earliestDate(...values: (string | null)[]): string | null {
  let result: string | null = null;
  let min = Number.POSITIVE_INFINITY;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (Number.isNaN(ms)) continue;
    if (ms < min) {
      min = ms;
      result = value;
    }
  }
  return result;
}

function latestDate(...values: (string | null)[]): string | null {
  let result: string | null = null;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (Number.isNaN(ms)) continue;
    if (ms > max) {
      max = ms;
      result = value;
    }
  }
  return result;
}
