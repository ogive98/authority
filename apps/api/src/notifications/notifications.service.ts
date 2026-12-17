import { tunisDateIso } from "../common/tunis-date";
import { Injectable } from '@nestjs/common';
import {
  AtmRunStatus,
  FinApBillStatus,
  FinDunningStatus,
  FinInstrumentStatus,
  FinInstrumentType,
  FinOpenItemStatus,
  FinPromiseStatus,
  PtlPaymentDeclarationStatus,
  ThuSignalStatus,
  WaInboundStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ExpertiseResolverService } from '../settings/expertise-resolver.service';
import { THUNDER_SIGNAL_TYPES } from '../thunder-core/intel/intel.constants';
import {
  type NotificationPriority,
  type NotificationSource,
  type NotificationType,
} from './notifications.constants';

export type InAppNotificationDto = {
  id: string;
  companyId: string;
  source: string;
  sourceRefId: string | null;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  createdAt: string;
};

type SyncResult = {
  upserted: number;
  reconciled: number;
  items: InAppNotificationDto[];
  unreadCount: number;
};

/** Lot E — short window where concurrent polls reuse one materialization. */
const SYNC_COALESCE_MS = 15_000;

type UpsertCandidate = {
  source: NotificationSource;
  sourceRefId: string | null;
  dedupeKey: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  body: string;
  href: string | null;
};

/**
 * AUTHORITY in-app inbox (D247/D248/D252).
 * Sync materializes métier sources + reconciles stale unread — never invents rates;
 * WA_INBOX = human-gated draft only (no NLP auto-order / CRM).
 */
