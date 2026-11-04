import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TaxCalcMethod, TaxProductSupplement } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateTaxSupplementDto,
  PatchTaxSupplementDto,
} from './tax.dto';

export type TaxSupplementDto = {
  id: string;
  companyId: string;
  code: string;
  label: string;
  description: string | null;
  calcMethod: TaxCalcMethod;
  value: number;
  unit: string | null;
  active: boolean;
  validFrom: string;
  validTo: string | null;
  productIds: string[];
  customerIds: string[];
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class TaxSupplementService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    companyId: string,
    opts?: { activeOnly?: boolean },
  ): Promise<{ items: TaxSupplementDto[] }> {
    const rows = await this.prisma.taxProductSupplement.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(opts?.activeOnly ? { active: true } : {}),
      },
      orderBy: { code: 'asc' },
      include: {
        products: { select: { productId: true } },
        customers: { select: { customerId: true } },
      },
    });

    return { items: rows.map((row) => this.toDto(row)) };
  }

  async get(companyId: string, id: string): Promise<TaxSupplementDto> {
    const row = await this.prisma.taxProductSupplement.findFirst({
      where: { companyId, id, deletedAt: null },
      include: {
        products: { select: { productId: true } },
        customers: { select: { customerId: true } },
      },
    });

    if (!row) throw new NotFoundException('Supplement not found');
    return this.toDto(row);
  }

  async create(
    companyId: string,
    dto: CreateTaxSupplementDto,
  ): Promise<TaxSupplementDto> {
    const existing = await this.prisma.taxProductSupplement.findFirst({
      where: { companyId, code: dto.code, deletedAt: null },
    });
    if (existing) throw new ConflictException('Supplement code already exists');

    const row = await this.prisma.taxProductSupplement.create({
      data: {
        companyId,
        code: dto.code,
        label: dto.label,
        description: dto.description,
        calcMethod: dto.calcMethod ?? TaxCalcMethod.FIXED,
        value: dto.value,
        unit: dto.unit,
        active: true,
        validFrom: new Date(dto.validFrom),
        validTo: dto.validTo ? new Date(dto.validTo) : null,
        products: dto.productIds?.length
          ? { create: dto.productIds.map((productId) => ({ companyId, productId })) }
          : undefined,
        customers: dto.customerIds?.length
          ? { create: dto.customerIds.map((customerId) => ({ companyId, customerId })) }
          : undefined,
      },
      include: {
        products: { select: { productId: true } },
        customers: { select: { customerId: true } },
      },
    });

    return this.toDto(row);
  }

  async patch(
    companyId: string,
    id: string,
    dto: PatchTaxSupplementDto,
  ): Promise<TaxSupplementDto> {
    const existing = await this.prisma.taxProductSupplement.findFirst({
      where: { companyId, id, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Supplement not found');

    if (dto.productIds !== undefined) {
      await this.prisma.taxSupplementProduct.deleteMany({ where: { supplementId: id } });
      if (dto.productIds.length > 0) {
        await this.prisma.taxSupplementProduct.createMany({
          data: dto.productIds.map((productId) => ({ companyId, supplementId: id, productId })),
        });
      }
    }

    if (dto.customerIds !== undefined) {
      await this.prisma.taxSupplementCustomer.deleteMany({ where: { supplementId: id } });
      if (dto.customerIds.length > 0) {
        await this.prisma.taxSupplementCustomer.createMany({
          data: dto.customerIds.map((customerId) => ({ companyId, supplementId: id, customerId })),
        });
      }
    }

    const row = await this.prisma.taxProductSupplement.update({
      where: { id },
      data: {
        ...(dto.label !== undefined && { label: dto.label }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.calcMethod !== undefined && { calcMethod: dto.calcMethod }),
        ...(dto.value !== undefined && { value: dto.value }),
        ...(dto.unit !== undefined && { unit: dto.unit }),
        ...(dto.active !== undefined && { active: dto.active }),
        ...(dto.validFrom !== undefined && { validFrom: new Date(dto.validFrom) }),
        ...(dto.validTo !== undefined && { validTo: dto.validTo ? new Date(dto.validTo) : null }),
      },
      include: {
        products: { select: { productId: true } },
        customers: { select: { customerId: true } },
      },
    });

    return this.toDto(row);
  }

  async remove(companyId: string, id: string): Promise<void> {
    const existing = await this.prisma.taxProductSupplement.findFirst({
      where: { companyId, id, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Supplement not found');

    await this.prisma.taxProductSupplement.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async resolveForInvoice(
    companyId: string,
    customerId: string,
    productId: string,
    asOf: Date,
  ): Promise<TaxSupplementDto[]> {
    const asOfDate = new Date(asOf);
    asOfDate.setHours(0, 0, 0, 0);

    const rows = await this.prisma.taxProductSupplement.findMany({
      where: {
        companyId,
        active: true,
        deletedAt: null,
        validFrom: { lte: asOfDate },
        OR: [{ validTo: null }, { validTo: { gte: asOfDate } }],
        AND: [
          {
            OR: [
              { products: { none: {} } },
              { products: { some: { productId } } },
            ],
          },
          {
            OR: [
              { customers: { none: {} } },
              { customers: { some: { customerId } } },
            ],
          },
        ],
      },
      include: {
        products: { select: { productId: true } },
        customers: { select: { customerId: true } },
      },
    });

    return rows.map((row) => this.toDto(row));
  }

  private toDto(
    row: TaxProductSupplement & {
      products: { productId: string }[];
      customers: { customerId: string }[];
    },
  ): TaxSupplementDto {
    return {
      id: row.id,
      companyId: row.companyId,
      code: row.code,
      label: row.label,
      description: row.description,
      calcMethod: row.calcMethod,
      value: row.value,
      unit: row.unit,
      active: row.active,
      validFrom: row.validFrom.toISOString(),
      validTo: row.validTo?.toISOString() ?? null,
      productIds: row.products.map((p) => p.productId),
      customerIds: row.customers.map((c) => c.customerId),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
