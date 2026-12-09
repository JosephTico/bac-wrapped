/**
 * Synthetic statement lines for tests. Column geometry matches the real BAC
 * layouts; every name, number and amount is invented.
 */
import type { TextItem, TextLine } from './extract'

/** Rough glyph width; only right edges of amounts matter to the parsers. */
const CHAR = 4.4

export type Cell = [x: number, text: string] | { right: number; text: string }

function line(page: number, y: number, cells: Cell[]): TextLine {
  const items: TextItem[] = cells.map((cell) => {
    if (Array.isArray(cell)) return { x: cell[0], text: cell[1], width: cell[1].length * CHAR }
    const width = cell.text.length * CHAR
    return { x: cell.right - width, text: cell.text, width }
  })
  return { page, y, items, text: items.map((item) => item.text).join(' ') }
}

export interface Sheet {
  add(...cells: Cell[]): void
  pageBreak(): void
  lines: TextLine[]
}

/** Builds lines top to bottom, one page at a time. */
export function sheet(): Sheet {
  const lines: TextLine[] = []
  let page = 1
  let y = 700
  return {
    add(...cells: Cell[]) {
      lines.push(line(page, y, cells))
      y -= 11
    },
    pageBreak() {
      page += 1
      y = 700
    },
    lines,
  }
}

// Card columns (right edges).
const CRC = 501
const USD = 571
const PAY = { crc: 385, crcInterest: 447, usd: 509, usdInterest: 571 }

interface CardBlock {
  brand: string
  account: string
  cut: string
  plan: string
  build: (s: Sheet) => void
  /** `Puntos:` plan, `Deducción por atraso`, `Asignados`, printed beside the rates table. */
  loyalty?: [plan: string, deduction: string, balance: string]
}

function cardStatement(summary: [mask: string, brand: string, plan: string][], blocks: CardBlock[]): TextLine[] {
  const s = sheet()
  s.add([45, 'ANA PRUEBA SOLANO'])
  for (const [mask, brand, plan] of summary) {
    s.add([36.5, 'NÚMERO DE TARJETA'], [139, 'MARCA DE TARJETA'], [242, 'PLAN DE LEALTAD'], [475, 'PAGO MÍNIMO'])
    s.add([40, mask], [149, brand], [241, plan], [322, 'CRC'], [403, '0'], { right: 468, text: '0.00' })
  }
  for (const block of blocks) {
    s.pageBreak()
    s.add([38, 'Marca de tarjeta:'], [104, block.brand], [255, 'Para presentar un reclamo, BAC pone a su disposición'])
    s.add([38, 'Número de cuenta:'], [115, block.account])
    s.add([38, 'Dueño de la cuenta:'])
    s.add([255, 'número de gestión con el cual podrá darle seguimiento'])
    s.add([38, 'ANA PRUEBA SOLANO'], [255, 'presente documentación adicional'])
    s.add([38, 'Fecha de corte:'], [100, block.cut], [255, 'oficiales y se la solicitará de forma digital.'])
    s.add([38, 'Plan de lealtad:'], [100, block.plan])
    s.add([55, block.cut], [110, 'Pago Mínimo en Colones'], { right: 298, text: '0.00' })
    s.pageBreak()
    s.add([180, 'Movimientos de la tarjeta de crédito'])
    block.build(s)
    s.add([40, 'Saldos al corte por rubro'])
    s.add([40, '(Suma de B + E)'], [200, '(Suma de C + D + F)'])
    if (block.loyalty) {
      const [plan, deduction, balance] = block.loyalty
      s.add([249, '% Colones'], [321, '% Dólares'], [390, `Puntos: ${plan}`])
      s.add([40, 'Tasa Nominal Anual'], [240, '30.0000000%'], [310, '25.0000000%'], [390, `Deducción por atraso: ${deduction}`])
      s.add([40, 'Tasa Interés Total Anualizada'], [240, '30.0000000%'], [310, '25.0000000%'], [390, `Asignados: ${balance}`])
    }
  }
  return s.lines
}

