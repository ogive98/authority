import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ModuleRegistryService } from '../../modules-registry/module-registry.service';
import { PermissionService } from '../../permissions/permission.service';
import {
  PERMISSION_KEYS,
  type PermissionKey,
} from '../../permissions/permission.constants';
import {
  INTENT_ACTION_MAP,
  routeForIntentAction,
  type IntentActionId,
  type IntentEntityKind,
} from './intent-action-map';
import {
  IntentEntityResolver,
  normalizeIntentText,
  type ResolvedIntentEntity,
} from './intent-entity-resolver.service';
import {
  IntentCatalogueService,
  type IntentProduct,
} from './intent-catalogue.service';
import {
  divideDecimalsToThree,
  multiplyDecimals,
  parseIntentCommand,
  type IntentParsed,
} from './intent-parse';
import type { IntentPrepareDto } from './intent.dto';
import { IntentAliasesService } from './intent-aliases.service';

export type IntentSuggestionDto = {
  id: string;
  actionId: IntentActionId;
  icon: string;
  title: string;
  description: string;
  route: string;
  score: number;
  relevance?: 'high';
  prefill: Record<string, string>;
  entity: ResolvedIntentEntity | null;
  product: IntentProduct | null;
  requirements: string[];
  amount: number | null;
  currency: string | null;
};

export type IntentPrepareResult = {
  correlationId: string;
  source: 'thunder';
  parsed: IntentParsed;
  entities: ResolvedIntentEntity[];
  ambiguous: boolean;
  suggestions: IntentSuggestionDto[];
  notices: string[];
  openWorkflow: { href: string; prefill: Record<string, string> } | null;
};

@Injectable()
export class IntentPrepareService {
  constructor(
    private readonly entities: IntentEntityResolver,
    private readonly catalogue: IntentCatalogueService,
    private readonly permissions: PermissionService,
    private readonly modules: ModuleRegistryService,
    private readonly aliases: IntentAliasesService,
    private readonly prisma: PrismaService,
  ) {}

