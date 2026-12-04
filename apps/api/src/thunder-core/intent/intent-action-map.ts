export type IntentEntityKind =
  'supplier' | 'customer' | 'employee' | 'contact' | 'vehicle';

export type IntentActionId =
  | 'fuel_fill'
  | 'customer_statement'
  | 'purchase'
  | 'sale'
  | 'salary_payment'
  | 'salary_advance'
  | 'transfer'
  | 'ap_payment'
  | 'ar_payment'
  | 'cash_collection'
  | 'expense'
  | 'journal'
  | 'open_entity';

export type IntentActionDef = {
  id: IntentActionId;
  icon: string;
  title: string;
  module: string;
  route: string;
  entityKinds: IntentEntityKind[];
};

export const INTENT_ACTION_MAP: IntentActionDef[] = [
  {
    id: 'fuel_fill',
    icon: '⛽',
    title: 'Saisir un plein',
    module: 'fleet',
    route: '/fleet',
    entityKinds: ['vehicle'],
  },
  {
    id: 'customer_statement',
    icon: '▤',
    title: 'Mouvements du client',
    module: 'customers',
    route: '/customers',
    entityKinds: ['customer'],
  },
  {
    id: 'purchase',
    icon: '+',
    title: 'Achat fournisseur',
    module: 'procurement',
    route: '/procurement?tab=pos',
    entityKinds: ['supplier'],
  },
  {
    id: 'sale',
    icon: '+',
    title: 'Vente client',
    module: 'sales',
    route: '/sales',
    entityKinds: ['customer'],
  },
  {
    id: 'salary_payment',
    icon: '$',
    title: 'Paiement d’un salaire',
    module: 'hr',
    route: '/hr',
    entityKinds: ['employee'],
  },
  {
    id: 'salary_advance',
    icon: '↗',
    title: 'Avance sur salaire',
    module: 'hr',
    route: '/hr?tab=advances',
    entityKinds: ['employee'],
  },
  {
    id: 'transfer',
    icon: '⇄',
    title: 'Virement',
    module: 'finance',
    route: '/finance/banking',
    entityKinds: ['supplier', 'customer', 'employee'],
  },
  {
    id: 'ap_payment',
    icon: '◉',
    title: 'Paiement fournisseur',
    module: 'finance',
    route: '/finance/ap-bills',
    entityKinds: ['supplier'],
  },
  {
    id: 'ar_payment',
    icon: '◇',
    title: 'Encaissement client',
    module: 'finance',
    route: '/finance/payments',
    entityKinds: ['customer'],
  },
  {
    id: 'cash_collection',
    icon: '▣',
    title: 'Encaissement caisse',
    module: 'cash',
    route: '/cash?tab=collections',
    entityKinds: ['employee'],
  },
  {
    id: 'expense',
    icon: '$',
    title: 'Dépense',
    module: 'finance',
    route: '/finance/banking',
    entityKinds: ['supplier', 'contact'],
  },
  {
    id: 'journal',
    icon: '▣',
    title: 'Écriture comptable',
    module: 'accounting',
    route: '/accounting',
    entityKinds: ['supplier', 'customer'],
  },
  {
    id: 'open_entity',
    icon: '○',
    title: 'Ouvrir la fiche',
    module: 'master_data',
    route: '/suppliers',
    entityKinds: ['supplier', 'customer', 'employee', 'contact'],
  },
];