const paymentHeader = (s: Sheet) =>
  s.add([43.5, 'N. Referencia'], [103, 'Fecha de pago'], [201, 'Concepto/Descripción'], { right: 379.6, text: 'Transacción' }, { right: 436.9, text: 'Interés en' }, { right: 503.6, text: 'Transacción' }, { right: 560.9, text: 'Interés en' })
const movementHeader = (s: Sheet) =>
  s.add([43.5, 'N. Referencia'], [103, 'Fecha de pago'], [196, 'Concepto/Descripción'], [337, 'Lugar'], [392, 'Moneda'], { right: 485.7, text: 'Monto en' }, { right: 555.7, text: 'Monto en' })
const empty = (s: Sheet) => s.add([227, 'No se registran transacciones en el periodo.'])

/**
 * `EstadoCta_…_COM` generation (May–Dec): two accounts; the first has an
 * additional cardholder, a refund, IVA and a page break inside section B; the
 * second has no movement.
 */
export const cardNewGeneration: TextLine[] = cardStatement(
  [
    ['************2222', 'VISA', 'MILLAS DEMO'],
    ['***********7777', 'AMERICAN EXPRESS', 'PUNTOS DEMO'],
  ],
  [
    {
      brand: 'VISA',
      account: '************1111',
      cut: '6-DIC-26',
      plan: 'MILLAS DEMO',
      build(s) {
        s.add([40, 'Saldo Anterior 7-NOV-26'], { right: 361, text: '1,000.00' })
        s.add([43, 'A) Detalle de pago del periodo'])
        paymentHeader(s)
        s.add([164, '************2222'])
        s.add([40, '9000000000001'], [110, '16-NOV-26'], [164, 'PAGO RECIBIDO...001'], { right: PAY.crc, text: '10,000.00-' }, { right: PAY.crcInterest, text: '250.50-' })
        s.add([40, '9000000000001'], [110, '16-NOV-26'], [164, 'PAGO RECIBIDO...001'], { right: PAY.usd, text: '40.00-' }, { right: PAY.usdInterest, text: '0.25-' })
        s.add([40, 'Total de pagos recibidos'], { right: PAY.crc, text: '10,000.00-' }, { right: PAY.crcInterest, text: '250.50-' }, { right: PAY.usd, text: '40.00-' }, { right: PAY.usdInterest, text: '0.25-' })
        s.add([43, 'B) Detalle de compras del periodo'])
        movementHeader(s)
        s.add([164, '************2222'], [317, 'ANA /'])
        s.add([40, '110899000001'], [113, '7-NOV-26'], [164, 'CAFE INVENTADO_ SAN'], [317, 'JOSE_ CRI'], [398.8, 'CRC'], { right: CRC, text: '3,500.00' })
        s.add([40, '111499000001'], [110, '13-NOV-26'], [164, 'TIENDA FICTICIA'], [317, 'BOGOTA'], [398.8, 'USD'], { right: USD, text: '25.10' })
        s.add([40, '111599000001'], [110, '14-NOV-26'], [164, 'TIENDA FICTICIA'], [317, 'BOGOTA'], [398.8, 'USD'], { right: USD, text: '5.10-' })
        s.pageBreak()
        s.add([43, 'B) Detalle de compras del periodo'])
        movementHeader(s)
        s.add([164, '************3333'], [317, 'LUIS /'])
        s.add([40, '112099000001'], [110, '19-NOV-26'], [164, 'SUPER DE PRUEBA_ ALA'], [317, 'JUELA_ CRI'], [398.8, 'CRC'], { right: CRC, text: '1234,000.00' })
        s.add([40, '112099000002'], [110, '20-NOV-26'], [164, 'SERVICIO SIN LUGAR 0001'], [398.8, 'USD'], { right: USD, text: '.99' })
        s.add([40, 'Total de compras del periodo (del 7-NOV-26 al 6-DIC-26)'], { right: CRC, text: '1237,500.00' }, { right: USD, text: '20.99' })
        s.add([43, 'C) Detalle de intereses'])
        s.add([220, 'Concepto/Descripción'], { right: 485.7, text: 'Monto en' }, { right: 555.7, text: 'Monto en' })
        s.add([40, 'Monto por intereses corrientes del periodo actual'], { right: CRC, text: '0.00' }, { right: USD, text: '1.50' })
        s.add([40, 'Reversión de intereses corrientes del periodo anterior'], { right: CRC, text: '250.50-' }, { right: USD, text: '0.00' })
        s.add([40, 'Total por concepto de intereses'], { right: CRC, text: '250.50-' }, { right: USD, text: '1.50' })
        s.add([43, 'D) Detalle de otros cargos'])
        movementHeader(s)
        s.add([164, '************2222'], [317, 'ANA /'])
        s.add([40, '1121101000001'], [110, '18-NOV-26'], [164, 'IVA -TIENDA FICTICIA BOG'], [317, 'OTA'], [398.8, 'USD'], { right: USD, text: '3.26' })
        s.add([40, '1122101000001'], [110, '19-NOV-26'], [164, 'CARGO POR REPOSICION'], [398.8, 'CRC'], { right: CRC, text: '2,000.00' })
        s.add([40, 'Total por concepto otros cargos'], { right: CRC, text: '2,000.00' }, { right: USD, text: '3.26' })
        s.add([43, 'E) Detalle de productos y servicios de elección voluntaria'])
        empty(s)
        s.add([43, 'F) Cargos por gestión evidenciable de cobro'])
        empty(s)
        s.add([43, 'G) Otras notas de crédito'])
        empty(s)
      },
    },
    {
      brand: 'AMERICAN EXPRESS',
      account: '************8888',
      cut: '6-DIC-26',
      plan: 'PUNTOS DEMO',
      build(s) {
        s.add([40, 'Saldo Anterior 7-NOV-26'], { right: 361, text: '0.00' })
        for (const heading of ['A) Detalle de pago del periodo', 'B) Detalle de compras del periodo', 'D) Detalle de otros cargos']) {
          s.add([43, heading])
          empty(s)
        }
      },
    },
  ],
)