@Injectable()
export class NotificationsService {
  private readonly syncCache = new Map<
    string,
    { at: number; promise: Promise<SyncResult> }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly expertise: ExpertiseResolverService,
  ) {}

  async list(
    companyId: string,
    opts?: { unreadOnly?: boolean; limit?: number; source?: string },
  ): Promise<{ items: InAppNotificationDto[]; unreadCount: number }> {
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    const where = {
      companyId,
      ...(opts?.unreadOnly ? { readAt: null } : {}),
      ...(opts?.source ? { source: opts.source } : {}),
    };
    const [rows, unreadCount] = await Promise.all([
      this.prisma.coreInAppNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
      this.prisma.coreInAppNotification.count({
        where: { companyId, readAt: null },
      }),
    ]);
    return {
      items: rows.map(serialize),
      unreadCount,
    };
  }

  async markRead(
    companyId: string,
    id: string,
  ): Promise<InAppNotificationDto | null> {
    const row = await this.prisma.coreInAppNotification.findFirst({
      where: { id, companyId },
    });
    if (!row) return null;
    if (row.readAt) return serialize(row);
    const updated = await this.prisma.coreInAppNotification.update({
      where: { id },
      data: { readAt: new Date() },
    });
    return serialize(updated);
  }

  async markAllRead(companyId: string): Promise<{ marked: number }> {
    const res = await this.prisma.coreInAppNotification.updateMany({
      where: { companyId, readAt: null },
      data: { readAt: new Date() },
    });
    return { marked: res.count };
  }

  /**
   * Materialize alerts + auto-mark-read unread rows whose source cleared (D248).
   * Coalesced per company: several tabs polling at once share one run.
   */
  async sync(companyId: string): Promise<SyncResult> {
    const cached = this.syncCache.get(companyId);
    if (cached && Date.now() - cached.at < SYNC_COALESCE_MS) {
      return cached.promise;
    }
    if (this.syncCache.size > 200) {
      for (const [key, entry] of this.syncCache) {
        if (Date.now() - entry.at >= SYNC_COALESCE_MS) {
          this.syncCache.delete(key);
        }
      }
    }
    const promise = this.runSync(companyId).catch((err: unknown) => {
      this.syncCache.delete(companyId);
      throw err;
    });
    this.syncCache.set(companyId, { at: Date.now(), promise });
    return promise;
  }

  private async runSync(companyId: string): Promise<SyncResult> {
    const candidates = await this.collectCandidates(companyId);
    const activeKeys = new Set(candidates.map((c) => c.dedupeKey));
    let upserted = 0;
    // Batch reads: one findMany instead of N findUnique, then createMany +
    // targeted updates. (Was ~2 queries per candidate every client poll.)
    const existingByKey = new Map(
      (
        await this.prisma.coreInAppNotification.findMany({
          where: {
            companyId,
            dedupeKey: { in: candidates.map((c) => c.dedupeKey) },
          },
        })
      ).map((r) => [r.dedupeKey, r]),
    );
    const fresh = candidates.filter((c) => !existingByKey.has(c.dedupeKey));
    if (fresh.length > 0) {
      await this.prisma.coreInAppNotification.createMany({
        data: fresh.map((c) => ({
          companyId,
          source: c.source,
          sourceRefId: c.sourceRefId,
          dedupeKey: c.dedupeKey,
          type: c.type,
          priority: c.priority,
          title: c.title,
          body: c.body,
          href: c.href,
        })),
        skipDuplicates: true,
      });
      upserted = fresh.length;
    }
    const changed = candidates
      .map((c) => ({ c, existing: existingByKey.get(c.dedupeKey) }))
      .filter(
        (
          e,
        ): e is {
          c: UpsertCandidate;
          existing: NonNullable<typeof e.existing>;
        } =>
          Boolean(e.existing) &&
          e.existing!.readAt == null &&
          (e.existing!.title !== e.c.title ||
            e.existing!.body !== e.c.body ||
            e.existing!.href !== e.c.href),
      );
    if (changed.length > 0) {
      await this.prisma.$transaction(
        changed.map(({ c, existing }) =>
          this.prisma.coreInAppNotification.update({
            where: { id: existing.id },
            data: {
              title: c.title,
              body: c.body,
              href: c.href,
              type: c.type,
              priority: c.priority,
            },
          }),
        ),
      );
    }

    const stale = await this.prisma.coreInAppNotification.findMany({
      where: { companyId, readAt: null },
      select: { id: true, dedupeKey: true },
    });
    const staleIds = stale
      .filter((r) => !activeKeys.has(r.dedupeKey))
      .map((r) => r.id);
    let reconciled = 0;
    if (staleIds.length > 0) {
      const res = await this.prisma.coreInAppNotification.updateMany({
        where: { id: { in: staleIds }, companyId },
        data: { readAt: new Date() },
      });
      reconciled = res.count;
    }

    const listed = await this.list(companyId, { limit: 50 });
    return { upserted, reconciled, ...listed };
  }

  private async collectCandidates(
    companyId: string,
  ): Promise<UpsertCandidate[]> {
    const out: UpsertCandidate[] = [];

    const today = utcToday();
    const dueLimit = utcAddDays(today, DUE_SOON_DAYS);

    const [
      decls,
      promises,
      dunnings,
      signals,
      ras,
      tej,
      atmRuns,
      waInbox,
      arDue,
      apDue,
      instrumentsDue,
      maintDue,
    ] = await Promise.all([
      this.prisma.ptlPaymentDeclaration.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: PtlPaymentDeclarationStatus.SUBMITTED,
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: {
          id: true,
          number: true,
          amount: true,
          currency: true,
          customerId: true,
          createdAt: true,
        },
      }),
      this.prisma.finPromiseToPay.findMany({
        where: {
          companyId,
          deletedAt: null,
          OR: [
            { status: FinPromiseStatus.BROKEN },
            {
              status: FinPromiseStatus.OPEN,
              promisedDate: { lt: utcToday() },
            },
          ],
        },
        orderBy: { promisedDate: 'asc' },
        take: 30,
        select: {
          id: true,
          number: true,
          amount: true,
          currency: true,
          promisedDate: true,
          status: true,
          customerId: true,
        },
      }),
      this.prisma.finDunningDraft.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: FinDunningStatus.DRAFT,
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: {
          id: true,
          number: true,
          amountOpen: true,
          currency: true,
          channel: true,
          customerId: true,
        },
      }),
      this.prisma.thuSignal.findMany({
        where: {
          companyId,
          type: {
            in: [
              THUNDER_SIGNAL_TYPES.FinanceCreditPressure,
              THUNDER_SIGNAL_TYPES.ProductionNeedSuggested,
            ],
          },
          status: ThuSignalStatus.OPEN,
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
        select: {
          id: true,
          type: true,
          evidenceJson: true,
          severity: true,
          createdAt: true,
        },
      }),
      this.expertise.getSlot(companyId, 'tax.ras'),
      this.expertise.getSlot(companyId, 'tax.tej'),
      this.prisma.atmRunLog.findMany({
        where: {
          companyId,
          status: {
            in: [AtmRunStatus.PENDING_APPROVAL, AtmRunStatus.SUGGESTED],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          status: true,
          createdAt: true,
          profile: { select: { code: true, name: true } },
        },
      }),
      this.prisma.waInboundMessage.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: {
            in: [WaInboundStatus.OPEN, WaInboundStatus.MATCHED],
          },
        },
        orderBy: { receivedAt: 'desc' },
        take: 30,
        select: {
          id: true,
          fromPhone: true,
          profileName: true,
          bodyText: true,
          status: true,
          receivedAt: true,
        },
      }),
      // Lot C — due dates. A promise already covering the item owns the
      // reminder, so those open items are excluded here.
      this.prisma.finOpenItem.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: { in: [FinOpenItemStatus.OPEN, FinOpenItemStatus.PARTIAL] },
          amountOpen: { gt: 0 },
          dueDate: { not: null, lte: dueLimit },
          promises: { none: { deletedAt: null } },
        },
        orderBy: { dueDate: 'asc' },
        take: 30,
        select: {
          id: true,
          number: true,
          customerId: true,
          amountOpen: true,
          currency: true,
          dueDate: true,
          invoiceId: true,
        },
      }),
      this.prisma.finApBill.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: FinApBillStatus.POSTED,
          dueDate: { not: null, lte: dueLimit },
        },
        orderBy: { dueDate: 'asc' },
        take: 30,
        select: {
          id: true,
          number: true,
          vendorName: true,
          amountTotal: true,
          currency: true,
          dueDate: true,
        },
      }),
      this.prisma.finPaymentInstrument.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: {
            in: [FinInstrumentStatus.RECEIVED, FinInstrumentStatus.DEPOSITED],
          },
          dueDate: { not: null, lte: dueLimit },
        },
        orderBy: { dueDate: 'asc' },
        take: 30,
        select: {
          id: true,
          type: true,
          number: true,
          bankName: true,
          amount: true,
          dueDate: true,
          payment: { select: { currency: true } },
        },
      }),
      this.prisma.mntAsset.findMany({
        where: {
          companyId,
          deletedAt: null,
          nextPreventiveAt: { not: null, lte: dueLimit },
        },
        orderBy: { nextPreventiveAt: 'asc' },
        take: 30,
        select: {
          id: true,
          code: true,
          label: true,
          nextPreventiveAt: true,
        },
      }),
    ]);

    const customerIds = new Set<string>();
    for (const d of decls) customerIds.add(d.customerId);
    for (const p of promises) customerIds.add(p.customerId);
    for (const d of dunnings) customerIds.add(d.customerId);
    for (const o of arDue) customerIds.add(o.customerId);
    for (const s of signals) {
      const evidence = (s.evidenceJson ?? {}) as { customerId?: string };
      if (evidence.customerId) customerIds.add(evidence.customerId);
    }

    const customers =
      customerIds.size === 0
        ? []
        : await this.prisma.cusCustomer.findMany({
            where: {
              companyId,
              id: { in: [...customerIds] },
              deletedAt: null,
            },
            select: {
              id: true,
              code: true,
              party: { select: { legalName: true } },
            },
          });
    const custLabel = new Map(
      customers.map((c) => [
        c.id,
        `${c.code}${c.party?.legalName ? ` · ${c.party.legalName}` : ''}`,
      ]),
    );

    for (const d of decls) {
      const who = custLabel.get(d.customerId) ?? d.customerId.slice(0, 8);
      out.push({
        source: 'PORTAL_PAYMENT_DECL',
        sourceRefId: d.id,
        dedupeKey: `ptl_decl:${d.id}`,
        type: 'task',
        priority: 'p1',
        title: `Déclaration portail ${d.number}`,
        body: `${who} — ${Number(d.amount).toFixed(3)} ${d.currency}. Accuser / rejeter (pas d’auto FinPayment).`,
        href: `/finance/payment-declarations/${d.id}`,
      });
    }

    for (const p of promises) {
      const who = custLabel.get(p.customerId) ?? p.customerId.slice(0, 8);
      out.push({
        source: 'PROMISE_OVERDUE',
        sourceRefId: p.id,
        dedupeKey: `promise_overdue:${p.id}`,
        type: 'warning',
        priority: 'p1',
        title: `Promesse ${p.number} échue`,
        body: `${who} — ${Number(p.amount).toFixed(3)} ${p.currency} · échéance ${tunisDateIso(p.promisedDate)} (${p.status}).`,
        href: `/finance/promises/${p.id}`,
      });
    }

    for (const d of dunnings) {
      const who = custLabel.get(d.customerId) ?? d.customerId.slice(0, 8);
      out.push({
        source: 'DUNNING_READY',
        sourceRefId: d.id,
        dedupeKey: `dunning_draft:${d.id}`,
        type: 'task',
        priority: 'p2',
        title: `Relance prête ${d.number}`,
        body: `${who} — brouillon ${d.channel} · ${Number(d.amountOpen).toFixed(3)} ${d.currency}. Confirm humain requis.`,
        href: `/finance?dunning=${d.id}`,
      });
    }

    for (const s of signals) {
      if (s.type === THUNDER_SIGNAL_TYPES.ProductionNeedSuggested) {
        const evidence = (s.evidenceJson ?? {}) as {
          orderId?: string;
          orderNumber?: string;
        };
        const label =
          evidence.orderNumber ?? evidence.orderId?.slice(0, 8) ?? 'commande';
        out.push({
          source: 'PROD_NEED',
          sourceRefId: s.id,
          dedupeKey: `prod_need:${evidence.orderId ?? s.id}`,
          type: 'task',
          priority: 'p2',
          title: `Besoin production — ${label}`,
          body: 'Commande confirmée. Créer un OF manuellement si nécessaire — pas d’OF auto (D290).',
          href: evidence.orderId ? `/sales/${evidence.orderId}` : '/production',
        });
        continue;
      }
      const evidence = (s.evidenceJson ?? {}) as {
        customerId?: string;
        level?: string;
        ratio?: number;
      };
      if (evidence.level !== 'breach') continue;
      const customerId = evidence.customerId ?? s.id;
      const who = custLabel.get(customerId) ?? `${customerId.slice(0, 8)}…`;
      const pct =
        evidence.ratio != null ? `${Math.round(evidence.ratio * 100)} %` : '—';
      out.push({
        source: 'CREDIT_BREACH',
        sourceRefId: s.id,
        dedupeKey: `credit_breach:${customerId}`,
        type: 'danger',
        priority: 'p0',
        title: `Crédit breach — ${who}`,
        body: `Ratio ${pct}. Revoir limite / AR.`,
        href: evidence.customerId
          ? `/customers/${evidence.customerId}`
          : '/finance',
      });
    }

    if (ras && ras.status === 'PENDING_EXPERT') {
      out.push({
        source: 'RAS_PENDING',
        sourceRefId: null,
        dedupeKey: `ras_pending:${companyId}`,
        type: 'system',
        priority: 'p3',
        title: 'RAS Prefs en attente expert',
        body: 'Slot tax.ras PENDING — aucun taux inventé. Valider en Préférences Expertise.',
        href: '/settings#expertise',
      });
    }

    if (tej && tej.status === 'PENDING_EXPERT') {
      out.push({
        source: 'TEJ_PENDING',
        sourceRefId: null,
        dedupeKey: `tej_pending:${companyId}`,
        type: 'system',
        priority: 'p3',
        title: 'TEJ Prefs en attente expert',
        body: 'Slot tax.tej PENDING — params locaux only, pas de transmission API.',
        href: '/settings#expertise',
      });
    }

    for (const run of atmRuns) {
      const label =
        run.profile?.name ?? run.profile?.code ?? run.id.slice(0, 8);
      out.push({
        source: 'ATM_REVIEW',
        sourceRefId: run.id,
        dedupeKey: `atm_review:${run.id}`,
        type: 'task',
        priority: run.status === AtmRunStatus.PENDING_APPROVAL ? 'p1' : 'p2',
        title: `Automation à revoir — ${label}`,
        body: `Statut ${run.status}. ASSISTED / REQUIRES_APPROVAL — pas de FULL_AUTO.`,
        href: `/automation`,
      });
    }

    for (const msg of waInbox) {
      const snippet = (msg.bodyText ?? msg.profileName ?? msg.fromPhone)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      out.push({
        source: 'WA_INBOX',
        sourceRefId: msg.id,
        dedupeKey: `wa_inbox:${msg.id}`,
        type: 'task',
        priority: msg.status === WaInboundStatus.OPEN ? 'p1' : 'p2',
        title: `WhatsApp ${msg.fromPhone}`,
        body: `${snippet || 'Message entrant'} — créer brouillon AUTHORITY (humain).`,
        href: `/sales/wa-inbox`,
      });
    }

    // --- Lot C: due-date alerts (AR, AP, instruments, preventive maintenance).
    for (const o of arDue) {
      const who = custLabel.get(o.customerId) ?? o.customerId.slice(0, 8);
      const late = isBefore(o.dueDate, today);
      out.push({
        source: 'AR_DUE',
        sourceRefId: o.id,
        dedupeKey: `ar_due:${o.id}`,
        type: late ? 'warning' : 'task',
        priority: late ? 'p1' : 'p2',
        title: late
          ? `Créance ${o.number} en retard`
          : `Créance ${o.number} à échéance`,
        body: dueBody(who, o.amountOpen, o.currency, o.dueDate, late),
        href: o.invoiceId ? `/finance/invoices/${o.invoiceId}` : '/finance',
      });
    }

    for (const b of apDue) {
      const late = isBefore(b.dueDate, today);
      out.push({
        source: 'AP_DUE',
        sourceRefId: b.id,
        dedupeKey: `ap_due:${b.id}`,
        type: late ? 'warning' : 'task',
        priority: late ? 'p1' : 'p2',
        title: late
          ? `Dette fournisseur ${b.number} en retard`
          : `Dette fournisseur ${b.number} à échéance`,
        body: dueBody(b.vendorName, b.amountTotal, b.currency, b.dueDate, late),
        href: `/finance/ap-bills/${b.id}`,
      });
    }

    for (const i of instrumentsDue) {
      const late = isBefore(i.dueDate, today);
      const kind = i.type === FinInstrumentType.CHEQUE ? 'Chèque' : 'Traite';
      const who = i.bankName ? `${kind} · ${i.bankName}` : kind;
      out.push({
        source: 'INSTRUMENT_DUE',
        sourceRefId: i.id,
        dedupeKey: `instrument_due:${i.id}`,
        type: late ? 'warning' : 'task',
        priority: late ? 'p1' : 'p2',
        title: late
          ? `Effet ${i.number} en retard`
          : `Effet ${i.number} à échéance`,
        body: dueBody(
          who,
          i.amount,
          i.payment?.currency ?? 'TND',
          i.dueDate,
          late,
        ),
        href: '/finance/instruments',
      });
    }

    for (const a of maintDue) {
      const late = isBefore(a.nextPreventiveAt, today);
      out.push({
        source: 'MAINT_DUE',
        sourceRefId: a.id,
        dedupeKey: `maint_due:${a.id}`,
        type: late ? 'warning' : 'task',
        priority: late ? 'p1' : 'p2',
        title: late
          ? `Maintenance en retard — ${a.label}`
          : `Maintenance préventive — ${a.label}`,
        body: `${a.code} · prévue le ${dateOnly(a.nextPreventiveAt)}${late ? ' · en retard' : ''}.`,
        href: '/maintenance',
      });
    }

    return out;
  }
}