export function routeForIntentAction(
  actionId: IntentActionId,
  kind: IntentEntityKind | undefined,
  entityId?: string,
  opts?: {
    amount?: number | null;
    label?: string | null;
    quantity?: string | null;
    uom?: string | null;
    productId?: string | null;
    productLabel?: string | null;
  },
): string {
  const isUuid = (id?: string | null) => !!id && /^[0-9a-f-]{36}$/i.test(id);

  if (actionId === 'fuel_fill') {
    const qs = new URLSearchParams();
    qs.set('source', 'authority_x');
    qs.set('create', '1');
    qs.set('log', 'FUEL');
    qs.set('fuelFillType', 'FULL');
    if (opts?.quantity) qs.set('liters', opts.quantity);
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    return isUuid(entityId)
      ? `/fleet/${entityId}?${qs.toString()}`
      : `/fleet?${qs.toString()}`;
  }

  if (actionId === 'customer_statement') {
    const qs = new URLSearchParams({
      source: 'authority_x',
      tab: 'history',
    });
    return isUuid(entityId)
      ? `/customers/${entityId}?${qs.toString()}`
      : `/customers?${qs.toString()}`;
  }

  if (actionId === 'open_entity') {
    if (kind === 'customer') {
      return isUuid(entityId) ? `/customers/${entityId}` : '/customers';
    }
    if (kind === 'employee') return '/hr';
    return isUuid(entityId) ? `/suppliers/${entityId}` : '/suppliers';
  }

  if (actionId === 'purchase') {
    const qs = new URLSearchParams({
      source: 'authority_x',
      tab: 'pos',
      create: '1',
    });
    if (isUuid(entityId)) qs.set('supplierId', entityId!);
    if (opts?.label) qs.set('supplierName', opts.label);
    if (isUuid(opts?.productId)) qs.set('productId', opts!.productId!);
    if (opts?.productLabel) qs.set('productName', opts!.productLabel!);
    if (opts?.quantity) qs.set('quantity', opts.quantity);
    if (opts?.uom) qs.set('uom', opts.uom);
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    return `/procurement?${qs.toString()}`;
  }

  if (actionId === 'sale') {
    const qs = new URLSearchParams({
      source: 'authority_x',
      new: '1',
    });
    if (isUuid(entityId)) qs.set('customerId', entityId!);
    if (isUuid(opts?.productId)) qs.set('productId', opts!.productId!);
    if (opts?.productLabel) qs.set('productName', opts!.productLabel!);
    if (opts?.quantity) qs.set('quantity', opts.quantity);
    if (opts?.uom) qs.set('uom', opts.uom);
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    return `/sales?${qs.toString()}`;
  }

  if (actionId === 'salary_advance') {
    const qs = new URLSearchParams({
      source: 'authority_x',
      tab: 'advances',
      create: '1',
    });
    if (isUuid(entityId)) qs.set('employeeId', entityId!);
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    return `/hr?${qs.toString()}`;
  }

  if (actionId === 'expense') {
    const qs = new URLSearchParams({
      source: 'authority_x',
      create: '1',
      expense: '1',
    });
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    if (opts?.label) qs.set('vendorName', opts.label);
    return `/finance/banking?${qs.toString()}`;
  }

  // Cash remittance by a driver, recorded at the till and never auto-confirmed.
  if (actionId === 'cash_collection') {
    const qs = new URLSearchParams({
      source: 'authority_x',
      tab: 'collections',
      create: '1',
    });
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    if (isUuid(entityId)) qs.set('driverId', entityId!);
    return `/cash?${qs.toString()}`;
  }

  // Supplier settlement is a disbursement, not a new invoice.
  if (actionId === 'ap_payment') {
    const qs = new URLSearchParams();
    qs.set('source', 'authority_x');
    qs.set('create', '1');
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    if (opts?.label) qs.set('vendorName', opts.label);
    return `/finance/banking?${qs.toString()}`;
  }

  if (actionId === 'ar_payment') {
    const qs = new URLSearchParams();
    qs.set('source', 'authority_x');
    qs.set('create', '1');
    if (isUuid(entityId)) qs.set('customerId', entityId!);
    if (opts?.amount != null) qs.set('amount', String(opts.amount));
    if (opts?.label) qs.set('customerName', opts.label);
    return `/finance/payments?${qs.toString()}`;
  }

  if (actionId === 'transfer') {
    return '/finance/banking?source=authority_x&note=treasury_pending';
  }

  const def = INTENT_ACTION_MAP.find((a) => a.id === actionId);
  return def?.route ?? '/';
}

export function buildPrefill(input: {
  actionId: IntentActionId;
  entityId?: string;
  entityKind?: IntentEntityKind;
  amount: number | null;
  currency: string | null;
  personToken: string | null;
}): Record<string, string> {
  const out: Record<string, string> = {};
  if (input.entityId) out.entityId = input.entityId;
  if (input.entityKind) out.entityKind = input.entityKind;
  if (input.amount != null) out.amount = String(input.amount);
  if (input.currency) out.currency = input.currency;
  if (input.personToken) out.personToken = input.personToken;
  out.actionId = input.actionId;
  out.source = 'authority_x';
  return out;
}