/**
 * `EstadodeCuenta…` generation (Jan–Apr): a January cut with December rows,
 * an older plastic whose mask equals the account number, and a payment made
 * by an additional cardholder.
 */
export const cardOldGeneration: TextLine[] = cardStatement(
  [['************1111', 'VISA', 'MILLAS DEMO']],
  [
    {
      brand: 'VISA',
      account: '************1111',
      cut: '6-ENE-26',
      plan: 'MILLAS DEMO',
      build(s) {
        s.add([40, 'Saldo Anterior 7-DIC-25'], { right: 361, text: '0.00' })
        s.add([43, 'A) Detalle de pago del periodo'])
        paymentHeader(s)
        s.add([164, '************1111'])
        s.add([40, '1215136000001'], [112, '15-DIC-25'], [164, 'PAGO RECIBIDO...001'], { right: PAY.usd, text: '12.00-' })
        s.add([164, '************3333'])
        s.add([40, '1209136000002'], [114, '9-DIC-25'], [164, 'PAGO RECIBIDO...001'], { right: PAY.crc, text: '5,000.00-' })
        s.add([40, 'Total de pagos recibidos'], { right: PAY.crc, text: '5,000.00-' }, { right: PAY.crcInterest, text: '0.00' }, { right: PAY.usd, text: '12.00-' }, { right: PAY.usdInterest, text: '0.00' })
        s.add([43, 'B) Detalle de compras del periodo'])
        movementHeader(s)
        s.add([164, '************1111'], [317, 'ANA /'])
        s.add([40, '123099000001'], [112, '30-DIC-25'], [164, 'HOTEL IMAGINARIO'], [317, 'PALMA'], [398.8, 'USD'], { right: USD, text: '60.00' })
        s.add([40, '010399000001'], [114, '3-ENE-26'], [164, 'SODA DE MENTIRA_ SAN'], [317, 'JOSE_ CRI'], [398.8, 'CRC'], { right: CRC, text: '4,200.00' })
        s.add([40, 'Total de compras del periodo (del 7-DIC-25 al 6-ENE-26)'], { right: CRC, text: '4,200.00' }, { right: USD, text: '60.00' })
        for (const heading of ['C) Detalle de intereses', 'D) Detalle de otros cargos']) {
          s.add([43, heading])
          empty(s)
        }
      },
    },
  ],
)

// Bank columns (right edges).
const DEBIT = 519
const CREDIT = 594