  async prepare(input: {
    companyId: string;
    siteId?: string;
    userId: string;
    dto: IntentPrepareDto;
    correlationId?: string;
  }): Promise<IntentPrepareResult> {
    const expanded = await this.aliases.expand(
      { companyId: input.companyId, userId: input.userId },
      input.dto.raw,
    );
    const parsed = parseIntentCommand(expanded);
    const result: IntentPrepareResult = {
      correlationId: input.correlationId ?? randomUUID(),
      source: 'thunder',
      parsed,
      entities: [],
      ambiguous: false,
      suggestions: [],
      notices: [],
      openWorkflow: null,
    };
    if (input.dto.recentPurchaseId)
      return this.prepareRecentPurchase(input, result);
    if (!parsed.raw) return result;
    if (parsed.issues.length) {
      const messages: Record<string, string> = {
        invalid_number:
          'Indiquez une valeur positive, avec trois décimales au maximum.',
        conflicting_unit:
          'Séparez clairement la quantité et le montant en dinars.',
        unsupported_currency: 'Seuls les montants en TND sont pris en charge.',
        unsupported_unit:
          'Précisez l’unité : litre, kg, g ou unité, sans conversion implicite.',
        missing_amount: 'Précisez le montant devant DT ou TND.',
        multiple_quantities:
          'Saisissez un seul article et une seule quantité à la fois.',
        multiple_amounts: 'Saisissez un seul montant à la fois.',
        ambiguous_number:
          'Ajoutez l’unité ou DT pour distinguer quantité et montant.',
        unsafe_amount: 'Ce montant dépasse la précision prise en charge.',
      };
      result.notices = parsed.issues.map(
        (issue) => messages[issue] ?? 'Précisez la saisie.',
      );
      return result;
    }
    const can = await this.accessChecker(input);
    const kinds: IntentEntityKind[] = [];
    const purchase =
      parsed.operation === 'purchase' || parsed.operation === 'expense';
    if (parsed.operation === 'fuel_fill') {
      if (can('vehicle')) kinds.push('vehicle');
    } else if (parsed.operation === 'customer_statement') {
      if (can('customer')) kinds.push('customer');
    } else {
      if (
        !['sale', 'customer_receipt', 'salary_payment'].includes(
          parsed.operation,
        ) &&
        can('supplier')
      )
        kinds.push('supplier');
      if (
        !purchase &&
        !['supplier_payment', 'salary_payment'].includes(parsed.operation) &&
        can('customer')
      )
        kinds.push('customer');
      if (
        ['unknown', 'salary_payment', 'transfer'].includes(parsed.operation) &&
        can('employee')
      )
        kinds.push('employee');
    }
    const search = parsed.personToken ?? parsed.productToken;
    let resolved = await this.entities.resolve(
      input.companyId,
      search,
      kinds,
      true,
    );
    if (!!input.dto.entityId !== !!input.dto.entityKind)
      throw new BadRequestException('Choix de contact incomplet.');
    if (input.dto.entityId) {
      const selected = resolved.find(
        (e) =>
          e.id === input.dto.entityId?.toLowerCase() &&
          e.kind === input.dto.entityKind,
      );
      if (!selected)
        throw new BadRequestException(
          'Ce contact ne correspond plus à la saisie ou à vos droits.',
        );
      resolved = [selected];
    }
    result.entities = resolved;
    if (resolved.length > 1) {
      result.ambiguous = true;
      if (resolved.length >= 21)
        result.notices.push('Affinez le nom ou utilisez le code du contact.');
      return result;
    }
    const primary = resolved[0] ?? null;
    const at = input.dto.at ?? todayInTunis();
    if (purchase || parsed.operation === 'sale') {
      const action =
        parsed.operation === 'expense'
          ? 'expense'
          : purchase
            ? 'purchase'
            : 'sale';
      if (!can(action) || !can('products')) {
        result.notices.push(
          'Les droits ou modules nécessaires à cette opération ne sont pas disponibles.',
        );
        return result;
      }
      const productQuery = removeEntityWords(search ?? '', primary);
      const matches = await this.catalogue.find({
        companyId: input.companyId,
        query: productQuery,
        at,
        uom: parsed.uom,
        supplier: primary?.kind === 'supplier' ? primary : null,
        readPrices: purchase && can('supplier') && can('tax'),
      });
      if (matches.length >= 21) {
        result.notices.push(
          'Plus de vingt articles correspondent : précisez le nom ou le code produit.',
        );
        return result;
      }
      if (!matches.length && productQuery) {
        result.notices.push(
          'Aucun article actif accessible ne correspond au nom et à l’unité saisis.',
        );
        return result;
      }
      const candidates = matches.length
        ? matches
        : [{ product: null, supplier: primary }];
      result.suggestions = candidates.map((match) =>
        this.suggestion(
          action,
          parsed,
          purchase ? match.supplier : primary,
          match.product,
          at,
        ),
      );
    } else {
      const actions: IntentActionId[] = [];
      switch (parsed.operation) {
        case 'fuel_fill':
          actions.push('fuel_fill');
          break;
        case 'customer_statement':
          actions.push('customer_statement');
          break;
        case 'supplier_payment':
          if (primary?.kind === 'supplier') actions.push('ap_payment');
          break;
        case 'customer_receipt':
          // A named customer is an AR receipt; an unnamed remittance is cash at the till.
          if (primary?.kind === 'customer') actions.push('ar_payment');
          else if (can('cash_collection')) actions.push('cash_collection');
          break;
        case 'salary_payment':
          if (primary?.kind === 'employee') {
            actions.push(
              /\b(avances?|acomptes?)\b/i.test(parsed.raw)
                ? 'salary_advance'
                : 'salary_payment',
            );
          }
          break;
        case 'transfer':
          if (primary)
            actions.push(
              primary.kind === 'employee' ? 'salary_payment' : 'transfer',
            );
          break;
        case 'journal':
          actions.push('journal');
          break;
        default:
          if (primary && parsed.amountDecimal) {
            if (primary.kind === 'supplier') actions.push('ap_payment');
            if (primary.kind === 'customer') {
              actions.push('ar_payment');
              if (
                !/\b(encaisse|encaisser|paye|payer|paie|reglement|règlement)\b/i.test(
                  parsed.raw,
                )
              )
                actions.push('sale');
            }
            if (primary.kind === 'employee') actions.push('salary_payment');
          } else if (primary) actions.push('open_entity');
      }
      for (const action of actions) {
        if (action !== 'open_entity' && !can(action)) continue;
        if (
          (action === 'salary_payment' || action === 'salary_advance') &&
          !can('wage')
        )
          continue;
        result.suggestions.push(
          this.suggestion(action, parsed, primary, null, at),
        );
      }
    }
    if (!result.suggestions.length)
      result.notices.push(
        'Aucune opération accessible ne correspond : précisez le contact, l’article ou l’action.',
      );
    if (result.suggestions.length === 1)
      result.suggestions[0].relevance = 'high';
    const top = result.suggestions[0];
    result.openWorkflow = top
      ? { href: top.route, prefill: top.prefill }
      : null;
    return result;
  }

