import {
  auditEventHash,
  canonicalJson,
  checkpointPayload,
} from './audit-chain';

describe('audit-chain', () => {
  const base = {
    seq: 1n,
    prevHash: '',
    companyId: '11111111-1111-1111-1111-111111111111',
    actorUserId: '22222222-2222-2222-2222-222222222222',
    action: 'shield.vault.encrypt',
    entityType: 'shd_vault_item',
    entityId: '33333333-3333-3333-3333-333333333333',
    occurredAt: '2026-11-18T10:00:00.000Z',
    beforeJson: null,
    afterJson: { b: 2, a: 1 },
    correlationId: null,
  };

  it('sérialise les clés dans un ordre déterministe', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { f: 5, e: 4 }] } })).toBe(
      canonicalJson({ a: { c: [3, { e: 4, f: 5 }], d: 2 }, b: 1 }),
    );
  });

  it('produit une empreinte stable et sensible au contenu', () => {
    const first = auditEventHash(base);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(auditEventHash({ ...base })).toBe(first);
    expect(auditEventHash({ ...base, seq: 2n })).not.toBe(first);
    expect(
      auditEventHash({ ...base, afterJson: { a: 1, b: 3 } }),
    ).not.toBe(first);
  });

  it('dépend de l’empreinte précédente', () => {
    expect(auditEventHash({ ...base, prevHash: 'abc' })).not.toBe(
      auditEventHash(base),
    );
  });

  it('signe un payload de checkpoint stable', () => {
    const one = checkpointPayload({ companyId: 'c1', seq: 7n, hash: 'h' });
    const two = checkpointPayload({ companyId: 'c1', seq: 7n, hash: 'h' });
    expect(one.equals(two)).toBe(true);
    expect(one.toString('utf8')).toContain('checkpoint:v1');
  });
});
