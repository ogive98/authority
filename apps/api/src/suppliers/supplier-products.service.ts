import { tunisDateIso } from '../common/tunis-date';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { isUUID, validateSync } from 'class-validator';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import { SUPPLIERS_EVENT_TYPES } from './suppliers.constants';
import {
  AppendSupplierPriceDto,
  CreateSupplierProductDto,
  SupplierPriceInputDto,
  SupplierProductsQueryDto,
  UpdateSupplierProductDto,
} from './supplier-products.dto';

const PAGE_SIZE = 50;
const entryInclude = {
  supplier: true,
  product: true,
  // Deliberately unbounded: callers receive the complete price history.
  prices: {
    include: { taxCode: true },
    orderBy: [{ validFrom: 'desc' }, { revision: 'desc' }],
  },
} satisfies Prisma.SupSupplierProductInclude;

type Entry = Prisma.SupSupplierProductGetPayload<{
  include: typeof entryInclude;
}>;
type Price = Entry['prices'][number];
type Tx = Prisma.TransactionClient;

export type SupplierPrice = {
  id: string;
  unitPrice: string;
  priceBasis: 'HT' | 'TTC';
  uom: string;
  validFrom: string;
  taxCodeId: string;
  taxCode: string;
  taxLabel: string;
  revision: number;
  createdAt: string;
};

export type SupplierProduct = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  uom: string;
  preferred: boolean;
  active: boolean;
  version: number;
  prices: SupplierPrice[];
  currentPrice: SupplierPrice | null;
};