interface BankBlock {
  iban: string
  currency: 'COLONES' | 'U.S. DOLLAR'
  /** [debit count, debit amount, credit count, credit amount] as printed. */
  summary: [string, string, string, string]
  rows: [reference: string, date: string, concept: string, side: 'debit' | 'credit', amount: string][]
}

function bankStatement(cut: string, blocks: BankBlock[], tiers: boolean): TextLine[] {
  const s = sheet()
  s.add([454, 'Fecha de corte:'])
  s.add([40, 'ANA PRUEBA SOLANO'], [454, cut])
  s.add([239, 'RESUMEN DE PRODUCTOS'])
  for (const block of blocks) {
    s.pageBreak()
    s.add([272, 'Tasas de interés escalonadas'], [425, 'Banco BAC San José SA'], [533, 'Fecha de Corte:'])
    s.add([22, 'Nombre:'], [62, 'ANA PRUEBA SOLANO'], [454, cut])
    s.add([22, 'Cuenta IBAN:'], [81, block.iban])
    if (tiers) s.add([262, '50'], [306, '5,000'], [375, '.05'])
    s.add([22, 'Moneda:'], [62, block.currency], ...(tiers ? ([[262, '5,001'], [306, 'màs'], [375, '.15']] as Cell[]) : []))
    s.add([252, 'CUADRO RESUMEN'])
    s.add([71, 'DÉBITOS'], [211, 'CRÉDITOS'], [430, 'SALDOS'])
    s.add([42, 'TOTAL'], [113, 'MONTO'], [187, 'TOTAL'], [255, 'MONTO'], [313, 'SALDO PROMEDIO'], [408, 'SALDO ANTERIOR'], [504, 'SALDO A LA FECHA'])
    const [debitCount, debitAmount, creditCount, creditAmount] = block.summary
    s.add({ right: 56, text: debitCount }, { right: 148, text: debitAmount }, { right: 206, text: creditCount }, { right: 274, text: creditAmount }, { right: 362, text: '.00' }, { right: 466, text: '.00' }, { right: 545, text: '.00' })
    s.add([22, 'Estado de Cuenta:'], [80, 'ACTIVA'], [200, 'Marca:'])
    const header = () => s.add([37.5, 'NO. REFERENCIA'], [146, 'FECHA'], [296, 'CONCEPTO'], { right: 502.6, text: 'DÉBITOS' }, { right: 580.7, text: 'CRÉDITOS' })
    header()
    block.rows.forEach(([reference, date, concept, side, amount], index) => {
      if (index === 2) {
        s.add([22, 'SERVICIO AL CLIENTE'])
        s.pageBreak()
        s.add([454, 'Fecha de corte:'])
        header()
      }
      s.add([53.5, reference], [148, date], [194, concept], { right: side === 'debit' ? DEBIT : CREDIT, text: amount })
    })
    s.add([18, 'ÚLTIMA LÍNEA'], [297, 'SALDO AL CORTE'], { right: CREDIT, text: '.00' })
  }
  return s.lines
}

/** `_Extracto_…` generation: December cut, millions printed as `1234,567.89`. */
export const bankOldGeneration: TextLine[] = bankStatement(
  '31/DIC/25',
  [
    {
      iban: 'CR05 0102 0000 9123 4567 80',
      currency: 'COLONES',
      summary: ['3', '1240,500.00', '1', '6,000.00'],
      rows: [
        ['900000001', 'DIC/01', 'SINPE_Móvil_Pizza_del_viernes_', 'credit', '6,000.00'],
        ['900000002', 'DIC/03', 'SINPE MOVIL Sin_Descripcion', 'debit', '2,500.00'],
        ['900000003', 'DIC/11', 'TEF A : 912345678', 'debit', '1234,000.00'],
        ['900000004', 'DIC/15', 'PAGO 400000******2222', 'debit', '4,000.00'],
      ],
    },
    {
      iban: 'CR06 0102 0000 9876 5432 10',
      currency: 'U.S. DOLLAR',
      summary: ['0', '0.00', '1', '2,000.00'],
      rows: [['010000001', 'DIC/12', 'Salario I Quincena Diciembre', 'credit', '2,000.00']],
    },
  ],
  false,
)

