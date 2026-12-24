import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { FinAllocationPolicy, FinPaymentMethod } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PermissionService } from '../../permissions/permission.service';
import {
  PERMISSION_KEYS,
  type PermissionKey,
} from '../../permissions/permission.constants';
import { ModuleRegistryService } from '../../modules-registry/module-registry.service';
import { ApPaymentService } from '../../finance/ap-payment.service';
import { PaymentService } from '../../finance/payment.service';
import { FleetService } from '../../fleet/fleet.service';
import { HrAdvanceService } from '../../hr/hr-advance.service';
import { ProcurementService } from '../../procurement/procurement.service';
import { SalesService } from '../../sales/sales.service';
import { IntentPrepareService } from './intent-prepare.service';
import { divideDecimalsToThree } from './intent-parse';
import type { IntentExecuteDto } from './intent-execute.dto';
import type { XPaymentMethod } from './intent-actions.dto';

type Context = { companyId: string; userId: string; siteId?: string };

export type IntentExecutedDocument = {
  kind: string;
  id: string;
  number: string | null;
  label: string;
};

export type IntentExecuteResult = {
  status: 'executed' | 'unsupported';
  actionId: string;
  operation: string;
  message: string;
  documents: IntentExecutedDocument[];
  route: string | null;
  warnings: string[];
};

const FIN_METHOD: Record<XPaymentMethod, FinPaymentMethod> = {
  cash: FinPaymentMethod.CASH,
  transfer: FinPaymentMethod.BANK_TRANSFER,
  cheque: FinPaymentMethod.CHEQUE,
};

const HR_METHOD: Record<XPaymentMethod, 'CASH' | 'BANK_TRANSFER' | 'CHEQUE'> = {
  cash: 'CASH',
  transfer: 'BANK_TRANSFER',
  cheque: 'CHEQUE',
};

