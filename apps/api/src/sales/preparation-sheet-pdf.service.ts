import { HttpStatus, Injectable } from '@nestjs/common';
import { SealedPdfService } from '../doc-seal/sealed-pdf.service';
import { DOC_SEAL_TYPES } from '../doc-seal/doc-seal.constants';
import { InviteSettingsResolver } from '../identity/invite-settings.resolver';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { SalesException } from './sales.exception';
import { SALES_ERROR_CODES } from './sales.constants';
import type {
  SalesPreparationSheet,
  SalesPreparationSheetOrder,
} from './sales.service';

function esc(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtQty(n: number): string {
  return Number(n.toFixed(3)).toString();
}

function parseQty(v: string): number {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

type ArticleTotal = {
  productId: string;
  label: string;
  uom: string | null;
  total: number;
};

function articleTotals(orders: SalesPreparationSheetOrder[]): ArticleTotal[] {
  const map = new Map<string, ArticleTotal>();
  for (const o of orders) {
    for (const l of o.lines) {
      const entry = map.get(l.productId);
      if (entry) {
        entry.total += parseQty(l.qty);
      } else {
        map.set(l.productId, {
          productId: l.productId,
          label: `${l.sku ? `${l.sku} — ` : ''}${l.name ?? 'Article'}`,
          uom: l.uom,
          total: parseQty(l.qty),
        });
      }
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

type ClientArticleTotal = {
  customerId: string;
  customerLabel: string;
  orderCount: number;
  articles: ArticleTotal[];
};

/** Totaux marchandises par client : kg et pièces restent séparés par produit. */
function clientArticleTotals(
  orders: SalesPreparationSheetOrder[],
): ClientArticleTotal[] {
  const byClient = new Map<
    string,
    {
      label: string;
      orderIds: Set<string>;
      articles: Map<string, ArticleTotal>;
    }
  >();
  for (const o of orders) {
    let client = byClient.get(o.customerId);
    if (!client) {
      client = {
        label: o.customerName ?? o.customerCode ?? 'Client',
        orderIds: new Set<string>(),
        articles: new Map<string, ArticleTotal>(),
      };
      byClient.set(o.customerId, client);
    }
    client.orderIds.add(o.orderId);
    for (const l of o.lines) {
      const entry = client.articles.get(l.productId);
      if (entry) {
        entry.total += parseQty(l.qty);
      } else {
        client.articles.set(l.productId, {
          productId: l.productId,
          label: `${l.sku ? `${l.sku} — ` : ''}${l.name ?? 'Article'}`,
          uom: l.uom,
          total: parseQty(l.qty),
        });
      }
    }
  }
  return [...byClient.entries()]
    .map(([customerId, c]) => ({
      customerId,
      customerLabel: c.label,
      orderCount: c.orderIds.size,
      articles: [...c.articles.values()].sort((a, b) =>
        a.label.localeCompare(b.label),
      ),
    }))
    .sort((a, b) => a.customerLabel.localeCompare(b.customerLabel));
}

function driverSectionHtml(
  d: SalesPreparationSheet['drivers'][number],
): string {
  const clientName = (c: (typeof d.clients)[number]) =>
    c.customerName ?? c.customerCode ?? 'Client';
  const rows = d.clients
    .map((c) => {
      const orders = d.orders.filter((o) => o.customerId === c.customerId);
      const numbers = orders.map((o) => o.number).join(', ');
      const head = `<tr class="client"><td colspan="4">${esc(
        clientName(c),
      )} — ${orders.length} cmd${
        numbers ? ` (${esc(numbers)})` : ''
      }</td></tr>`;
      const body = orders
        .flatMap((o) => o.lines)
        .map(
          (l) =>
            `<tr><td>${esc(clientName(c))}</td><td>${esc(
              `${l.sku ? `${l.sku} — ` : ''}${l.name ?? 'Article'}${
                l.uom ? ` (${l.uom})` : ''
              }`,
            )}</td><td class="qty">${esc(l.qty)}${
              l.uom ? ` ${esc(l.uom)}` : ''
            }</td><td class="box"></td></tr>`,
        )
        .join('');
      return head + body;
    })
    .join('');
  const totalsRows = articleTotals(d.orders)
    .map(
      (p) =>
        `<tr><td>${esc(p.label)}</td><td class="qty">${esc(fmtQty(p.total))}${
          p.uom ? ` ${esc(p.uom)}` : ''
        }</td><td class="box"></td></tr>`,
    )
    .join('');
  const clientTotalsRows = clientArticleTotals(d.orders)
    .map((c) => {
      const head = `<tr class="client"><td colspan="3">${esc(
        c.customerLabel,
      )} — ${c.orderCount} cmd</td></tr>`;
      const body = c.articles
        .map(
          (p) =>
            `<tr><td>${esc(p.label)}</td><td class="qty">${esc(
              fmtQty(p.total),
            )}${p.uom ? ` ${esc(p.uom)}` : ''}</td><td class="box"></td></tr>`,
        )
        .join('');
      return head + body;
    })
    .join('');
  return `<section class="driver">
<h2>Feuille de préparation — Livreur : ${esc(d.driverLabel)}</h2>
<table>
<thead><tr><th>Client</th><th>Produit commandé</th><th class="qty">Quantité</th><th class="box">Préparateur — poids / disponible / observation</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<h3>Totaux par client</h3>
<table>
<thead><tr><th>Produit</th><th class="qty">Total</th><th class="box">Pesé / écart</th></tr></thead>
<tbody>${clientTotalsRows}</tbody>
</table>
<h3>Total des articles commandés — tous clients</h3>
<table>
<thead><tr><th>Article</th><th class="qty">Total</th><th class="box">Pesé / écart</th></tr></thead>
<tbody>${totalsRows}</tbody>
</table>
<div class="signatures"><span>Préparateur : ______________</span><span>Signature livreur : ______________</span></div>
</section>`;
}

/** Feuille générale de la journée — tous clients, tous livreurs (production). */
function generalSectionHtml(sheet: SalesPreparationSheet): string {
  const byProduct = new Map<
    string,
    { label: string; uom: string | null; perDriver: string[]; total: number }
  >();
  for (const d of sheet.drivers) {
    for (const p of articleTotals(d.orders)) {
      let entry = byProduct.get(p.productId);
      if (!entry) {
        entry = { label: p.label, uom: p.uom, perDriver: [], total: 0 };
        byProduct.set(p.productId, entry);
      }
      entry.perDriver.push(`${d.driverLabel} ${fmtQty(p.total)}${p.uom ?? ''}`);
      entry.total += p.total;
    }
  }
  const rows = [...byProduct.values()]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map(
      (p) =>
        `<tr><td>${esc(p.label)}</td><td class="small">${esc(
          p.perDriver.join(' · '),
        )}</td><td class="qty">${esc(fmtQty(p.total))}${
          p.uom ? ` ${esc(p.uom)}` : ''
        }</td><td class="box"></td></tr>`,
    )
    .join('');
  return `<section class="general">
<h2>Feuille de préparation générale — Production</h2>
<p class="sub">Toutes les commandes du jour — tous clients, tous livreurs. La production prépare les totaux par article.</p>
<table>
<thead><tr><th>Article</th><th>Par livreur</th><th class="qty">Total</th><th class="box">Préparateur — poids / observation</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<div class="signatures"><span>Préparateur : ______________</span><span>Responsable production : ______________</span></div>
</section>`;
}

const CSS = `
@page { size: A4 portrait; margin: 10mm; }
html, body { margin: 0; }
body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; padding: 6mm; }
h1 { font-size: 14pt; margin: 0; }
h2 { font-size: 12pt; margin: 0 0 2mm; }
h3 { font-size: 10pt; margin: 3mm 0 1mm; text-transform: uppercase; }
.sub { font-size: 9pt; color: #333; margin: 1mm 0 4mm; }
section.driver, section.general { page-break-after: always; }
section:last-of-type { page-break-after: auto; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; }
th, td { border: 1px solid #000; padding: 2mm 2.5mm; text-align: left; vertical-align: top; }
th { font-size: 8.5pt; text-transform: uppercase; }
th.qty, td.qty { text-align: right; white-space: nowrap; width: 20mm; }
th.box, td.box { width: 42mm; height: 8mm; }
td.small { font-size: 9pt; }
tr.client td { background: #eee; font-weight: 700; }
.signatures { display: flex; justify-content: space-between; gap: 8mm; font-size: 9pt; margin-top: 4mm; }
`;

export type PreparationSheetPdfMode = 'all' | 'driver' | 'general';

/**
 * D339 — rendu PDF de la feuille de préparation (livreurs + feuille générale
 * production) et envoi email avec le PDF en pièce jointe.
 */
@Injectable()
export class PreparationSheetPdfService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sealedPdf: SealedPdfService,
    private readonly mail: MailService,
    private readonly inviteSettings: InviteSettingsResolver,
  ) {}

  renderHtml(
    sheet: SalesPreparationSheet,
    mode: PreparationSheetPdfMode = 'all',
    driverId?: string | null,
  ): string {
    const date = sheet.date ?? new Date().toISOString().slice(0, 10);
    const drivers = sheet.drivers.filter((d) => d.orders.length > 0);
    let body: string;
    let h1: string;
    if (mode === 'general') {
      body = generalSectionHtml(sheet);
      h1 = 'Feuille de préparation générale — AUTHORITY';
    } else if (mode === 'driver' && driverId) {
      const d =
        drivers.find(
          (x) => (x.driverId ?? `__free__${x.driverLabel}`) === driverId,
        ) ?? drivers.find((x) => x.driverId === driverId);
      body = d ? driverSectionHtml(d) : '<p>Aucune commande.</p>';
      h1 = `Feuille de préparation — AUTHORITY — ${d?.driverLabel ?? ''}`;
    } else {
      const sections = drivers.map((d) => driverSectionHtml(d)).join('');
      body = `${sections || '<p>Aucune commande confirmée.</p>'}${generalSectionHtml(sheet)}`;
      h1 = 'Feuilles de préparation — AUTHORITY';
    }
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8" />
<title>${esc(h1)}</title>
<style>${CSS}</style>
</head>
<body>
<h1>${esc(h1)}</h1>
<p class="sub">Date : ${esc(date)} · Commandes confirmées · Le préparateur renseigne la case vide (poids réel, disponibilité, observation).</p>
${body}
</body>
</html>`;
  }

  async renderPdf(
    sheet: SalesPreparationSheet,
    companyId: string,
    actorUserId: string | null,
    mode: PreparationSheetPdfMode = 'all',
    driverId?: string | null,
  ): Promise<Buffer> {
    const html = this.renderHtml(sheet, mode, driverId);
    const day = sheet.date ?? new Date().toISOString().slice(0, 10);
    const variant =
      mode === 'driver' && driverId
        ? `-driver-${driverId}`
        : mode === 'general'
          ? '-generale'
          : '';
    return this.sealedPdf.renderSealed({
      html,
      companyId,
      docNumber: `PREPA-${day}${variant}`,
      docType: DOC_SEAL_TYPES.PREPARATION_SHEET,
      moduleRef: `PREPA-${day}`,
      issuedByUserId: actorUserId,
      templateModel: {
        sheet,
        mode,
        driverId: driverId ?? null,
        docNumber: `PREPA-${day}${variant}`,
        notes: '',
      },
    });
  }

  /** D339 — envoi de la feuille d'un livreur par email, PDF en pièce jointe. */
  async sendByEmail(params: {
    companyId: string;
    sheet: SalesPreparationSheet;
    employeeId: string;
  }): Promise<{ to: string; driverLabel: string; date: string }> {
    const { companyId, sheet, employeeId } = params;
    const emp = await this.prisma.hrEmployee.findFirst({
      where: { id: employeeId, companyId, deletedAt: null },
      include: { user: { select: { email: true } } },
    });
    if (!emp) {
      throw new SalesException(
        SALES_ERROR_CODES.NOT_FOUND,
        'Employé introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    const to = emp.email?.trim() || emp.user?.email?.trim() || '';
    if (!to) {
      throw new SalesException(
        SALES_ERROR_CODES.PREPARATION_SEND_NO_RECIPIENT,
        "L'employé n'a pas d'adresse email (fiche HR ni compte utilisateur).",
        HttpStatus.CONFLICT,
      );
    }

    const driverLabel =
      sheet.drivers.find((d) => d.driverId === employeeId)?.driverLabel ??
      emp.displayName;
    const date = sheet.date ?? new Date().toISOString().slice(0, 10);

    const cfg = await this.inviteSettings.resolve(companyId);
    if (!this.mail.isConfigured(cfg.smtp)) {
      throw new SalesException(
        SALES_ERROR_CODES.PREPARATION_SEND_SMTP_MISSING,
        'SMTP non configuré (Préférences → Envois).',
        HttpStatus.CONFLICT,
      );
    }

    const buffer = await this.renderPdf(
      sheet,
      companyId,
      employeeId,
      'driver',
      employeeId,
    );
    const filename = `feuille-preparation-${driverLabel}-${date}.pdf`.replace(
      /\s+/g,
      '-',
    );
    const goods = articleTotals(
      sheet.drivers.find((d) => d.driverId === employeeId)?.orders ??
        sheet.drivers.flatMap((d) => d.orders),
    )
      .map(
        (p) => `- ${p.label} : ${fmtQty(p.total)}${p.uom ? ` ${p.uom}` : ''}`,
      )
      .join('\n');
    await this.mail.send(
      {
        to,
        subject: `Feuille de préparation — ${driverLabel} — ${date}`,
        text: `Bonjour ${emp.displayName},\n\nVeuillez trouver ci-joint votre feuille de préparation du ${date} (PDF).\n\nMarchandises à préparer :\n${goods}\n\nCordialement,\nAUTHORITY`,
        attachments: [{ filename, content: buffer }],
      },
      cfg.smtp,
    );
    return { to, driverLabel, date };
  }
}