/** `EstadoCta_…__0000` generation: January cut with a December row, tiered rates, `.09`. */
export const bankNewGeneration: TextLine[] = bankStatement(
  '31/ENE/26',
  [
    {
      iban: 'CR06 0102 0000 9876 5432 10',
      currency: 'U.S. DOLLAR',
      summary: ['4', '212.09', '4', '1,350.15'],
      rows: [
        ['015000001', 'DIC/31', 'COMISION SALDO MINIMO/P/ DIC', 'debit', '.09'],
        ['406000001', 'ENE/02', 'TEF DE: 912345678', 'credit', '300.00'],
        ['301000001', 'ENE/05', 'DTR SINPE ANA_PRUEBA', 'credit', '50.00'],
        ['000070001', 'ENE/16', 'Pago: 400000*****72222', 'debit', '12.00'],
        ['087000001', 'ENE/20', 'RET. S/TARJETA ATM *0300000001', 'debit', '100.00'],
        ['960000001', 'ENE/22', 'CD SINPE BANCO EJEMPLO S.A.', 'debit', '100.00'],
        ['000000001', 'ENE/30', 'INTERESES', 'credit', '.15'],
        ['012000001', 'ENE/30', 'II Quincena Enero 2026', 'credit', '1,000.00'],
      ],
    },
  ],
  true,
)

/** Payroll from other employers and SINPE Móvil memos padded by other banks. */
export const bankOtherBanks: TextLine[] = bankStatement(
  '31/MAR/26',
  [
    {
      iban: 'CR07 0102 0000 9111 2223 30',
      currency: 'COLONES',
      summary: ['4', '70.00', '6', '3,870.00'],
      rows: [
        ['500000001', 'MAR/01', 'PLANILLA ACME DEMO S.A.', 'credit', '1,000.00'],
        ['500000002', 'MAR/02', 'TEF DE:NÓMINA EMPRESA FICTICIA', 'credit', '2,000.00'],
        ['500000003', 'MAR/03', 'Aguinaldo 2026', 'credit', '500.00'],
        ['500000004', 'MAR/04', 'Pago de salarios Demo', 'credit', '300.00'],
        ['500000005', 'MAR/05', 'SINPE MOVIL salario_de_mentira', 'credit', '50.00'],
        ['500000006', 'MAR/06', 'DTR:Planilla_casa', 'debit', '40.00'],
        ['500000007', 'MAR/07', 'SINPE_Móvil_Comida-60000000', 'credit', '20.00'],
        ['500000008', 'MAR/08', 'SINPE MOVIL PIZZA_AMIGO-600000', 'debit', '15.00'],
        ['500000009', 'MAR/09', 'SINPE MOVIL pan************', 'debit', '10.00'],
        ['500000010', 'MAR/10', 'SINPE MOVIL Cena_amigos___', 'debit', '5.00'],
      ],
    },
  ],
  false,
)

/**
 * January statement where one person holds the principal card of two
 * accounts, her name cut at different lengths, and an additional card under
 * another name sits inside the first account.
 */