  /**
   * One module read + one permission read for the whole preparation.
   * X feels laggy when each keystroke pays three queries per gate.
   */
  private async accessChecker(input: {
    companyId: string;
    siteId?: string;
    userId: string;
  }): Promise<(key: keyof typeof ACCESS_RULES) => boolean> {
    const rules = Object.entries(ACCESS_RULES) as Array<
      [keyof typeof ACCESS_RULES, AccessRule]
    >;
    const [modulesEnabled, decisions] = await Promise.all([
      this.modules.isEnabledMany(input.companyId, [
        ...new Set(rules.map(([, rule]) => rule.moduleKey)),
      ]),
      this.permissions.evaluateMany(
        input.userId,
        [...new Set(rules.flatMap(([, rule]) => rule.permissions))],
        { companyId: input.companyId, siteId: input.siteId },
      ),
    ]);
    const allowed = new Map<keyof typeof ACCESS_RULES, boolean>();
    for (const [key, rule] of rules) {
      allowed.set(
        key,
        (modulesEnabled.get(rule.moduleKey) ?? false) &&
          rule.permissions.every(
            (permission) => decisions.get(permission) ?? false,
          ),
      );
    }
    return (key) => allowed.get(key) ?? false;
  }

  /**
   * Explicit replay of a real posted receipt line selected in AUTHORITY X.
   * Quantities, amounts and the supplier/product come from the receipt, never
   * from the typed text; nothing is written.
   */
  private async prepareRecentPurchase(
    input: {
      companyId: string;
      siteId?: string;
      userId: string;
      dto: IntentPrepareDto;
    },
    result: IntentPrepareResult,
  ): Promise<IntentPrepareResult> {
    const can = await this.accessChecker(input);
    if (!can('purchase') || !can('products')) {
      result.notices.push(
        'Les droits ou modules nécessaires à cette opération ne sont pas disponibles.',
      );
      return result;
    }
    const line = await this.prisma.procReceiptLine.findFirst({
      where: {
        id: input.dto.recentPurchaseId,
        companyId: input.companyId,
        receipt: {
          companyId: input.companyId,
          kind: 'RECEIPT',
          status: 'POSTED',
          deletedAt: null,
        },
      },
      select: {
        id: true,
        qty: true,
        unitPrice: true,
        productId: true,
        receipt: { select: { poId: true } },
      },
    });
    if (!line) {
      result.notices.push(
        'Cet achat récent n’est plus disponible : actualisez la liste.',
      );
      return result;
    }
    const po = await this.prisma.procPo.findFirst({
      where: {
        id: line.receipt.poId,
        companyId: input.companyId,
        deletedAt: null,
      },
      select: { id: true, number: true, supplierId: true, currency: true },
    });
    if (!po) {
      result.notices.push(
        'Le bon de commande de cet achat n’est plus accessible.',
      );
      return result;
    }
    if (po.currency !== 'TND') {
      result.notices.push(
        'Cet achat est libellé en devise étrangère : préparez-le depuis la réception.',
      );
      return result;
    }
    const [supplier, product] = await Promise.all([
      this.prisma.supSupplier.findFirst({
        where: {
          id: po.supplierId,
          companyId: input.companyId,
          status: 'ACTIVE',
          deletedAt: null,
        },
        select: {
          id: true,
          code: true,
          party: { select: { legalName: true } },
        },
      }),
      this.prisma.prdProduct.findFirst({
        where: {
          id: line.productId,
          companyId: input.companyId,
          status: 'ACTIVE',
          deletedAt: null,
        },
        select: { id: true, sku: true, name: true, uom: true },
      }),
    ]);
    if (!supplier || !product) {
      result.notices.push(
        'Ce fournisseur ou cet article n’est plus actif : préparez l’achat depuis la réception.',
      );
      return result;
    }
    const amount = line.qty.mul(line.unitPrice);
    const entity: ResolvedIntentEntity = {
      id: supplier.id,
      kind: 'supplier',
      label: supplier.party.legalName,
      code: supplier.code,
      score: 100,
      source: 'api',
    };
    const intentProduct: IntentProduct = { ...product, price: null };
    const parsed: IntentParsed = {
      raw:
        input.dto.raw.trim() ||
        `achat ${formatIntentQuantity(line.qty)} ${intentUnitWord(product.uom)} ${product.name}`,
      personToken: supplier.party.legalName,
      amount: Number(amount.toFixed(3)),
      currency: 'TND',
      confidence: 1,
      quantity: formatIntentQuantity(line.qty),
      uom: product.uom,
      productToken: product.name,
      operation: 'purchase',
      amountDecimal: amount.toFixed(3),
      issues: [],
    };
    const at = input.dto.at ?? todayInTunis();
    const suggestion = this.suggestion(
      'purchase',
      parsed,
      entity,
      intentProduct,
      at,
    );
    suggestion.relevance = 'high';
    result.parsed = parsed;
    result.entities = [entity];
    result.suggestions = [suggestion];
    result.openWorkflow = {
      href: suggestion.route,
      prefill: suggestion.prefill,
    };
    return result;
  }

