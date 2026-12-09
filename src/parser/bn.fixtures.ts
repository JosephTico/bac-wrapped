/** Synthetic Banco Nacional account statement in the real layout's geometry; every name and number is invented. */
import type { TextLine } from './extract'
import { sheet } from './fixtures'

const AMOUNT = 473
const BALANCE = 599

type Row = [date: string, reference: string, description: string, amount: string, balance: string]

/** A period across December and January, opening balance ₡100,000.00. */
const rows: Row[] = [
  ['16-12', '100001', 'BNCR/Cargo mensualidad anualidad tarj 12 CRC', '500.00-', '99,500.00'],
  ['18-12', '10000002', 'ANA MORA SOLIS/SIN DESCRIPCION', '20,000.00+', '119,500.00'],
  ['20-12', '100003', '19-12-26 SUPER DE PRUEBA SAN JOSE CR', '5,250.50-', '114,249.50'],
  ['28-12', '10000004', 'BNCR/Pizza viernes 88887777', '3,000.00-', '111,249.50'],
  ['02-01', '10000005', 'EMPRESA EJEMPLO S.A./PLANILLA QUINCENA', '250,000.00+', '361,249.50'],
  ['03-01', '10000006', '02-01-27 LUIS PEREZ ROJAS/PAGO alquiler 123456789012-', '150,000.00-', '211,249.50'],
  ['05-01', '10000007', 'TIENDA DEMO SAN/regalo cumple 87776666', '4,000.00-', '207,249.50'],
  ['07-01', '100008', '05-01-27 APP DEMO.COM 800-555-0000 US', '12.00-', '207,237.50'],
  ['15-01', '100009', '15-01-27 BNCR/INTERESES GANADOS EN SU CUENTA DE AHORRO', '1.25+', '207,238.75'],
]

/** One page: header, nine movements, footer totals. */
export const bnAccountStatement: TextLine[] = (() => {
  const s = sheet()
  s.add([9, 'Estado de Cuenta'], [519, 'Teléfono: (506)2000-0000'])
  s.add([9, 'AHO Colones'], [537, 'San José, Costa Rica'])
  s.add([526, 'Internet: www.bncr.fi.cr'])
  s.add([9, 'Número de cuenta:'])
  s.add([9, '100-01-000-012345-6'], [543, 'SWIFT: BNCRCRSJ'])
  s.add([10, 'Datos del cliente'])
  s.add([10, 'Nombre:'], [89, 'ANA MORA SOLIS'], [300, 'AVISO DE PRUEBA SOBRE COMISIONES'])
  s.add([10, 'Correo:'], [89, 'ana@example.com'])
  s.add([10, 'Cuenta Cliente:'], [89, '15100010012345678'])
  s.add([10, 'Cuenta IBAN:'], [89, 'CR05 0151 0001 0012 3456 78'])
  s.add([10, 'Tasa Interés Pasiva:'], [89, '1.00%'])
  s.add([10, 'Fecha último estado:'], [89, '15/12/2026'])
  s.add([10, 'Fecha éste estado:'], [89, '15/01/2027'])
  s.add([16, 'FECHA'], [62, 'NÚMERO'], [204, 'DESCRIPCIÓN'], [399, 'MONTO'], [511, 'SALDO DIARIO'])
  for (const [date, reference, description, amount, balance] of rows) {
    s.add([9, date], [49, reference], [111, description], { right: AMOUNT, text: amount }, { right: BALANCE, text: balance })
  }
  s.add([48, 'Saldo Anterior'], [202, 'Débitos'], [354, 'Créditos'], [501, 'Saldo Actual'])
  s.add([150, 'Cantidad'], [232, 'Monto'], [303, 'Cantidad'], [383, 'Monto'])
  s.add({ right: 136, text: '100,000.00' }, { right: 191, text: '6' }, { right: 291, text: '162,762.50' }, { right: 341, text: '3' }, { right: 442, text: '270,001.25' }, { right: 599, text: '207,238.75' })
  s.add([44, 'Saldo Congelado'], [186, 'Saldo Bloqueado'], [332, 'Sobregiro Autorizado'], [493, 'Saldo Disponible'])
  s.add({ right: 136, text: '0.00' }, { right: 291, text: '0.00' }, { right: 442, text: '0.00' }, { right: 599, text: '207,238.75' })
  return s.lines
})()