export const cardHolders: TextLine[] = cardStatement(
  [
    ['************2222', 'VISA', 'MILLAS DEMO'],
    ['***********7777', 'AMERICAN EXPRESS', 'PUNTOS DEMO'],
  ],
  [
    {
      brand: 'VISA',
      account: '************1111',
      cut: '6-ENE-27',
      plan: 'MILLAS DEMO',
      build(s) {
        s.add([40, 'Saldo Anterior 7-DIC-26'], { right: 361, text: '0.00' })
        s.add([43, 'A) Detalle de pago del periodo'])
        paymentHeader(s)
        s.add([164, '************2222'])
        s.add([40, '9000000000002'], [110, '15-DIC-26'], [164, 'PAGO RECIBIDO...001'], { right: PAY.crc, text: '500.00-' })
        s.add([40, 'Total de pagos recibidos'], { right: PAY.crc, text: '500.00-' }, { right: PAY.crcInterest, text: '0.00' }, { right: PAY.usd, text: '0.00' }, { right: PAY.usdInterest, text: '0.00' })
        s.add([43, 'B) Detalle de compras del periodo'])
        movementHeader(s)
        s.add([164, '************2222'], [317, 'ANA /MORA'])
        s.add([40, '121099000001'], [110, '10-DIC-26'], [164, 'PANADERIA INVENTADA'], [317, 'HEREDIA'], [398.8, 'CRC'], { right: CRC, text: '1,000.00' })
        s.add([164, '************3333'], [317, 'LUIS /PE'])
        s.add([40, '121199000001'], [110, '11-DIC-26'], [164, 'LIBRERIA FICTICIA'], [317, 'QUITO'], [398.8, 'USD'], { right: USD, text: '10.00' })
        s.pageBreak()
        s.add([43, 'B) Detalle de compras del periodo'])
        movementHeader(s)
        s.add([40, '121299000001'], [110, '12-DIC-26'], [164, 'STREAMING DE PRUEBA'], [317, 'QUITO'], [398.8, 'USD'], { right: USD, text: '5.00' })
        s.add([40, 'Total de compras del periodo (del 7-DIC-26 al 6-ENE-27)'], { right: CRC, text: '1,000.00' }, { right: USD, text: '15.00' })
        s.add([43, 'D) Detalle de otros cargos'])
        movementHeader(s)
        s.add([164, '************3333'], [317, 'LUIS /PE'])
        s.add([40, '1212101000001'], [110, '12-DIC-26'], [164, 'IVA -STREAMING DE PRUEBA'], [398.8, 'USD'], { right: USD, text: '0.65' })
      },
    },
    {
      brand: 'AMERICAN EXPRESS',
      account: '************8888',
      cut: '6-ENE-27',
      plan: 'PUNTOS DEMO',
      build(s) {
        s.add([40, 'Saldo Anterior 7-DIC-26'], { right: 361, text: '0.00' })
        s.add([43, 'B) Detalle de compras del periodo'])
        movementHeader(s)
        s.add([164, '***********7777'], [317, 'ANA /MO'])
        s.add([40, '121599000001'], [110, '15-DIC-26'], [164, 'AEROLINEA DE PAPEL'], [317, 'PANAMA'], [398.8, 'USD'], { right: USD, text: '20.00' })
        s.add([40, 'Total de compras del periodo (del 7-DIC-26 al 6-ENE-27)'], { right: CRC, text: '0.00' }, { right: USD, text: '20.00' })
      },
    },
  ],
)

/**
 * One account with a loyalty block, two points redemptions among the
 * payments, every section C interest line, an annual fee in D and a
 * collection charge in F; a second account prints a loyalty block with a
 * late-payment deduction.
 */
