import type { ModuleManifest } from '../manifest.types';

/**
 * Paie — bulletins, campagnes, exports et comptabilisation.
 * Taux et barèmes viennent uniquement des Préférences validées (CNSS/IRPP) :
 * le module orchestre, il n'invente aucune règle fiscale.
 */
export const payrollManifest: ModuleManifest = {
  id: 'payroll',
  name: 'Paie',
  version: '1.0.0',
  apiVersion: '1',
  description:
    'Paie — bulletins et campagnes, CNSS/IRPP depuis Préférences validées, exports PDF/SEPA et comptabilisation',
  capabilities: [
    {
      key: 'payroll.bulletins.read',
      moduleId: 'payroll',
      version: '1',
      description: 'Lire les bulletins, avances et ordres de virement de paie',
      permissionKey: 'payroll.read',
      riskLevel: 'high',
    },
    {
      key: 'payroll.bulletins.write',
      moduleId: 'payroll',
      version: '1',
      description: 'Créer et valider les bulletins de paie',
      permissionKey: 'payroll.write',
      riskLevel: 'high',
      requiresAudit: true,
    },
    {
      key: 'payroll.runs.execute',
      moduleId: 'payroll',
      version: '1',
      description: 'Exécuter une campagne de paie sur une période',
      permissionKey: 'payroll.write',
      riskLevel: 'high',
      requiresAudit: true,
      requiresIdempotency: true,
    },
    {
      key: 'payroll.exports.generate',
      moduleId: 'payroll',
      version: '1',
      description: 'Générer les PDF, ordres SEPA et déclarations CNSS/IRPP',
      permissionKey: 'payroll.export',
      riskLevel: 'medium',
    },
    {
      key: 'payroll.gl.post',
      moduleId: 'payroll',
      version: '1',
      description:
        'Comptabiliser les bulletins validés (charges, dettes, net à payer)',
      permissionKey: 'payroll.post',
      riskLevel: 'high',
      requiresAudit: true,
      requiresIdempotency: true,
    },
  ],
  commands: [
    'payroll.run.create',
    'payroll.bulletin.create',
    'payroll.bulletin.validate',
    'payroll.transfer.create',
    'payroll.transfer.confirm',
    'payroll.gl.post',
  ],
  queries: [
    'payroll.runs.list',
    'payroll.run.get',
    'payroll.bulletins.list',
    'payroll.bulletin.get',
    'payroll.bulletin.pdf',
    'payroll.transfer.sepa',
    'payroll.declarations.cnss',
    'payroll.declarations.irpp',
  ],
  permissions: [
    'payroll.read',
    'payroll.write',
    'payroll.export',
    'payroll.post',
  ],
  dependencies: [
    'platform',
    'organization',
    'identity',
    'hr',
    'finance',
    'accounting',
  ],
};
