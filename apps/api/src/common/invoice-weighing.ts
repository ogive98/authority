import { ConflictException, NotFoundException } from '@nestjs/common';
import { FinInvoiceStatus, Prisma } from '@prisma/client';

type InvoiceWeighingDb = Pick<
  Prisma.TransactionClient,
  'finInvoice' | '$queryRaw'
>;

type WeighingLine = {
  lineType?: string;
  weighedQty?: Prisma.Decimal | null;
  weighedAt?: Date | null;
  weighedByUserId?: string | null;
  product?: { companyId: string; weighAtInvoicing: boolean } | null;
};

export function invoiceLineNeedsWeight(
  line: WeighingLine,
  companyId: string,
): boolean {
  return (
    line.lineType !== 'TAX' &&
    line.product?.companyId === companyId &&
    line.product.weighAtInvoicing
  );
}

export function invoiceLineHasWeight(line: WeighingLine): boolean {
  return (
    line.weighedQty != null &&
    Number.isFinite(Number(line.weighedQty)) &&
    Number(line.weighedQty) > 0 &&
    line.weighedAt != null &&
    Boolean(line.weighedByUserId)
  );
}

export async function readInvoiceWeighing(
  db: InvoiceWeighingDb,
  companyId: string,
  invoiceId: string,
  lock = false,
) {
  if (lock) {
    await db.$queryRaw(Prisma.sql`
      SELECT id FROM fin_invoice
      WHERE id = ${invoiceId}::uuid AND company_id = ${companyId}::uuid AND deleted_at IS NULL
      FOR UPDATE
    `);
    await db.$queryRaw(Prisma.sql`
      SELECT p.id FROM prd_product p
      JOIN fin_invoice_line l ON l.product_id = p.id
      WHERE l.invoice_id = ${invoiceId}::uuid AND l.company_id = ${companyId}::uuid
        AND p.company_id = ${companyId}::uuid
      ORDER BY p.id FOR SHARE OF p
    `);
  }
  const invoice = await db.finInvoice.findFirst({
    where: { id: invoiceId, companyId, deletedAt: null },
    include: {
      lines: {
        orderBy: { lineNo: 'asc' },
        include: {
          product: { select: { companyId: true, weighAtInvoicing: true } },
        },
      },
    },
  });
  if (!invoice) throw new NotFoundException('Facture introuvable.');
  if (
    invoice.lines.some(
      (line) =>
        line.companyId !== companyId ||
        (line.product && line.product.companyId !== companyId),
    )
  ) {
    throw new ConflictException('Rattachement des lignes de facture invalide.');
  }
  return invoice;
}

export async function assertInvoiceWeighed(
  db: InvoiceWeighingDb,
  companyId: string,
  invoiceId: string,
  lock = false,
): Promise<void> {
  const invoice = await readInvoiceWeighing(db, companyId, invoiceId, lock);
  if (invoice.status !== FinInvoiceStatus.ISSUED) {
    throw new ConflictException(
      'Seule une facture émise peut être comptabilisée ou envoyée.',
    );
  }
  const missing = invoice.lines.filter(
    (line) =>
      invoiceLineNeedsWeight(line, companyId) && !invoiceLineHasWeight(line),
  );
  if (missing.length) {
    throw new ConflictException({
      code: 'FINANCE.INVOICE_WEIGHT_REQUIRED',
      message:
        'Pesée obligatoire : saisissez le poids de chaque produit à pesée avant de comptabiliser ou d’envoyer la facture.',
      lineIds: missing.map((line) => line.id),
    });
  }
}

export function invoiceIdFromAccountingSource(
  sourceId: string | null,
  description: string | null,
): string {
  const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  const match = new RegExp(`^invoice:(${uuid})$`, 'i').exec(
    description?.trim() ?? '',
  );
  if (match) return match[1];
  if (sourceId && new RegExp(`^${uuid}$`, 'i').test(sourceId)) return sourceId;
  throw new ConflictException(
    'Référence de facture requise pour cette écriture comptable.',
  );
}
