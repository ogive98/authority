import type { SalubritaCertLine } from '../inventory/inventory.service';

export type SalubritaCertificateModel = {
  packDate: string;
  company: {
    legalName: string;
    addressLines: string[];
  };
  items: SalubritaCertLine[];
};

function esc(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** DD/MM/YYYY from an ISO day. */
export function dateFr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

const CSS = `
@page { size: A4 portrait; margin: 14mm; }
html, body { margin: 0; }
body { font-family: "Times New Roman", Georgia, serif; color: #000; background: #fff; font-size: 10.5pt; line-height: 1.35; }
header { display: flex; justify-content: space-between; gap: 10mm; border-bottom: 1px solid rgba(0,0,0,.2); padding-bottom: 4mm; font-size: 9.5pt; }
header p { margin: 0; }
header .right { text-align: right; }
h1 { font-size: 14pt; text-transform: uppercase; letter-spacing: .4pt; text-align: center; margin: 7mm 0 2mm; }
.center { text-align: center; margin: 1mm 0; }
.company { text-align: center; font-weight: 700; font-size: 12pt; margin: 1mm 0; }
.intro { margin: 6mm 0 3mm; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
th { border-bottom: 1.5px solid #000; padding: 1.5mm 2mm; text-align: left; font-weight: 700; }
td { border-bottom: 1px solid rgba(0,0,0,.2); padding: 1mm 2mm; vertical-align: top; }
td.mono { font-family: "Courier New", monospace; }
footer { margin-top: 8mm; font-size: 9.5pt; }
footer p { margin: 1.5mm 0; }
footer .bold { font-weight: 700; }
`;

/** D341 — server-side salubrité certificate (same content as the web sheet). */
export function renderSalubritaCertificateHtml(
  m: SalubritaCertificateModel,
): string {
  const rows = m.items
    .map(
      (r) => `<tr>
      <td class="mono">${esc(r.productSku)}</td>
      <td>${esc(r.productName)}</td>
      <td class="mono">${esc(dateFr(r.productionDate))}</td>
      <td class="mono">${esc(dateFr(r.packDate))}</td>
      <td class="mono">${esc(dateFr(r.dlc))}</td>
      <td class="mono">${r.daysAfterPack}</td>
    </tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>Certificat de salubrité — ${esc(dateFr(m.packDate))}</title>
<style>${CSS}</style>
</head>
<body>
<header>
  <div>
    <p><strong>Dr. Mohamed METHNANI</strong></p>
    <p>Medicine Vétérinaire</p>
    <p>65, Rue Mimosas 2080 Ariana</p>
    <p>Tel: +216-20342809</p>
  </div>
  <div class="right">
    <p><strong>Dr. Mohamed METHNANI</strong></p>
    <p>Medicine Vétérinaire</p>
    <p>65, Rue Mimosas 2080 Ariana</p>
    <p>Tel: +216-20342809</p>
    <p style="margin-top:4mm">Tunis, le ${esc(dateFr(m.packDate))}</p>
  </div>
</header>

<h1>Certificat de salubrité produit de</h1>
<p class="company">${esc(m.company.legalName)}</p>
${m.company.addressLines
  .map((line) => `<p class="center">${esc(line)}</p>`)
  .join('\n')}

<p class="intro">Je soussigné Dr. Mohamed Methnani certifie avoir examiné ce jour les produits suivants&nbsp;:</p>

<table>
  <thead>
    <tr>
      <th>COD Prod.</th>
      <th>DESIGNATION</th>
      <th>Date Production</th>
      <th>Date emballage</th>
      <th>DLC</th>
      <th>Jour après emballage</th>
    </tr>
  </thead>
  <tbody>
    ${rows}
  </tbody>
</table>

<footer>
  <p>Ces produits sont retenus salubres et propres à la consommation humaine au moment de l'examen.</p>
  <p>Et suivant les analyses de laboratoire effectuées régulièrement</p>
  <p class="bold">Le Numéro de Lot se réfère à la Date de Production</p>
</footer>
</body>
</html>`;
}
