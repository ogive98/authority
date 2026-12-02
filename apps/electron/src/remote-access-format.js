'use strict';

function stripTrailingDot(value) {
  return typeof value === 'string' ? value.trim().replace(/\.+$/, '') : '';
}

function parseTailscaleStatus(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch (_) {
      return { error: 'json' };
    }
  }
  if (!data || typeof data !== 'object') {
    return { error: 'json' };
  }

  const self = data.Self && typeof data.Self === 'object' ? data.Self : {};
  const backendState =
    typeof data.BackendState === 'string' && data.BackendState.length > 0
      ? data.BackendState
      : 'Unknown';
  const magicDnsSuffix = stripTrailingDot(data.MagicDNSSuffix);
  const dnsName =
    stripTrailingDot(self.DNSName) ||
    (magicDnsSuffix && typeof self.HostName === 'string' && self.HostName.length > 0
      ? `${self.HostName}.${magicDnsSuffix}`
      : '');
  const ips = Array.isArray(self.TailscaleIPs)
    ? self.TailscaleIPs.filter((ip) => typeof ip === 'string').slice(0, 4)
    : [];

  return {
    backendState,
    running: backendState === 'Running',
    dnsName,
    ips,
    magicDnsSuffix,
  };
}

function accessUrl(dnsName) {
  const name = stripTrailingDot(dnsName);
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(name) || !name.includes('.')) {
    return null;
  }
  return `https://${name}`;
}

function isSafeAccessUrl(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.hostname.includes('.')
    );
  } catch (_) {
    return false;
  }
}

module.exports = {
  stripTrailingDot,
  parseTailscaleStatus,
  accessUrl,
  isSafeAccessUrl,
};
