'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// Require a complete whoami CSV row, never an embedded SID or account name.
function parseWhoamiSid(output) {
  if (typeof output !== 'string' || output.length > 4096) return null;
  const row = /^"(?:[^"\x00-\x1f\x7f]|"")+","(S-1-(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*)){1,15})"$/.exec(output.trim());
  if (!row) return null;
  const sid = row[1];
  const [, , authority, ...subAuthorities] = sid.split('-');
  if (Number(authority) > 281474976710655) return null;
  if (subAuthorities.some((value) => Number(value) > 4294967295)) return null;
  return sid;
}

function createOwnerAccountGuard({
  userDataDir,
  platform = process.platform,
  systemRoot = process.env.SystemRoot,
  readFileSync = fs.readFileSync,
  runWhoami = execFileSync,
}) {
  let identityResolved = false;
  let currentSid = null;

  return function ownerAccountAllowed() {
    if (platform !== 'win32') return false;
    try {
      const ownerSid = parseWhoamiSid(
        readFileSync(path.join(userDataDir(), 'owner.sid'), 'utf8'),
      );
      if (!ownerSid) return false;

      // Cache identity only: changing the owner record must revoke access immediately.
      if (!identityResolved) {
        identityResolved = true;
        if (typeof systemRoot !== 'string' || !/^[a-z]:[\\/]/i.test(systemRoot)) {
          return false;
        }
        currentSid = parseWhoamiSid(runWhoami(
          path.win32.join(systemRoot, 'System32', 'whoami.exe'),
          ['/user', '/fo', 'csv', '/nh'],
          {
            encoding: 'utf8',
            shell: false,
            windowsHide: true,
            timeout: 5000,
            maxBuffer: 4096,
          },
        ));
      }
      return currentSid !== null && ownerSid === currentSid;
    } catch {
      return false;
    }
  };
}

module.exports = { createOwnerAccountGuard, parseWhoamiSid };
