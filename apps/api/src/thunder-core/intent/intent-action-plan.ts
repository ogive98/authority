import {
  PERMISSION_KEYS as P,
  type PermissionKey,
} from '../../permissions/permission.constants';
import type { XAction, XOperation } from './intent-actions.dto';

type Definition = {
  label: string;
  module: string;
  permissions: PermissionKey[];
};
export const ACTION_DEFINITIONS: Record<XAction, Definition> = {
  receive_purchase: {
    label: 'Enregistrer la réception',
    module: 'procurement',
    permissions: [P.procurementReceiptPost],
  },
  record_sale: {
    label: 'Enregistrer la vente',
    module: 'sales',
    permissions: [P.salesWrite, P.salesConfirm],
  },
  record_payment: {
    label: 'Enregistrer le règlement',
    module: 'finance',
    permissions: [P.financeArWrite, P.financeAllocate],
  },
  post_accounting: {
    label: 'Comptabiliser définitivement',
    module: 'accounting',
    permissions: [P.accountingWrite, P.accountingPost],
  },
  transfer_order: {
    label: 'Générer l’ordre de virement',
    module: 'finance',
    permissions: [P.financeArWrite],
  },
  withholding_attestation: {
    label: 'Attestation interne de retenue',
    module: 'tax',
    permissions: [P.taxRead],
  },
  export_pdf: { label: 'Exporter en PDF', module: '', permissions: [] },
  export_excel: { label: 'Exporter en Excel', module: '', permissions: [] },
  print_preview: {
    label: 'Aperçu puis impression',
    module: '',
    permissions: [],
  },
};
export const BASE_ACTIONS: Record<XOperation, XAction[]> = {
  purchase: ['receive_purchase', 'record_payment'],
  expense: ['receive_purchase', 'record_payment'],
  sale: ['record_sale', 'record_payment'],
  ap_payment: ['record_payment'],
  ar_payment: ['record_payment'],
  salary_payment: ['record_payment'],
  transfer: ['record_payment'],
  journal: ['post_accounting'],
};

export function actionsFor(operation: XOperation) {
  const base = BASE_ACTIONS[operation];
  const ids: XAction[] = [...base];
  if (!ids.includes('post_accounting')) ids.push('post_accounting');
  if (!['ar_payment', 'sale', 'journal'].includes(operation))
    ids.push('transfer_order');
  if (['purchase', 'expense', 'ap_payment', 'transfer'].includes(operation))
    ids.push('withholding_attestation');
  const documents = ids.filter(
    (id) => id !== 'post_accounting' || operation === 'journal',
  );
  ids.push('export_pdf', 'export_excel', 'print_preview');
  return ids.map((id) => {
    const dependencies: XAction[] =
      id === 'transfer_order' || id === 'withholding_attestation'
        ? ['record_payment']
        : id === 'print_preview'
          ? ['export_pdf']
          : [];
    const requiresAny: XAction[] =
      id === 'post_accounting' && operation !== 'journal'
        ? [...base]
        : id === 'export_pdf' || id === 'export_excel'
          ? [...documents]
          : [];
    return {
      id,
      label: ACTION_DEFINITIONS[id].label,
      dependencies,
      requiresAny,
    };
  });
}