export const cardCharges: TextLine[] = cardStatement(
  [
    ['************2222', 'VISA', 'MILLAS DEMO'],
    ['***********7777', 'AMERICAN EXPRESS', 'PUNTOS DEMO'],
  ],
  [
    {
      brand: 'VISA',
      account: '************1111',
      cut: '6-FEB-27',
      plan: 'MILLAS DEMO PLUS',
      loyalty: ['MILLAS DEMO PLUS', '0.00', '1,234.56'],
      build(s) {
        s.add([40, 'Saldo Anterior 7-ENE-27'], { right: 361, text: '0.00' })
        s.add([43, 'A) Detalle de pago del periodo'])
        paymentHeader(s)
        s.add([164, '************2222'])
        s.add([40, '9000000000003'], [110, '19-ENE-27'], [164, 'PAGO RECIBIDO...001'], { right: PAY.crc, text: '20,000.00-' }, { right: PAY.crcInterest, text: '300.00-' })
        s.add([40, '9000000000004'], [110, '19-ENE-27'], [164, 'PAGO RED PUNTOS COLO00001'], { right: PAY.crc, text: '5,000.00-' })
        s.add([40, '9000000000005'], [110, '19-ENE-27'], [164, 'PAGO RED PUNTOS COLO00002'], { right: PAY.crcInterest, text: '700.00-' })
        s.add([40, 'Total de pagos recibidos'], { right: PAY.crc, text: '25,000.00-' }, { right: PAY.crcInterest, text: '1,000.00-' }, { right: PAY.usd, text: '0.00' }, { right: PAY.usdInterest, text: '0.00' })
        s.add([43, 'B) Detalle de compras del periodo'])
        empty(s)
        s.add([43, 'C) Detalle de intereses'])
        s.add([220, 'Concepto/Descripción'], { right: 485.7, text: 'Monto en' }, { right: 555.7, text: 'Monto en' })
        const interest: [string, string][] = [
          ['Monto por intereses corrientes', '100.00'],
          ['Monto por intereses corrientes del periodo actual', '200.00'],
          ['Reversión de intereses corrientes del periodo anterior', '300.00-'],
          ['Monto por intereses no bonificables', '40.00'],
          ['Reversión de intereses por reversión de contracargos u otros', '50.00-'],
          ['Monto por intereses corrientes de periodos anteriores', '60.00'],
          ['Monto por intereses moratorios', '70.00'],
          ['Monto por intereses vencidos', '80.00'],
          ['Monto por intereses otras líneas de financiamiento', '90.00'],
        ]
        for (const [concept, amount] of interest) s.add([40, concept], { right: CRC, text: amount }, { right: USD, text: '0.00' })
        s.add([40, 'Total por concepto de intereses'], { right: CRC, text: '290.00' }, { right: USD, text: '0.00' })
        s.add([43, 'D) Detalle de otros cargos'])
        movementHeader(s)
        s.add([164, '************2222'], [317, 'ANA /'])
        s.add([40, '1201101000001'], [110, '20-ENE-27'], [164, 'CARGO POR ANUALIDAD'], [398.8, 'USD'], { right: USD, text: '50.00' })
        s.add([40, '1201101000002'], [110, '20-ENE-27'], [164, 'IVA -CARGO POR ANUALIDAD'], [398.8, 'USD'], { right: USD, text: '6.50' })
        s.add([43, 'F) Cargos por gestión evidenciable de cobro'])
        s.add([40, 'Fecha'], [200, 'Concepto/Descripción'], [337, 'Lugar'], [392, 'Moneda'], { right: 485.7, text: 'Monto en' }, { right: 555.7, text: 'Monto en' })
        s.add([110, '25-ENE-27'], [164, 'GESTION DE COBRO'], [398.8, 'USD'], { right: USD, text: '3.00' })
      },
    },
    {
      brand: 'AMERICAN EXPRESS',
      account: '************8888',
      cut: '6-FEB-27',
      plan: 'PUNTOS DEMO',
      loyalty: ['PUNTOS DEMO', '12.00', '.50'],
      build(s) {
        s.add([40, 'Saldo Anterior 7-ENE-27'], { right: 361, text: '0.00' })
        s.add([43, 'A) Detalle de pago del periodo'])
        empty(s)
      },
    },
  ],
)

/**
 * Bank charges named as in BAC's account fee schedule, next to debits that
 * must stay what they are: an automatic payment to a third party and an ATM
 * withdrawal.
 */
export const bankCharges: TextLine[] = bankStatement(
  '28/FEB/27',
  [
    {
      iban: 'CR07 0102 0000 9111 2223 30',
      currency: 'COLONES',
      summary: ['9', '75,690.00', '0', '.00'],
      rows: [
        ['600000001', 'FEB/01', 'COMISION POR SALDO MINIMO', 'debit', '2,500.00'],
        ['600000002', 'FEB/02', 'IVA COMISION SALDO MINIMO', 'debit', '325.00'],
        ['600000003', 'FEB/03', 'CARGO ANUALIDAD TARJETA DEBITO', 'debit', '3,100.00'],
        ['600000004', 'FEB/04', 'Membresía cuenta', 'debit', '1,000.00'],
        ['600000005', 'FEB/05', 'COMISION RETIRO OTRAS REDES', 'debit', '2,065.00'],
        ['600000006', 'FEB/06', 'CARGO POR REIMPRESION ESTADO DE CUENTA', 'debit', '1,500.00'],
        ['600000007', 'FEB/07', 'CARGO AUTOMATICO GIMNASIO DEMO', 'debit', '25,000.00'],
        ['600000008', 'FEB/08', 'CARGO SERVICIO ELECTRICO', 'debit', '20,200.00'],
        ['600000009', 'FEB/09', 'RET. S/TARJETA ATM *0300000002', 'debit', '20,000.00'],
      ],
    },
  ],
  false,
)