@Injectable()
export class SupplierProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async list(
    companyId: string,
    supplierId: string,
    query: SupplierProductsQueryDto = {},
  ): Promise<{ items: SupplierProduct[]; nextCursor: string | null }> {
    companyId = uuid(companyId);
    supplierId = uuid(supplierId);
    validateInput(SupplierProductsQueryDto, query);
    const at = query.at ?? todayInTunis();
    const cursor = query.cursor ? uuid(query.cursor) : undefined;
    return this.prisma.$transaction(
      async (tx) => {
        await this.requireSupplier(tx, companyId, supplierId, false);
        if (cursor) {
          await this.readEntry(tx, companyId, supplierId, cursor);
        }
        const rows = await tx.supSupplierProduct.findMany({
          where: { companyId, supplierId },
          include: entryInclude,
          orderBy: { id: 'asc' },
          take: PAGE_SIZE + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        for (const row of rows)
          this.assertRelations(row, companyId, supplierId);
        const page = rows.slice(0, PAGE_SIZE);
        return {
          items: page.map((row) => serializeEntry(row, at)),
          nextCursor: rows.length > PAGE_SIZE ? page[PAGE_SIZE - 1].id : null,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async create(
    companyId: string,
    supplierId: string,
    dto: CreateSupplierProductDto,
  ): Promise<SupplierProduct> {
    companyId = uuid(companyId);
    supplierId = uuid(supplierId);
    validateInput(CreateSupplierProductDto, dto);
    const productId = uuid(dto.productId);
    const at = todayInTunis();
    return this.write(async (tx) => {
      await this.requireSupplier(tx, companyId, supplierId, true);
      const product = await this.requireProduct(tx, companyId, productId);
      await this.validatePriceReferences(tx, companyId, product.uom, dto);
      const duplicate = await tx.supSupplierProduct.findFirst({
        where: { companyId, supplierId, productId },
      });
      if (duplicate)
        throw new ConflictException('Supplier product already exists.');
      const peers = dto.preferred
        ? await this.preferredPeers(tx, companyId, productId)
        : [];

      // Every input/reference validation precedes the first write.
      const created = await tx.supSupplierProduct.create({
        data: { companyId, supplierId, productId },
      });
      await this.demotePeers(tx, peers, created.id, at);
      await this.bumpVersion(
        tx,
        { ...created, companyId, supplierId },
        {
          preferred: dto.preferred ?? false,
        },
      );
      const price = await this.appendPrice(tx, companyId, created.id, 1, dto);
      const row = await this.readEntry(tx, companyId, supplierId, created.id);
      await this.audit(tx, row, 'catalogue.created', 0, at, price.id);
      return serializeEntry(row, at);
    });
  }

  async append(
    companyId: string,
    supplierId: string,
    entryId: string,
    dto: AppendSupplierPriceDto,
  ): Promise<SupplierProduct> {
    companyId = uuid(companyId);
    supplierId = uuid(supplierId);
    entryId = uuid(entryId);
    validateInput(AppendSupplierPriceDto, dto);
    const at = todayInTunis();
    return this.write(async (tx) => {
      await this.requireSupplier(tx, companyId, supplierId, true);
      const row = await this.readEntry(tx, companyId, supplierId, entryId);
      const product = await this.requireProduct(tx, companyId, row.productId);
      await this.validatePriceReferences(tx, companyId, product.uom, dto);
      if (!row.active)
        throw new BadRequestException('Supplier product is inactive.');
      this.assertVersion(row, dto.version);
      await this.bumpVersion(tx, row);
      const price = await this.appendPrice(
        tx,
        companyId,
        entryId,
        dto.version + 1,
        dto,
      );
      const updated = await this.readEntry(tx, companyId, supplierId, entryId);
      await this.audit(
        tx,
        updated,
        'catalogue.price.appended',
        dto.version,
        at,
        price.id,
      );
      return serializeEntry(updated, at);
    });
  }

  async update(
    companyId: string,
    supplierId: string,
    entryId: string,
    dto: UpdateSupplierProductDto,
  ): Promise<SupplierProduct> {
    companyId = uuid(companyId);
    supplierId = uuid(supplierId);
    entryId = uuid(entryId);
    validateInput(UpdateSupplierProductDto, dto);
    const at = todayInTunis();
    return this.write(async (tx) => {
      await this.requireSupplier(tx, companyId, supplierId, true);
      const row = await this.readEntry(tx, companyId, supplierId, entryId);
      await this.requireProduct(tx, companyId, row.productId);
      this.assertVersion(row, dto.version);
      const active = dto.active ?? row.active;
      if (!active && dto.preferred === true) {
        throw new BadRequestException(
          'An inactive supplier product cannot be preferred.',
        );
      }
      // Deactivation clears preference; reactivation never restores it.
      const preferred = active ? (dto.preferred ?? row.preferred) : false;
      const peers = preferred
        ? await this.preferredPeers(tx, companyId, row.productId, entryId)
        : [];
      await this.demotePeers(tx, peers, entryId, at);
      await this.bumpVersion(tx, row, { active, preferred });
      const updated = await this.readEntry(tx, companyId, supplierId, entryId);
      await this.audit(tx, updated, 'catalogue.updated', dto.version, at);
      return serializeEntry(updated, at);
    });
  }

  private async write<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      // Concurrent preference changes and reference-state changes must not be lost.
      return await this.prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034')
      ) {
        throw new ConflictException(
          'Supplier catalogue conflict; reload before submitting again.',
        );
      }
      throw error;
    }
  }

  private async requireSupplier(
    tx: Tx,
    companyId: string,
    supplierId: string,
    write: boolean,
  ) {
    const row = await tx.supSupplier.findFirst({
      where: { id: supplierId, companyId, deletedAt: null },
    });
    if (!row || row.companyId !== companyId || row.deletedAt) {
      throw new NotFoundException('Supplier not found.');
    }
    if (write && row.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Supplier must be active for catalogue writes.',
      );
    }
    return row;
  }

  private async requireProduct(tx: Tx, companyId: string, productId: string) {
    const row = await tx.prdProduct.findFirst({
      where: { id: productId, companyId, deletedAt: null },
    });
    if (!row || row.companyId !== companyId || row.deletedAt) {
      throw new NotFoundException('Product not found.');
    }
    if (row.status !== 'ACTIVE')
      throw new BadRequestException('Product must be active.');
    return row;
  }

  private async validatePriceReferences(
    tx: Tx,
    companyId: string,
    productUom: string,
    dto: SupplierPriceInputDto,
  ) {
    const tax = await tx.taxCode.findFirst({
      where: { id: uuid(dto.taxCodeId), companyId, deletedAt: null },
    });
    if (!tax || tax.companyId !== companyId || tax.deletedAt) {
      throw new NotFoundException('Tax code not found.');
    }
    if (tax.kind !== 'VAT' || !tax.active || tax.status !== 'ACTIVE') {
      throw new BadRequestException('Tax code must be active VAT.');
    }
    if (dto.uom !== productUom) {
      throw new BadRequestException(
        'Price uom must match the current product uom.',
      );
    }
  }

  private async readEntry(
    tx: Tx,
    companyId: string,
    supplierId: string,
    id: string,
  ): Promise<Entry> {
    const row = await tx.supSupplierProduct.findFirst({
      where: { id, companyId, supplierId },
      include: entryInclude,
    });
    if (!row) throw new NotFoundException('Supplier product not found.');
    this.assertRelations(row, companyId, supplierId);
    return row;
  }

  private assertRelations(row: Entry, companyId: string, supplierId: string) {
    if (
      row.companyId !== companyId ||
      row.supplierId !== supplierId ||
      row.supplier.id !== supplierId ||
      row.supplier.companyId !== companyId ||
      row.product.id !== row.productId ||
      row.product.companyId !== companyId ||
      row.prices.some(
        (price) =>
          price.companyId !== companyId ||
          price.supplierProductId !== row.id ||
          price.taxCode.id !== price.taxCodeId ||
          price.taxCode.companyId !== companyId,
      )
    ) {
      throw new NotFoundException('Supplier catalogue reference not found.');
    }
  }

  private assertVersion(row: { version: number }, version: number) {
    if (row.version !== version || row.version >= 2147483647) {
      throw new ConflictException('Supplier product version conflict.');
    }
  }

  private async bumpVersion(
    tx: Tx,
    row: { id: string; companyId: string; supplierId: string; version: number },
    data: { active?: boolean; preferred?: boolean } = {},
  ) {
    const result = await tx.supSupplierProduct.updateMany({
      where: {
        id: row.id,
        companyId: row.companyId,
        supplierId: row.supplierId,
        version: row.version,
      },
      data: { ...data, version: { increment: 1 } },
    });
    if (result.count !== 1)
      throw new ConflictException('Supplier product version conflict.');
  }

  private async preferredPeers(
    tx: Tx,
    companyId: string,
    productId: string,
    exceptId?: string,
  ) {
    const rows = await tx.supSupplierProduct.findMany({
      where: {
        companyId,
        productId,
        active: true,
        preferred: true,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      include: entryInclude,
      orderBy: { id: 'asc' },
    });
    for (const row of rows) {
      this.assertRelations(row, companyId, row.supplierId);
      this.assertVersion(row, row.version);
    }
    return rows;
  }

  private async demotePeers(
    tx: Tx,
    peers: Entry[],
    sourceId: string,
    at: string,
  ) {
    for (const peer of peers) {
      await this.bumpVersion(tx, peer, { preferred: false });
      await this.audit(
        tx,
        { ...peer, preferred: false, version: peer.version + 1 },
        'catalogue.preference.removed',
        peer.version,
        at,
        undefined,
        sourceId,
      );
    }
  }

  private appendPrice(
    tx: Tx,
    companyId: string,
    supplierProductId: string,
    revision: number,
    dto: SupplierPriceInputDto,
  ) {
    // No update/delete API for prices, and no document recalculation here.
    return tx.supSupplierPrice.create({
      data: {
        companyId,
        supplierProductId,
        revision,
        unitPrice: new Prisma.Decimal(dto.unitPrice),
        priceBasis: dto.priceBasis,
        uom: dto.uom,
        validFrom: new Date(`${dto.validFrom}T00:00:00.000Z`),
        taxCodeId: uuid(dto.taxCodeId),
      },
    });
  }

  private async audit(
    tx: Tx,
    row: Entry,
    action: string,
    previousVersion: number,
    at: string,
    priceId?: string,
    triggeredBy?: string,
  ) {
    const item = serializeEntry(row, at);
    const price = priceId
      ? item.prices.find((p) => p.id === priceId)
      : (item.currentPrice ?? item.prices[0] ?? null);
    if (priceId && !price)
      throw new Error('Appended supplier price missing from transaction.');
    await this.outbox.enqueue(tx, {
      companyId: row.companyId,
      aggregateType: 'sup_supplier',
      aggregateId: row.supplierId,
      // Registered supplier event; catalogue action distinguishes these mutations.
      eventType: SUPPLIERS_EVENT_TYPES.SUPPLIER_UPDATED,
      payloadJson: {
        action,
        sourceType: 'sup_supplier_product',
        sourceId: row.id,
        companyId: row.companyId,
        supplierId: row.supplierId,
        supplierCode: row.supplier.code,
        supplierProductId: row.id,
        productId: row.productId,
        sku: row.product.sku,
        uom: row.product.uom,
        previousVersion,
        version: row.version,
        preferred: row.preferred,
        active: row.active,
        price: price ?? null,
        currentPrice: item.currentPrice,
        triggeredBySupplierProductId: triggeredBy ?? null,
      },
    });
  }
}

function validateInput<T extends object>(type: new () => T, input: T) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('Invalid supplier catalogue input.');
  }
  const errors = validateSync(plainToInstance(type, input), {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });
  if (errors.length)
    throw new BadRequestException('Invalid supplier catalogue input.');
}

function uuid(value: string): string {
  if (typeof value !== 'string' || !isUUID(value))
    throw new BadRequestException('Invalid UUID.');
  return value.toLowerCase();
}

function todayInTunis(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tunis',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function serializePrice(row: Price): SupplierPrice {
  return {
    id: row.id,
    unitPrice: row.unitPrice.toFixed(3),
    priceBasis: row.priceBasis,
    uom: row.uom,
    validFrom: tunisDateIso(row.validFrom),
    taxCodeId: row.taxCodeId,
    taxCode: row.taxCode.code,
    taxLabel: row.taxCode.label,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeEntry(row: Entry, at: string): SupplierProduct {
  const prices = [...row.prices]
    .sort(
      (a, b) =>
        b.validFrom.getTime() - a.validFrom.getTime() ||
        b.revision - a.revision,
    )
    .map(serializePrice);
  return {
    id: row.id,
    productId: row.productId,
    sku: row.product.sku,
    name: row.product.name,
    uom: row.product.uom,
    preferred: row.preferred,
    active: row.active,
    version: row.version,
    prices,
    currentPrice: prices.find((price) => price.validFrom <= at) ?? null,
  };
}
