/** Synthetic Credisiman card statement in the real layout's geometry; every name and number is invented. */
import type { TextLine } from './extract'
import { sheet } from './fixtures'

/** Right edges: purchases, payments (transaction and interest per currency), interest, the charges sections. */
const BUY = { crc: 614, usd: 834 }
const PAY = { crc: 613, crcInterest: 736, usd: 832, usdInterest: 938 }
const INTEREST = { crc: 651, usd: 891 }
const CHARGE = { crc: 790, usd: 933 }

/**
 * One account with a principal and an additional card, two payments and a
 * merchant reversal among the credits, purchases in both currencies with a
 * dollar IVA and a reward credit, every interest line style (amounts printed
 * just above their concept), an ATM fee, a voluntary insurance, an empty
 * collection section and the points box.
 */
export const credisimanCardStatement: TextLine[] = (() => {
  const s = sheet()
  s.add([315, 'ESTADO DE CUENTA DE TARJETA DE CRÉDITO'])
  s.add([263, 'DATOS GENERALES'], [737, 'AVISOS IMPORTANTES'])
  s.add([25, 'Banco'], [241, 'Credisiman S.A.'])
  s.add([25, 'Tipo de tarjeta'], [241, 'Credisiman Visa Clasica'])
  s.add([25, 'Número de cuenta'], [241, 'XXXXXXXX54321'])
  s.add([25, 'Dueño de la cuenta'], [241, 'MORA SOLIS ANA'])
  s.add([25, 'Fecha de corte'], [241, '15/03/2027'])
  s.add([25, 'Fecha límite de pago de contado'], [241, '05/04/2027'])
  s.add([25, 'Límite de crédito'], [241, 'US$ 2,000.00'])
  s.add([25, 'IBAN Local'], [241, 'CR05011600001234567890'])
  s.add([413, 'RESUMEN DE TARJETA DE CRÉDITO'])
  s.add([97, '05/04/2027'], [221, 'Total Pago de contado'], [550, 'En colones'], { right: 693, text: '50,000.00' })
  s.add([396, 'MOVIMIENTOS DE LA TARJETA DE CRÉDITO'])
  s.add([184, 'SALDO ANTERIOR (15/02/2027)'], { right: 617, text: '100,000.00' }, { right: 834, text: '20.00' })
  s.add([354, 'Detalle de pagos, reversiones y movimientos de crédito del período'])
  s.add([553, 'Transacciones en'], { right: 753, text: 'Interés en colones' }, [783, 'Transacciones en'], { right: 976, text: 'Interés en US dólares' })
  s.add([55, 'Fecha de transacción'], [183, 'Concepto / Descripción'])
  s.add({ right: 610, text: 'colones' }, { right: 847, text: 'US dólares' })
  s.add([183, '***********54321'], [294, 'MORA SOLIS ANA'])
  s.add([78, '01/03/2027'], [183, 'Gracias por su Pago; 91,500.00'], { right: PAY.crc, text: '-90,000.00' }, { right: PAY.crcInterest, text: '-1,500.00' })
  s.add([78, '03/03/2027'], [183, 'Gracias por su Pago; 20.00'], { right: PAY.usd, text: '-20.00' }, { right: PAY.usdInterest, text: '0.00' })
  s.add([78, '05/03/2027'], [183, 'REVERSION FARMACIA DEMO SAN JOSE CR'], { right: PAY.crc, text: '-5,000.00' })
  s.add([25, 'Total de créditos recibidos'], { right: 616, text: '96,500.00' }, { right: 833, text: '20.00' })
  s.add([434, 'Detalle de compras del período'])
  s.add([553, 'Transacciones en'], [783, 'Transacciones en'])
  s.add([55, 'Fecha de transacción'], [183, 'Concepto / Descripción'])
  s.add({ right: 610, text: 'colones' }, { right: 847, text: 'US dólares' })
  s.add([183, '***********54321'], [294, 'MORA SOLIS ANA'])
  s.add([78, '20/02/2027'], [183, 'SUPERMERCADO DEMO ESCAZU CR'], { right: BUY.crc, text: '25,000.00' })
  s.add([78, '22/02/2027'], [183, 'COMPRA INTERNET STREAMDEMO.COM P123456789 Dublin'], { right: BUY.usd, text: '40.00' })
  s.add([78, '22/02/2027'], [183, 'IVA'], { right: BUY.usd, text: '5.20' })
  s.pageBreak()
  s.add([183, '***********98765'], [294, 'MORA SOLIS LUIS'])
  s.add([78, '25/02/2027'], [183, 'RESTAURANTE DEMO HEREDIA CR'], { right: BUY.crc, text: '12,000.00' })
  s.add([78, '28/02/2027'], [183, 'BONIFICACION PREMIA'], { right: BUY.crc, text: '-3,000.00' })
  s.add([23, 'Total de compras del período (del 16/02/2027 al 15/03/2027)'], { right: 616, text: '34,000.00' }, { right: 836, text: '45.20' })
  s.add([459, 'Detalle de intereses'])
  s.add([25, 'Concepto / Descripción'], { right: 636, text: 'Interés en colones' }, { right: 864, text: 'Interés en US' })
  s.add({ right: INTEREST.crc, text: '2,500.00' }, { right: INTEREST.usd, text: '0.00' })
  s.add([25, 'Monto de intereses corrientes'])
  s.add({ right: INTEREST.crc, text: '1,200.00' }, { right: INTEREST.usd, text: '1.50' })
  s.add([25, 'Monto de intereses corrientes del período actual'])
  s.add({ right: INTEREST.crc, text: '-1,000.00' }, { right: INTEREST.usd, text: '0.00' })
  s.add([25, 'Reversión de intereses corrientes del período anterior'])
  s.add({ right: INTEREST.crc, text: '300.00' }, { right: INTEREST.usd, text: '0.00' })
  s.add([25, 'Monto por intereses moratorios'])
  s.add([25, 'Total por concepto de intereses'], { right: INTEREST.crc, text: '3,000.00' }, { right: INTEREST.usd, text: '1.50' })
  s.add([452, 'Detalle de otros cargos'])
  s.add([687, 'Transacciones en'], { right: 931, text: 'Transacciones en US dólares' })
  s.add([65, 'Fecha del cargo'], [183, 'Concepto / Descripción / Lugar'], [582, 'Moneda'], { right: 748, text: 'colones' })
  s.add([65, '10/03/2027'], [183, 'COMISION RETIRO CAJERO SAN JOSE CR'], [582, 'CRC'], { right: CHARGE.crc, text: '2,000.00' })
  s.add([25, 'Total por concepto otros'], { right: CHARGE.crc, text: '2,000.00' }, { right: CHARGE.usd, text: '0.00' })
  s.add([380, 'Detalle de productos y servicios de elección voluntaria'])
  s.add([582, 'Moneda'], [687, 'Transacciones en'])
  s.add([65, 'Fecha del cargo'], [183, 'Concepto / Descripción / Lugar'], { right: 912, text: 'Transacciones en US' })
  s.add({ right: 748, text: 'colones' })
  s.add([65, '12/03/2027'], [183, 'SEGURO DE PROTECCION DEMO'], [582, 'USD'], { right: CHARGE.usd, text: '3.00' })
  s.add([25, 'Total por concepto de productos y servicios de elección voluntaria'], { right: CHARGE.crc, text: '0.00' }, { right: CHARGE.usd, text: '3.00' })
  s.add([411, 'Cargos por gestión evidenciable de cobro'])
  s.add([65, 'Fecha del cargo'], [183, 'Concepto / Descripción / Lugar'], [582, 'Moneda'], { right: 772, text: 'Monto en colones' }, { right: 871, text: 'Monto en US' })
  s.add([25, 'Total por cargos por gestión evidenciable de cobro'], { right: 789, text: '0.00' }, { right: 891, text: '0.00' })
  s.add([471, 'DEMOPREMIA'])
  s.add([346, 'Saldo inicial'], [445, 'Débitos'], [531, 'Créditos'], [634, 'Total'])
  s.add({ right: 394, text: '1,000.00' }, { right: 472, text: '200.00' }, { right: 566, text: '350.00' }, { right: 665, text: '1,150.00' })
  s.add([240, 'Saldo al corte por rubro'], { right: 574, text: '50,000.00' }, { right: 669, text: '3,000.00' }, { right: 766, text: '45.20' }, { right: 917, text: '1.50' })
  s.add([410, 'OTRAS LÍNEAS DE FINANCIAMIENTO #'])
  return s.lines
})()
