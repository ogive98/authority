import { HttpStatus } from '@nestjs/common';
import type { LabelLayout } from './print-layout';
import { PRINT_ERROR_CODES } from './print.constants';
import { PrintException } from './print.exception';

export type PrintPreset = {
  code: string;
  name: string;
  widthMm: number;
  heightMm: number;
  /** Free-text hint used by the UI to suggest a product mapping. */
  productHint: string;
  html: string;
  /** Same overlay as absolute-mm elements, opened by the visual editor. */
  layout: LabelLayout;
};

/**
 * Overlay only: the paper is preprinted (FATTORIE COVELLI artwork), so the
 * template must not paint a background or a frame — just the variable block
 * inside the red zone measured on the customer's reference labels.
 * Red zone on the 99 × 99 mm BEURRE label: 12.3 / 31.7 mm → 88.8 / 82 mm.
 */
const BEURRE_SALE_HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<style>
  @page { size: 99mm 99mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 99mm; height: 99mm; background: transparent; }
  body { color: #000; font-family: Tahoma, Arial, sans-serif; }
  .zone {
    position: absolute; left: 12.3mm; top: 31.7mm;
    width: 76.5mm; height: 50.3mm;
    display: flex; flex-direction: column; align-items: center;
    justify-content: center; text-align: center;
  }
  .brand {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 7.5mm; font-weight: 700; letter-spacing: .4mm; line-height: 1;
  }
  .line {
    display: flex; gap: 1.2mm; align-items: baseline; justify-content: center;
    white-space: nowrap; font-size: 2.9mm; line-height: 1.6;
  }
  .ar { direction: rtl; unicode-bidi: isolate; font-size: 2.8mm; }
  .bold { font-weight: 700; }
  .mt { margin-top: 3.6mm; }
  .mt2 { margin-top: 1.6mm; }
</style>
</head>
<body>
  <div class="zone">
    <div class="brand">BEURRE</div>
    <div class="line mt">
      <span>Produit vendu par poids</span>
      <span class="ar">منتج يباع حسب الوزن</span>
    </div>
    <div class="line mt">
      <span class="bold">Date prod.:{{productionDate}}</span>
      <span class="ar">تاريخ الإنتاج :</span>
    </div>
    <div class="line mt2">
      <span class="bold">DLC:{{dlc}}</span>
      <span class="ar">التاريخ الأقصى للاستهلاك :</span>
    </div>
  </div>
</body>
</html>`;

/**
 * Bottom-left variable block of the 75 × 105 mm BURRATA label, matching the
 * BarTender model: "Poids net GR 200", production date, DLC, FROM.FRAIS.
 */
const BURRATA_DATA_200_HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<style>
  @page { size: 75mm 105mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 75mm; height: 105mm; background: transparent; }
  body { color: #000; font-family: Tahoma, Arial, sans-serif; }
  .poids {
    position: absolute; left: 4mm; top: 65.4mm;
    font-size: 3.2mm; font-weight: 700; line-height: 1;
    white-space: nowrap;
  }
  .gr { margin-left: 3mm; }
  .dates {
    position: absolute; left: 10.1mm; top: 73.6mm;
    font-size: 2.8mm; font-weight: 700; line-height: 3.85mm;
  }
  .line {
    display: flex; gap: .7mm; align-items: baseline; white-space: nowrap;
  }
  .ar { direction: rtl; unicode-bidi: isolate; }
  .from {
    position: absolute; left: 10.1mm; top: 81.8mm;
    font-size: 2.8mm; font-weight: 700; line-height: 1;
  }
</style>
</head>
<body>
  <div class="poids">Poids net<span class="gr">GR {{netWeight}}</span></div>
  <div class="dates">
    <div class="line">
      <span>Date prod.:{{productionDate}}</span>
      <span class="ar">تاريخ الإنتاج :</span>
    </div>
    <div class="line">
      <span>DLC:{{dlc}}</span>
      <span class="ar">التاريخ الأقصى للاستهلاك :</span>
    </div>
  </div>
  <div class="from">FROM.FRAIS</div>
</body>
</html>`;

/** Same measured overlay as the HTML above, element by element in mm. */
const BEURRE_SALE_LAYOUT: LabelLayout = {
  version: 1,
  elements: [
    {
      id: 'brand',
      kind: 'text',
      text: 'BEURRE',
      suffix: null,
      suffixRtl: false,
      suffixGapMm: 1.2,
      xMm: 12.3,
      yMm: 41.7,
      widthMm: 76.5,
      fontSizeMm: 7.5,
      bold: true,
      italic: false,
      align: 'center',
      rotationDeg: 0,
      lineHeight: 1,
      font: 'serif',
    },
    {
      id: 'weight-note',
      kind: 'text',
      text: 'Produit vendu par poids',
      suffix: 'منتج يباع حسب الوزن',
      suffixRtl: true,
      suffixGapMm: 1.2,
      xMm: 12.3,
      yMm: 52.8,
      widthMm: 76.5,
      fontSizeMm: 2.9,
      bold: false,
      italic: false,
      align: 'center',
      rotationDeg: 0,
      lineHeight: 1.6,
      font: 'sans',
    },
    {
      id: 'production-date',
      kind: 'productionDate',
      text: 'Date prod.:{{productionDate}}',
      suffix: 'تاريخ الإنتاج :',
      suffixRtl: true,
      suffixGapMm: 1.2,
      xMm: 12.3,
      yMm: 61.1,
      widthMm: 76.5,
      fontSizeMm: 2.9,
      bold: true,
      italic: false,
      align: 'center',
      rotationDeg: 0,
      lineHeight: 1.6,
      font: 'sans',
    },
    {
      id: 'dlc',
      kind: 'dlc',
      text: 'DLC:{{dlc}}',
      suffix: 'التاريخ الأقصى للاستهلاك :',
      suffixRtl: true,
      suffixGapMm: 1.2,
      xMm: 12.3,
      yMm: 67.3,
      widthMm: 76.5,
      fontSizeMm: 2.9,
      bold: true,
      italic: false,
      align: 'center',
      rotationDeg: 0,
      lineHeight: 1.6,
      font: 'sans',
    },
  ],
};

const BURRATA_DATA_200_LAYOUT: LabelLayout = {
  version: 1,
  elements: [
    {
      id: 'net-weight',
      kind: 'netWeight',
      text: 'Poids net',
      suffix: 'GR {{netWeight}}',
      suffixRtl: false,
      suffixGapMm: 3,
      xMm: 4,
      yMm: 65.4,
      widthMm: null,
      fontSizeMm: 3.2,
      bold: true,
      italic: false,
      align: 'left',
      rotationDeg: 0,
      lineHeight: 1,
      font: 'sans',
    },
    {
      id: 'production-date',
      kind: 'productionDate',
      text: 'Date prod.:{{productionDate}}',
      suffix: 'تاريخ الإنتاج :',
      suffixRtl: true,
      suffixGapMm: 0.7,
      xMm: 10.1,
      yMm: 73.6,
      widthMm: null,
      fontSizeMm: 2.8,
      bold: true,
      italic: false,
      align: 'left',
      rotationDeg: 0,
      lineHeight: 1.375,
      font: 'sans',
    },
    {
      id: 'dlc',
      kind: 'dlc',
      text: 'DLC:{{dlc}}',
      suffix: 'التاريخ الأقصى للاستهلاك :',
      suffixRtl: true,
      suffixGapMm: 0.7,
      xMm: 10.1,
      yMm: 77.45,
      widthMm: null,
      fontSizeMm: 2.8,
      bold: true,
      italic: false,
      align: 'left',
      rotationDeg: 0,
      lineHeight: 1.375,
      font: 'sans',
    },
    {
      id: 'from-frais',
      kind: 'text',
      text: 'FROM.FRAIS',
      suffix: null,
      suffixRtl: false,
      suffixGapMm: 1.2,
      xMm: 10.1,
      yMm: 81.8,
      widthMm: null,
      fontSizeMm: 2.8,
      bold: true,
      italic: false,
      align: 'left',
      rotationDeg: 0,
      lineHeight: 1,
      font: 'sans',
    },
  ],
};

/**
 * HTML presets rebuilt from the customer's BarTender models
 * (ULTIMO ETICHETTE MARS 2021: BEURRE SALE.btw, BURRATA CON DATA 2001.btw)
 * and their red-frame reference prints.
 */
export const PRINT_PRESETS: readonly PrintPreset[] = [
  {
    code: 'BEURRE-SALE',
    name: 'Beurre salé — 99 × 99 mm',
    widthMm: 99,
    heightMm: 99,
    productHint: 'BEURRE',
    html: BEURRE_SALE_HTML,
    layout: BEURRE_SALE_LAYOUT,
  },
  {
    code: 'BURRATA-DATA-200',
    name: 'Burrata 200 g — 75 × 105 mm',
    widthMm: 75,
    heightMm: 105,
    productHint: 'BURRATA',
    html: BURRATA_DATA_200_HTML,
    layout: BURRATA_DATA_200_LAYOUT,
  },
];

/** Editor seed for a template installed before layouts existed. */
export function presetLayoutForCode(code: string): LabelLayout | null {
  return PRINT_PRESETS.find((preset) => preset.code === code)?.layout ?? null;
}

export function findPrintPreset(code: string): PrintPreset {
  const preset = PRINT_PRESETS.find((item) => item.code === code);
  if (!preset) {
    throw new PrintException(
      PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
      `Unknown print preset: ${code}`,
      HttpStatus.NOT_FOUND,
      { code },
    );
  }
  return preset;
}
