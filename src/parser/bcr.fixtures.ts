/** Synthetic BCR account statement in the real layout's geometry; every name and number is invented. */
import type { TextLine } from './extract'
import { sheet, type Sheet } from './fixtures'

const DEBIT = 501
const CREDIT = 572

function header(s: Sheet) {
  s.add([261, 'Estado de Cuenta'])
  s.add([37, 'Cédula Jurídica : 4-000-000000'])
  s.add([37, 'Sr (a) :'], [94, 'MORA SOLIS ANA'])
  s.add([37, 'CR05015200001234567890'], [370, 'Período de Corte'])
  s.add([370, '01/03/2027 al 31/03/2027'])
  s.add([37, 'Cuenta IBAN'], [370, 'Ciclo de Corte : 1'])
  s.add([37, '001-0123456- 7 COLONES'])
  s.add([37, 'Cuenta de Ahorros'])
}

function columns(s: Sheet) {
  s.add([45, 'Fecha'], [98, 'Fecha'])
  s.add([36, 'Movimiento'], [94, 'Contable'], [140, 'Tarjeta'], [177, 'Documento'], [313, 'Concepto'], { right: DEBIT, text: 'Monto Débito' }, { right: CREDIT, text: 'Monto Crédito' })
}

function footer(s: Sheet) {
  s.add([38, 'Pág. 1 de 2'], [513, '1/4/2027 9:00:00 AM'])
  s.add([38, '/BCREstadosDeCuenta\\EstadoCuenta-AHORROS'], [469, 'Impreso por: BCR\\AccesoReportesPer'])
}

type Row = [date: string, card: string | null, document: string, concept: string, side: 'debit' | 'credit', amount: string]

const rows: Row[] = [
  ['02/03/27', '4321', '123456', 'COMPRAS EN COMERCIOS - 11112222 +002SODA LA ESQUINA', 'debit', '3,500.00'],
  ['03/03/27', '4321', '123457', 'COMPRAS EN COMERCIOS - 11112222 +002FARMACIA DEMO S', 'debit', '1,234,000.00'],
  ['04/03/27', null, '22223333', 'DTR TIEMPOREAL SINPE - Almuerzo_del_viernes__', 'debit', '6,000.00'],
  ['05/03/27', '4321', '123458', 'COMPRAS EN COMERCIOS - 11112222 +002FARMACIA DEMO S', 'credit', '500.00'],
  ['10/03/27', null, '33334444', 'LUIS PEREZ ROJAS - Alquiler_marzo', 'credit', '150,000.00'],
  ['15/03/27', null, '44445555', 'EMPRESA EJEMPLO SOCIEDAD ANONIMA - PLANILLA QUINCENA', 'credit', '400,000.00'],
  ['20/03/27', '4321', '55556666', 'RETIRO ATM - CAJERO CENTRAL', 'debit', '20,000.00'],
  ['31/03/27', null, '66667777', 'COMISION POR SALDO MINIMO', 'debit', '1,500.00'],
  ['31/03/27', null, '77778888', 'INTS GANADOS AHORROS - OFICINA CENTRAL (S)', 'credit', '.75'],
]

function rowCells(s: Sheet, [date, card, document, concept, side, amount]: Row) {
  s.add([38, date], [96, date], ...(card ? ([[153, card]] as [number, string][]) : []), [195, `${document} ${concept}`], { right: side === 'debit' ? DEBIT : CREDIT, text: amount })
}

/** Two pages, one colones account: card purchases and a reversal, SINPE out, a named transfer in, salary, ATM, a fee and interest. */
export const bcrAccountStatement: TextLine[] = (() => {
  const s = sheet()
  header(s)
  s.add([328, 'Saldo Anterior :'], { right: CREDIT, text: '2,000,000.00' })
  columns(s)
  rows.slice(0, 5).forEach((row) => rowCells(s, row))
  footer(s)
  s.pageBreak()
  header(s)
  columns(s)
  rows.slice(5).forEach((row) => rowCells(s, row))
  s.add([222, '---------- Última línea ----------'])
  s.add([334, 'Débitos / Créditos:'], { right: DEBIT, text: '1,265,000.00' }, { right: CREDIT, text: '550,500.75' })
  s.add([327, 'Saldo Final'], [378, ':'], { right: CREDIT, text: '1,285,500.75' })
  footer(s)
  return s.lines
})()