  private suggestion(
    actionId: IntentActionId,
    parsed: IntentParsed,
    entity: ResolvedIntentEntity | null,
    product: IntentProduct | null,
    at: string,
  ): IntentSuggestionDto {
    const action = INTENT_ACTION_MAP.find((a) => a.id === actionId)!;
    const parsedComputed =
      parsed.computed === true &&
      parsed.unitPriceDecimal != null &&
      parsed.amountDecimal != null;
    let effectiveAmount = parsed.amount;
    let effectiveAmountDecimal = parsed.amountDecimal;
    const parsedPrice = product?.price ?? null;
    if (
      ['purchase', 'expense'].includes(actionId) &&
      parsed.quantity &&
      !parsed.amountDecimal &&
      parsedPrice
    ) {
      const total = multiplyDecimals(parsed.quantity, parsedPrice.unitPrice);
      if (total !== '0') {
        effectiveAmountDecimal = total;
        const numeric = Number(total);
        effectiveAmount =
          Number.isFinite(numeric) &&
          Number.isSafeInteger(Math.round(numeric * 1000))
            ? numeric
            : null;
      }
    }
    const requirements: string[] = [];
    if (
      !entity &&
      ![
        'journal',
        'fuel_fill',
        'customer_statement',
        'cash_collection',
      ].includes(actionId)
    )
      requirements.push(
        actionId === 'sale'
          ? 'Choisir le client'
          : actionId === 'salary_advance'
            ? 'Choisir l’employé'
            : 'Choisir le fournisseur',
      );
    if (!entity && actionId === 'fuel_fill')
      requirements.push('Choisir le véhicule (code ou immatriculation)');
    if (!entity && actionId === 'customer_statement')
      requirements.push('Choisir le client');
    if (actionId === 'fuel_fill') {
      if (!parsed.quantity || parsed.uom !== 'L')
        requirements.push('Préciser le volume en litres');
      if (!parsed.amountDecimal) requirements.push('Préciser le montant');
      requirements.push('Vérifier le type de plein et le kilométrage');
    }
    if (actionId === 'customer_statement')
      requirements.push('Vérifier la période du relevé');
    if (['purchase', 'expense', 'sale'].includes(actionId)) {
      if (!product) requirements.push('Choisir un article');
      if (!parsed.quantity)
        requirements.push(
          'Préciser la quantité si l’article est géré en stock',
        );
      if (actionId !== 'sale' && !parsedPrice && !parsedComputed)
        requirements.push('Tarif fournisseur applicable à renseigner');
      if (actionId === 'sale')
        requirements.push('Valider les lignes et taxes de vente');
    }
    if (['ap_payment', 'ar_payment', 'transfer'].includes(actionId)) {
      if (!parsed.amountDecimal) requirements.push('Préciser le montant');
      requirements.push('Choisir le mode et la source du règlement');
    }
    if (actionId === 'cash_collection') {
      if (!parsed.amountDecimal)
        requirements.push('Préciser le montant de la remise');
      requirements.push('Choisir le livreur et vérifier la date');
    }
    if (actionId === 'salary_payment')
      requirements.push(
        'Choisir un bulletin dont la validation est confirmée',
        'Vérifier le net et le mode de paiement',
      );
    if (actionId === 'salary_advance') {
      if (!parsed.amountDecimal)
        requirements.push('Préciser le montant de l’avance');
      requirements.push('Vérifier la fiche employé et la période');
    }
    if (actionId === 'journal')
      requirements.push(
        'Choisir les comptes, équilibrer et vérifier la période comptable',
      );
    const pieces = [
      entity?.label,
      product ? `${product.sku} — ${product.name}` : null,
    ];
    if (parsed.quantity) pieces.push(`${parsed.quantity} ${parsed.uom}`);
    const catalogueComputed =
      ['purchase', 'expense'].includes(actionId) &&
      parsed.quantity &&
      !parsed.amountDecimal &&
      parsedPrice &&
      effectiveAmountDecimal;
    if (effectiveAmountDecimal) {
      const basisLabel = catalogueComputed
        ? ` ${parsedPrice.priceBasis}`
        : ['purchase', 'expense', 'sale'].includes(actionId)
          ? ' TTC avant retenue'
          : '';
      pieces.push(`${effectiveAmountDecimal} TND${basisLabel}`);
    }
    if (parsedPrice)
      pieces.push(
        `Tarif ${parsedPrice.unitPrice} TND ${parsedPrice.priceBasis}/${parsedPrice.uom} au ${at}`,
      );
    if (
      ['purchase', 'expense'].includes(actionId) &&
      parsed.quantity &&
      !parsed.amountDecimal &&
      parsedPrice &&
      effectiveAmountDecimal
    ) {
      pieces.push(
        `Total calculé : ${parsed.quantity} ${parsed.uom ?? product?.uom ?? ''} × ${parsedPrice.unitPrice} TND = ${effectiveAmountDecimal} TND ${parsedPrice.priceBasis}`,
      );
    }
    if (parsedComputed)
      pieces.push(
        `Calcul : ${parsed.quantity ?? ''} ${parsed.uom ?? product?.uom ?? ''} × ${parsed.unitPriceDecimal} TND = ${parsed.amountDecimal} TND`,
      );
    if (
      parsed.amountDecimal &&
      parsed.quantity &&
      !parsed.unitPriceDecimal &&
      ['purchase', 'sale'].includes(actionId)
    ) {
      const derived = divideDecimalsToThree(
        parsed.amountDecimal,
        parsed.quantity,
      );
      if (derived !== null) {
        const lineTotal = multiplyDecimals(parsed.quantity, derived);
        if (lineTotal !== parsed.amountDecimal) {
          pieces.push(
            `Arrondi ligne : ${parsed.quantity} ${parsed.uom ?? product?.uom ?? ''} × ${derived} TND = ${lineTotal} TND`,
          );
        }
      }
    }
    pieces.push(...requirements);
    const prefill: Record<string, string> = {
      source: 'authority_x',
      actionId,
      raw: parsed.raw,
      at,
    };
    if (entity)
      Object.assign(prefill, { entityId: entity.id, entityKind: entity.kind });
    if (product) prefill.productId = product.id;
    if (parsed.quantity) prefill.quantity = parsed.quantity;
    if (parsed.uom) prefill.uom = parsed.uom;
    if (effectiveAmountDecimal) prefill.amount = effectiveAmountDecimal;
    if (actionId === 'fuel_fill') prefill.fuelFillType = 'FULL';
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          operation: parsed.operation,
          raw: parsed.raw,
          entityId: entity?.id ?? null,
          productId: product?.id ?? null,
          quantity: parsed.quantity,
          uom: parsed.uom,
          amountDecimal: effectiveAmountDecimal ?? null,
          unitPriceDecimal: parsed.unitPriceDecimal ?? null,
          priceId: parsedPrice?.id ?? null,
          computed: parsed.computed === true,
        }),
      )
      .digest('hex')
      .slice(0, 12);
    return {
      id: `${actionId}-${entity?.id ?? 'none'}-${product?.id ?? 'none'}-${fingerprint}`,
      actionId,
      icon: action.icon,
      title: action.title,
      description: pieces.filter(Boolean).join(' · '),
      route: routeForIntentAction(actionId, entity?.kind, entity?.id, {
        amount: effectiveAmount,
        label: entity?.label,
        quantity: parsed.quantity,
        uom: parsed.uom,
        productId: product?.id ?? null,
        productLabel: product ? `${product.sku} — ${product.name}` : null,
      }),
      score: requirements.length ? 70 : 100,
      prefill,
      entity,
      product,
      requirements,
      amount: effectiveAmount,
      currency: effectiveAmountDecimal ? 'TND' : null,
    };
  }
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