@Injectable()
export class IntentExecuteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prepare: IntentPrepareService,
    private readonly permissions: PermissionService,
    private readonly modules: ModuleRegistryService,
    private readonly apPayments: ApPaymentService,
    private readonly payments: PaymentService,
    private readonly fleet: FleetService,
    private readonly hrAdvances: HrAdvanceService,
    private readonly procurement: ProcurementService,
    private readonly sales: SalesService,
  ) {}

  async execute(
    context: Context,
    dto: IntentExecuteDto,
  ): Promise<IntentExecuteResult> {
    if (dto.confirmed !== true) {
      throw new BadRequestException(
        'Confirmation explicite de l’opérateur requise.',
      );
    }
    const prepared = await this.prepare.prepare({
      ...context,
      dto: {
        raw: dto.raw,
        entityId: dto.entityId,
        entityKind: dto.entityKind,
        at: dto.at,
        recentPurchaseId: dto.recentPurchaseId,
      },
    });
    const suggestion = prepared.suggestions.find(
      (item) => item.id === dto.suggestionId,
    );
    if (!suggestion || prepared.ambiguous) {
      throw new BadRequestException(
        'La proposition a changé. Revenez à la saisie et sélectionnez une proposition actuelle.',
      );
    }
    const parsed = prepared.parsed;
    const at = suggestion.prefill.at ?? dto.at ?? this.today();
    const notes = `AUTHORITY X — ${dto.raw.trim().slice(0, 160)}`;
    const route = suggestion.route.split('?')[0] || null;
    const unsupported = (message: string): IntentExecuteResult => ({
      status: 'unsupported',
      actionId: suggestion.actionId,
      operation: parsed.operation,
      message,
      documents: [],
      route,
      warnings: [],
    });

    switch (suggestion.actionId) {
      case 'ap_payment': {
        await this.requireAccess(context, 'finance', [
          PERMISSION_KEYS.financeAllocate,
        ]);
        const entity = suggestion.entity;
        if (!entity || entity.kind !== 'supplier') {
          throw new BadRequestException('Fournisseur introuvable.');
        }
        const amount = this.requiredAmount(parsed.amount);
        const method = this.requiredMethod(dto.paymentMethod);
        const created = await this.apPayments.create(context.companyId, {
          vendorName: entity.label,
          amount,
          method: FIN_METHOD[method],
          paymentDate: at,
          reference: `AUTHORITY X ${at}`,
          notes,
        });
        return {
          status: 'executed',
          actionId: suggestion.actionId,
          operation: parsed.operation,
          message: `Paiement fournisseur ${created.number} enregistré (${created.amount} TND).`,
          documents: [
            {
              kind: 'ap_payment',
              id: created.id,
              number: created.number,
              label: `Paiement fournisseur ${entity.label}`,
            },
          ],
          route,
          warnings: [],
        };
      }
      case 'ar_payment': {
        await this.requireAccess(context, 'finance', [
          PERMISSION_KEYS.financeAllocate,
        ]);
        const entity = suggestion.entity;
        if (!entity || entity.kind !== 'customer') {
          throw new BadRequestException('Client introuvable.');
        }
        const amount = this.requiredAmount(parsed.amount);
        const method = this.requiredMethod(dto.paymentMethod);
        if (method === 'cheque') {
          return unsupported(
            'Un règlement par chèque exige les détails de l’instrument : ouvrez l’écran pré-rempli.',
          );
        }
        const created = await this.payments.create(context.companyId, {
          customerId: entity.id,
          amount,
          method: FIN_METHOD[method],
          paymentDate: at,
          reference: `AUTHORITY X ${at}`,
          notes,
        });
        const warnings: string[] = [];
        try {
          await this.payments.confirm(context.companyId, created.id, {
            policy: FinAllocationPolicy.OLDEST_FIRST,
            note: 'AUTHORITY X',
          });
        } catch (error) {
          warnings.push(
            `Encaissement ${created.number} enregistré mais non affecté : ${this.errorMessage(error)}`,
          );
        }
        return {
          status: 'executed',
          actionId: suggestion.actionId,
          operation: parsed.operation,
          message: `Encaissement client ${created.number} enregistré (${created.amount} TND).`,
          documents: [
            {
              kind: 'ar_payment',
              id: created.id,
              number: created.number,
              label: `Encaissement ${entity.label}`,
            },
          ],
          route,
          warnings,
        };
      }
      case 'fuel_fill': {
        await this.requireAccess(context, 'fleet', [
          PERMISSION_KEYS.fleetManage,
        ]);
        const entity = suggestion.entity;
        if (!entity || entity.kind !== 'vehicle') {
          throw new BadRequestException('Véhicule introuvable.');
        }
        const liters = parsed.quantity ? Number(parsed.quantity) : NaN;
        const amount = parsed.amount ?? NaN;
        if (parsed.uom !== 'L') {
          throw new BadRequestException(
            'Le plein doit être précisé en litres (ex. « plein 50 l 120 dt »).',
          );
        }
        if (
          !Number.isFinite(liters) ||
          liters <= 0 ||
          !Number.isFinite(amount) ||
          amount <= 0
        ) {
          throw new BadRequestException(
            'Précisez le volume en litres et le montant du plein.',
          );
        }
        const odometerKm = await this.resolveOdometer(
          context.companyId,
          entity.id,
          dto.odometerKm,
        );
        const result = await this.fleet.createVehicleLog(
          context.companyId,
          entity.id,
          {
            kind: 'FUEL',
            fuelFillType: 'FULL',
            occurredAt: new Date().toISOString(),
            odometerKm,
            liters,
            amountTnd: amount,
            notes,
          },
          context.userId,
        );
        return {
          status: 'executed',
          actionId: suggestion.actionId,
          operation: parsed.operation,
          message: `Plein enregistré pour ${entity.label} (${liters} L, ${amount} TND).`,
          documents: [
            {
              kind: 'fleet_fuel_log',
              id: result.log.id,
              number: null,
              label: `Plein ${entity.label}`,
            },
          ],
          route,
          warnings: [],
        };
      }
      case 'salary_advance': {
        await this.requireAccess(context, 'hr', [
          PERMISSION_KEYS.hrEmployeeWrite,
        ]);
        const entity = suggestion.entity;
        if (!entity || entity.kind !== 'employee') {
          throw new BadRequestException('Employé introuvable.');
        }
        const amount = this.requiredAmount(parsed.amount);
        const method = dto.paymentMethod ?? 'cash';
        const requested = await this.hrAdvances.create(
          context.companyId,
          context.userId,
          {
            employeeId: entity.id,
            amount,
            installmentsCount: 1,
            reason: notes,
          },
        );
        await this.hrAdvances.approve(
          context.companyId,
          context.userId,
          requested.id,
          {},
        );
        const disbursed = await this.hrAdvances.disburse(
          context.companyId,
          context.userId,
          requested.id,
          { method: HR_METHOD[method] },
        );
        return {
          status: 'executed',
          actionId: suggestion.actionId,
          operation: parsed.operation,
          message: `Avance ${disbursed.number} versée à ${entity.label} (${disbursed.amount} TND).`,
          documents: [
            {
              kind: 'hr_advance',
              id: disbursed.id,
              number: disbursed.number,
              label: `Avance ${entity.label}`,
            },
          ],
          route,
          warnings: [],
        };
      }
      case 'purchase': {
        await this.requireAccess(context, 'procurement', [
          PERMISSION_KEYS.procurementPoWrite,
          PERMISSION_KEYS.procurementPoApprove,
          PERMISSION_KEYS.procurementPoSend,
          PERMISSION_KEYS.procurementReceiptPost,
        ]);
        const entity = suggestion.entity;
        const product = suggestion.product;
        if (!entity || entity.kind !== 'supplier') {
          throw new BadRequestException('Fournisseur introuvable.');
        }
        if (!product) {
          throw new BadRequestException(
            'Article introuvable — précisez le nom ou le code produit.',
          );
        }
        const qty = parsed.quantity ? Number(parsed.quantity) : NaN;
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new BadRequestException(
            'Précisez la quantité à acheter (ex. « achat 1000 litre de lait Ahmed »).',
          );
        }
        const unitPrice = await this.resolveUnitPrice({
          companyId: context.companyId,
          entityId: entity.id,
          productId: product.id,
          cataloguePrice: product.price
            ? Number(product.price.unitPrice)
            : null,
          explicitPrice:
            parsed.computed === true && typeof parsed.unitPrice === 'number'
              ? parsed.unitPrice
              : null,
          amount: parsed.amount,
          amountDecimal: parsed.amountDecimal,
          qty,
          qtyDecimal: parsed.quantity,
          kind: 'purchase',
        });
        if (unitPrice === null || unitPrice <= 0) {
          return unsupported(
            'Aucun tarif d’achat exploitable pour cet article : ouvrez l’écran pré-rempli pour saisir le prix.',
          );
        }
        const contact = await this.supplierContact(
          context.companyId,
          entity.id,
        );
        if (!contact) {
          return unsupported(
            'Aucun email ni WhatsApp fournisseur pour envoyer la commande : ouvrez l’écran pré-rempli.',
          );
        }
        const warehouseId = await this.defaultWarehouse(context.companyId);
        let po = await this.procurement.createPo(context.companyId, {
          supplierId: entity.id,
          warehouseId: warehouseId ?? undefined,
          expectedDate: at,
          currency: 'TND',
          notes,
          lines: [{ productId: product.id, qtyOrdered: qty, unitPrice }],
        });
        po = await this.procurement.transitionPo(
          context.companyId,
          po.id,
          po.version,
          'submit',
        );
        po = await this.procurement.transitionPo(
          context.companyId,
          po.id,
          po.version,
          'approve',
        );
        po = await this.procurement.sendPo(context.companyId, po.id, {
          version: po.version,
          channel: contact.channel,
          toAddress: contact.address,
        });
        po = await this.procurement.transitionPo(
          context.companyId,
          po.id,
          po.version,
          'confirm',
        );
        if (!warehouseId) {
          return {
            status: 'executed',
            actionId: suggestion.actionId,
            operation: parsed.operation,
            message: `Commande ${po.number} créée et confirmée. Aucun dépôt actif : réceptionnez-la depuis l’écran achats.`,
            documents: [
              {
                kind: 'purchase_order',
                id: po.id,
                number: po.number,
                label: `Bon de commande ${entity.label}`,
              },
            ],
            route,
            warnings: ['Aucun dépôt actif pour enregistrer la réception.'],
          };
        }
        const poLines =
          po.lines ??
          (await this.procurement.getPo(context.companyId, po.id)).lines ??
          [];
        const receipt = await this.procurement.createReceipt(
          context.companyId,
          po.id,
          {
            version: po.version,
            warehouseId,
            kind: 'RECEIPT',
            lines: poLines.map((line) => ({
              poLineId: line.id,
              qty: Number(line.qtyOrdered),
            })),
          },
        );
        const posted = await this.procurement.postReceipt(
          context.companyId,
          receipt.id,
          receipt.version,
        );
        return {
          status: 'executed',
          actionId: suggestion.actionId,
          operation: parsed.operation,
          message: `Achat exécuté : commande ${po.number}, réception ${posted.number} (${product.name}, ${qty} ${product.uom}).`,
          documents: [
            {
              kind: 'purchase_order',
              id: po.id,
              number: po.number,
              label: `Bon de commande ${entity.label}`,
            },
            {
              kind: 'purchase_receipt',
              id: posted.id,
              number: posted.number,
              label: `Réception ${product.name}`,
            },
          ],
          route,
          warnings: posted.apBillId
            ? []
            : [
                'Facture fournisseur non générée automatiquement — à créer depuis les achats.',
              ],
        };
      }
      case 'sale': {
        await this.requireAccess(context, 'sales', [
          PERMISSION_KEYS.salesWrite,
          PERMISSION_KEYS.salesConfirm,
        ]);
        const entity = suggestion.entity;
        const product = suggestion.product;
        if (!entity || entity.kind !== 'customer') {
          throw new BadRequestException('Client introuvable.');
        }
        if (!product) {
          throw new BadRequestException(
            'Article introuvable — précisez le nom ou le code produit.',
          );
        }
        const qty = parsed.quantity ? Number(parsed.quantity) : NaN;
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new BadRequestException('Précisez la quantité à vendre.');
        }
        const unitPrice = await this.resolveUnitPrice({
          companyId: context.companyId,
          entityId: entity.id,
          productId: product.id,
          cataloguePrice: product.price
            ? Number(product.price.unitPrice)
            : null,
          explicitPrice:
            parsed.computed === true && typeof parsed.unitPrice === 'number'
              ? parsed.unitPrice
              : null,
          amount: parsed.amount,
          amountDecimal: parsed.amountDecimal,
          qty,
          qtyDecimal: parsed.quantity,
          kind: 'sale',
        });
        if (unitPrice === null || unitPrice <= 0) {
          return unsupported(
            'Prix de vente indisponible pour cet article : ouvrez l’écran pré-rempli.',
          );
        }
        const warehouseId = await this.defaultWarehouse(context.companyId);
        if (!warehouseId) {
          return unsupported(
            'Aucun dépôt actif : ouvrez l’écran pré-rempli pour choisir un dépôt.',
          );
        }
        const order = await this.sales.create(context.companyId, {
          customerId: entity.id,
          warehouseId,
          requestedDate: at,
          currency: 'TND',
          notes,
          lines: [{ productId: product.id, qty, unitPrice }],
        });
        const confirmed = await this.sales.confirm(context.companyId, order.id);
        return {
          status: 'executed',
          actionId: suggestion.actionId,
          operation: parsed.operation,
          message: `Vente ${confirmed.number} confirmée pour ${entity.label} (${product.name}, ${qty} ${product.uom}).`,
          documents: [
            {
              kind: 'sales_order',
              id: confirmed.id,
              number: confirmed.number,
              label: `Commande client ${entity.label}`,
            },
            ...(confirmed.invoice
              ? [
                  {
                    kind: 'sales_invoice',
                    id: confirmed.invoice.id,
                    number: confirmed.invoice.number,
                    label: 'Facture brouillon',
                  },
                ]
              : []),
          ],
          route,
          warnings: confirmed.stockShortage
            ? ['Stock insuffisant signalé sur la feuille de préparation.']
            : [],
        };
      }
      default:
        return unsupported(
          'Exécution directe indisponible pour cette opération : ouvrez l’écran pré-rempli pour la valider.',
        );
    }
  }

  private async requireAccess(
    context: Context,
    moduleKey: string,
    keys: PermissionKey[],
  ) {
    const [enabled, decisions] = await Promise.all([
      this.modules.isEnabled(context.companyId, moduleKey),
      this.permissions.evaluateMany(context.userId, keys, {
        companyId: context.companyId,
        siteId: context.siteId,
      }),
    ]);
    const missing = keys.filter((key) => !(decisions.get(key) ?? false));
    if (!enabled) {
      throw new ForbiddenException(
        `Le module ${moduleKey} n’est pas activé pour cette société.`,
      );
    }
    if (missing.length) {
      throw new ForbiddenException(
        `Droits insuffisants pour exécuter ([${missing.join(', ')}]) : ouvrez l’écran pré-rempli.`,
      );
    }
  }

  private requiredAmount(amount: number | null): number {
    if (amount === null || !Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Précisez un montant positif.');
    }
    return amount;
  }

  private requiredMethod(method: XPaymentMethod | undefined): XPaymentMethod {
    if (method !== 'cash' && method !== 'transfer' && method !== 'cheque') {
      throw new BadRequestException('Choisissez un mode de règlement.');
    }
    return method;
  }

  private async resolveOdometer(
    companyId: string,
    vehicleId: string,
    provided: number | undefined,
  ): Promise<number> {
    if (provided !== undefined && Number.isFinite(provided) && provided >= 0) {
      return provided;
    }
    const vehicle = await this.prisma.fltVehicle.findFirst({
      where: { id: vehicleId, companyId, deletedAt: null },
      select: { odometerKm: true },
    });
    if (vehicle?.odometerKm) return Number(vehicle.odometerKm);
    const last = await this.prisma.fltVehicleLog.findFirst({
      where: {
        companyId,
        vehicleId,
        odometerKm: { not: null },
        deletedAt: null,
      },
      orderBy: { occurredAt: 'desc' },
      select: { odometerKm: true },
    });
    return last?.odometerKm ? Number(last.odometerKm) : 0;
  }

  private async resolveUnitPrice(input: {
    companyId: string;
    entityId: string;
    productId: string;
    cataloguePrice: number | null;
    explicitPrice: number | null;
    amount: number | null;
    amountDecimal?: string | null;
    qty: number;
    qtyDecimal?: string | null;
    kind: 'purchase' | 'sale';
  }): Promise<number | null> {
    if (
      input.explicitPrice !== null &&
      Number.isFinite(input.explicitPrice) &&
      input.explicitPrice > 0
    ) {
      return this.round3(input.explicitPrice);
    }
    if (input.amountDecimal && input.qtyDecimal) {
      const derived = divideDecimalsToThree(
        input.amountDecimal,
        input.qtyDecimal,
      );
      if (derived !== null) return Number(derived);
    }
    if (input.amount !== null && input.amount > 0 && input.qty > 0) {
      return this.round3(input.amount / input.qty);
    }
    if (
      input.cataloguePrice !== null &&
      Number.isFinite(input.cataloguePrice) &&
      input.cataloguePrice > 0
    ) {
      return this.round3(input.cataloguePrice);
    }
    if (input.kind === 'purchase') {
      const line = await this.prisma.procPoLine.findFirst({
        where: {
          companyId: input.companyId,
          productId: input.productId,
          po: {
            companyId: input.companyId,
            supplierId: input.entityId,
            deletedAt: null,
          },
        },
        orderBy: { createdAt: 'desc' },
        select: { unitPrice: true },
      });
      if (line && Number(line.unitPrice) > 0) return Number(line.unitPrice);
      return null;
    }
    return null;
  }

  private async supplierContact(
    companyId: string,
    supplierId: string,
  ): Promise<{ channel: 'EMAIL' | 'WHATSAPP'; address: string } | null> {
    const contacts = await this.prisma.supContact.findMany({
      where: { companyId, supplierId, active: true, deletedAt: null },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      select: { email: true, whatsapp: true, phone: true },
    });
    for (const contact of contacts) {
      const email = contact.email?.trim();
      if (email) return { channel: 'EMAIL', address: email };
    }
    for (const contact of contacts) {
      const whatsapp = (contact.whatsapp || contact.phone)?.trim();
      if (whatsapp) {
        return {
          channel: 'WHATSAPP',
          address: whatsapp.replace(/[^\d+]/g, '') || whatsapp,
        };
      }
    }
    return null;
  }

  private async defaultWarehouse(companyId: string): Promise<string | null> {
    const warehouse = await this.prisma.invWarehouse.findFirst({
      where: { companyId, deletedAt: null, active: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return warehouse?.id ?? null;
  }

  private today(): string {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Tunis',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const part = (type: string) =>
      parts.find((item) => item.type === type)!.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  private round3(value: number): number {
    return Math.round(value * 1000) / 1000;
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
  }
}