/** Alert window for upcoming (non-late) due dates, in days. */
const DUE_SOON_DAYS = 3;

function dueBody(
  who: string,
  amount: { toString(): string } | number,
  currency: string,
  dueDate: Date | null,
  late: boolean,
): string {
  return `${who} — ${Number(amount).toFixed(3)} ${currency} · échéance ${dateOnly(dueDate)}${late ? ' · en retard' : ''}.`;
}

function dateOnly(value: Date | null): string {
  return value ? tunisDateIso(value) : '—';
}

function isBefore(value: Date | null, day: Date): boolean {
  return value != null && value.getTime() < day.getTime();
}

function utcAddDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * 86_400_000);
}

function utcToday(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

function serialize(row: {
  id: string;
  companyId: string;
  source: string;
  sourceRefId: string | null;
  type: string;
  priority: string;
  title: string;
  body: string;
  href: string | null;
  readAt: Date | null;
  createdAt: Date;
}): InAppNotificationDto {
  return {
    id: row.id,
    companyId: row.companyId,
    source: row.source,
    sourceRefId: row.sourceRefId,
    type: row.type as NotificationType,
    priority: row.priority as NotificationPriority,
    title: row.title,
    body: row.body,
    href: row.href,
    read: row.readAt != null,
    createdAt: row.createdAt.toISOString(),
  };
}