function removeEntityWords(
  query: string,
  entity: ResolvedIntentEntity | null,
): string {
  if (!entity) return query;
  const words = normalizeIntentText(`${entity.label} ${entity.code}`).split(
    /\s+/,
  );
  return query
    .split(/\s+/)
    .filter(
      (word) => !words.some((w) => w.startsWith(normalizeIntentText(word))),
    )
    .join(' ');
}

function formatIntentQuantity(value: Prisma.Decimal): string {
  const fixed = value.toFixed(3);
  return fixed.replace(/\.?0+$/, '') || '0';
}

function intentUnitWord(uom: string): string {
  switch (uom.toLowerCase()) {
    case 'l':
      return 'litre';
    case 'kg':
      return 'kg';
    case 'g':
      return 'g';
    default:
      return 'unité';
  }
}

type AccessRule = { moduleKey: string; permissions: PermissionKey[] };

const ACCESS_RULES = {
  supplier: {
    moduleKey: 'suppliers',
    permissions: [PERMISSION_KEYS.suppliersRead],
  },
  customer: {
    moduleKey: 'customers',
    permissions: [PERMISSION_KEYS.customersRead],
  },
  employee: { moduleKey: 'hr', permissions: [PERMISSION_KEYS.hrEmployeeRead] },
  vehicle: { moduleKey: 'fleet', permissions: [PERMISSION_KEYS.fleetManage] },
  fuel_fill: { moduleKey: 'fleet', permissions: [PERMISSION_KEYS.fleetManage] },
  customer_statement: {
    moduleKey: 'customers',
    permissions: [PERMISSION_KEYS.customersRead],
  },
  products: {
    moduleKey: 'products',
    permissions: [PERMISSION_KEYS.productsRead],
  },
  tax: { moduleKey: 'tax', permissions: [PERMISSION_KEYS.taxRead] },
  purchase: {
    moduleKey: 'procurement',
    permissions: [
      PERMISSION_KEYS.procurementPoWrite,
      PERMISSION_KEYS.procurementPoApprove,
      PERMISSION_KEYS.procurementPoSend,
      PERMISSION_KEYS.procurementReceiptPost,
    ],
  },
  sale: {
    moduleKey: 'sales',
    permissions: [PERMISSION_KEYS.salesWrite, PERMISSION_KEYS.salesConfirm],
  },
  ap_payment: {
    moduleKey: 'finance',
    permissions: [PERMISSION_KEYS.financeAllocate],
  },
  ar_payment: {
    moduleKey: 'finance',
    permissions: [PERMISSION_KEYS.financeAllocate],
  },
  cash_collection: {
    moduleKey: 'cash',
    permissions: [PERMISSION_KEYS.cashCollect],
  },
  transfer: {
    moduleKey: 'finance',
    permissions: [PERMISSION_KEYS.financeArWrite],
  },
  expense: {
    moduleKey: 'finance',
    permissions: [PERMISSION_KEYS.financeArWrite],
  },
  journal: {
    moduleKey: 'accounting',
    permissions: [PERMISSION_KEYS.accountingWrite],
  },
  salary_payment: {
    moduleKey: 'hr',
    permissions: [PERMISSION_KEYS.hrEmployeeWrite],
  },
  salary_advance: {
    moduleKey: 'hr',
    permissions: [PERMISSION_KEYS.hrEmployeeWrite],
  },
  wage: { moduleKey: 'hr', permissions: [PERMISSION_KEYS.hrWageRead] },
} satisfies Record<string, AccessRule>;
