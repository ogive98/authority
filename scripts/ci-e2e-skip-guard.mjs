import { readFileSync } from 'node:fs';

// Repair live specs are documented skips (REPAIR_ERP_ENABLED=false); any other skip is a CI lie.
const ALLOWED_SKIP_SUITE = /repair\.e2e-spec\.ts$/;

const reportPath = process.argv[2];

function fail(message) {
  console.error(`e2e skip guard: ${message}`);
  process.exit(1);
}

if (!reportPath) {
  fail('usage: node scripts/ci-e2e-skip-guard.mjs <jest-json-report>');
}

let report;
try {
  report = JSON.parse(readFileSync(reportPath, 'utf8'));
} catch (error) {
  fail(`cannot read report ${reportPath}: ${error.message}`);
}

const suites = report.testResults ?? [];
if (suites.length === 0) {
  fail('no test suite executed');
}

const skipped = [];
const failed = [];
let passed = 0;

for (const suite of suites) {
  for (const assertion of suite.assertionResults ?? []) {
    if (assertion.status === 'passed') {
      passed += 1;
    } else if (assertion.status === 'failed') {
      failed.push({ suite, assertion });
    } else {
      skipped.push({
        file: suite.name,
        title: assertion.fullName ?? assertion.title,
      });
    }
  }
}

const unexpectedSkips = skipped.filter(
  ({ file }) => !ALLOWED_SKIP_SUITE.test(file),
);

console.log(
  `e2e summary: ${passed} passed, ${failed.length} failed, ${skipped.length} skipped, ${suites.length} suites`,
);

for (const { file, title } of skipped) {
  console.log(`  skipped: ${title} (${file})`);
}

for (const { suite, assertion } of failed.slice(0, 20)) {
  console.error(
    `  failed: ${assertion.fullName ?? assertion.title} (${suite.name})`,
  );
  const detail = (assertion.failureMessages ?? [])
    .join('\n')
    .split('\n')
    .slice(0, 15)
    .join('\n');
  if (detail) {
    console.error(detail);
  }
}

if (unexpectedSkips.length > 0) {
  fail(
    `${unexpectedSkips.length} skip(s) outside the repair allowlist — check Redis, database and seed preconditions`,
  );
}
if (failed.length > 0) {
  fail(`${failed.length} failing test(s) — see Jest output or the uploaded report`);
}
