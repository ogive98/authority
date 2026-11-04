import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { IntentEntityKind } from './intent-action-map';

export type ResolvedIntentEntity = {
  id: string;
  kind: IntentEntityKind;
  label: string;
  code: string;
  score: number;
  source: 'api';
};

export function normalizeIntentText(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
}

@Injectable()
export class IntentEntityResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(
    companyId: string,
    query: string | null,
    kinds: IntentEntityKind[],
    splitSearch = false,
  ): Promise<ResolvedIntentEntity[]> {
    const q = query?.trim();
    if (!q || q.length < 2) return [];
    const terms = splitSearch
      ? [...new Set([q, ...q.split(/\s+/).filter((t) => t.length >= 2)])].slice(
          0,
          8,
        )
      : [q];
    const contains = (value: string) => ({
      contains: value,
      mode: 'insensitive' as const,
    });
    const [customers, suppliers, employees, vehicles] = await Promise.all([
      kinds.includes('customer')
        ? this.prisma.cusCustomer.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: 'ACTIVE',
              OR: terms.flatMap((term) => [
                { code: contains(term) },
                { nickname: contains(term) },
                { party: { legalName: contains(term) } },
              ]),
            },
            select: {
              id: true,
              code: true,
              nickname: true,
              party: { select: { legalName: true } },
            },
            orderBy: { code: 'asc' },
            take: 21,
          })
        : [],
      kinds.includes('supplier')
        ? this.prisma.supSupplier.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: 'ACTIVE',
              OR: terms.flatMap((term) => [
                { code: contains(term) },
                { party: { legalName: contains(term) } },
              ]),
            },
            select: {
              id: true,
              code: true,
              party: { select: { legalName: true } },
            },
            orderBy: { code: 'asc' },
            take: 21,
          })
        : [],
      kinds.includes('employee')
        ? this.prisma.hrEmployee.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: 'ACTIVE',
              OR: terms.flatMap((term) => [
                { matricule: contains(term) },
                { displayName: contains(term) },
              ]),
            },
            select: { id: true, matricule: true, displayName: true },
            orderBy: { matricule: 'asc' },
            take: 21,
          })
        : [],
      kinds.includes('vehicle')
        ? this.prisma.fltVehicle.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: 'ACTIVE',
              OR: terms.flatMap((term) => [
                { code: contains(term) },
                { plate: contains(term) },
              ]),
            },
            select: { id: true, code: true, plate: true },
            orderBy: { code: 'asc' },
            take: 21,
          })
        : [],
    ]);
    const hits = [
      ...customers.map((c) => ({
        id: c.id,
        kind: 'customer' as const,
        label: c.nickname?.trim() || c.party.legalName,
        code: c.code,
      })),
      ...suppliers.map((s) => ({
        id: s.id,
        kind: 'supplier' as const,
        label: s.party.legalName,
        code: s.code,
      })),
      ...employees.map((e) => ({
        id: e.id,
        kind: 'employee' as const,
        label: e.displayName,
        code: e.matricule,
      })),
      ...vehicles.map((v) => ({
        id: v.id,
        kind: 'vehicle' as const,
        label: v.plate,
        code: v.code,
      })),
    ];
    return hits
      .map((hit) => ({
        ...hit,
        score: Math.max(
          ...terms.map((term) => scoreLabel(hit.label, hit.code, term)),
        ),
        source: 'api' as const,
      }))
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  }
}

function scoreLabel(label: string, code: string, query: string): number {
  const q = normalizeIntentText(query);
  return Math.max(
    ...[label, code].map((value) => {
      const text = normalizeIntentText(value);
      if (text === q) return 100;
      if (text.startsWith(q)) return 80;
      return text.includes(q) ? 55 : 0;
    }),
  );
}
