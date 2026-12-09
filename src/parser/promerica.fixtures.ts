/** Synthetic Promerica card statement in the real layout's geometry; every name and number is invented. */
import type { TextLine } from './extract'
import { sheet } from './fixtures'

const CRC = 460
const USD = 523
/** Payments: transaction and interest per currency. */
const PAY = [367, 426, 489, 543]

/**
 * One account with two cards (the second an additional cardholder, and a
 * third group whose mask prints no digits), a payment with interest, a
 * dollar purchase with cross-border IVA, a refund, every interest line style
 * (concept and amounts on separate rows), an operating fee, a voluntary
 * insurance and the points box.
 */
export const promericaCardStatement: TextLine[] = (() => {
  const s = sheet()
  s.add([369, 'Banco Promerica de Costa Rica, S.A.'])
  s.add([41, 'MC'], [51, 'MC'], [62, 'CREDITO DUAL DEMO'])
  s.add([47, 'Número de Cuenta'], [394, 'Estado de cuenta'])
  s.add([280, 'XXXXX4321'])
  s.add([47, 'Número de Cuenta IBAN COLONES'], [233, 'CR05011600001234567890'])
  s.add([47, 'Dueño de la cuenta'], [204, 'MORA SOLIS'], [262, 'ANA'], [320, 'Avisos importantes del banco'])
  s.add([47, 'Fecha de Corte'], [276, '15/03/2027'], [320, '10 años de promociones'])
  s.add([47, 'Fecha límite pago mínimo'], [276, '05/04/2027'])
  s.add([235, 'Resumen de tarjeta de crédito'])
  s.add([227, 'MOVIMIENTOS DE LA TARJETA DE CRÉDITO'])
  s.add([155, 'Saldo anterior'], [287, '15/02/2027'], { right: 377, text: '100,000.00' })
  s.add([239, 'Detalle de pagos del periodo'])
  s.add([324, 'Transacción en'], [387, 'Interés en'], [444, 'Transacciones'], [508, 'Interés en'])
  s.add({ right: PAY[0], text: 'colones' }, { right: PAY[1], text: 'colones' }, { right: PAY[2], text: 'en US$' }, { right: PAY[3], text: 'US$' })
  s.add([64, 'Fecha de Pagos'], [155, 'Concepto / Descripción'])
  s.add([74, '01/03/2027'], [138, 'PAGO SINPE'], { right: PAY[0], text: '-90,000.00' }, { right: PAY[1], text: '-1,500.00' }, { right: PAY[2], text: '-20.00' }, { right: PAY[3], text: '0.00' })
  s.add([176, 'Total pagos recibidos:'], [362, '-'], { right: 399, text: '91,500.00' }, [500, '-'], { right: 519, text: '20.00' })
  s.add([234, 'Detalle de compras del periodo'])
  s.add([424, 'Monto en'], [486, 'Monto en'])
  s.add([49, 'Fecha de la transacción'], [157, 'Concepto / Descripción'], [338, 'Lugar / Moneda'], { right: 451, text: 'colones' }, { right: 504, text: 'US$' })
  s.add([56, 'XXXX-XXXX-XXXX-1111'], [212, 'MORA SOLIS ANA'])
  s.add([74, '20/02/2027'], [140, 'TIENDA EN LINEA DEMO'], [329, 'SEATTLE'], [389, 'USA'], { right: CRC, text: '0.00' }, { right: USD, text: '40.00' })
  s.add([74, '20/02/2027'], [140, 'IMPUESTO VALOR AGREGADO TRANSFRONTERIZO'], [329, 'San Jose'], [390, 'CRI'], { right: CRC, text: '0.00' }, { right: USD, text: '5.20' })
  s.add([56, 'XXXX-XXXX-XXXX-2222'], [212, 'PEREZ ROJAS LUIS'])
  s.add([74, '25/02/2027'], [140, 'SUPER DE PRUEBA'], [329, 'HEREDIA'], [390, 'CRI'], { right: CRC, text: '1,234,567.89' }, { right: USD, text: '0.00' })
  s.pageBreak()
  s.add([56, 'XXXX-XXXX-XXXX-'], [212, 'MORA SOLIS ANA'])
  s.add([74, '01/03/2027'], [140, 'PLAN AHORRO DEMO BANCO'], [329, 'San Jose'], [390, 'CRI'], { right: CRC, text: '50,000.00' }, { right: USD, text: '0.00' })
  s.add([74, '01/03/2027'], [140, 'Promo Gasolineras Demo'], [329, 'San Jose'], [390, 'CRI'], { right: CRC, text: '-2,000.00' }, { right: USD, text: '0.00' })
  s.add([144, 'Total de compras del periodo de'], [269, '16/02/2027'], [319, 'al'], [350, '15/03/2027'], { right: CRC, text: '1,282,567.89' }, { right: USD, text: '45.20' })
  s.add([258, 'Detalle de intereses'])
  s.add([390, 'Interés en'], [465, 'Interés en'])
  s.add([159, 'Concepto / Descripción'])
  s.add({ right: 419, text: 'colones' }, { right: 489, text: 'US$' })
  s.add([45, 'MONTO'], [67, 'POR INTERESES CORRIENTES'])
  s.add({ right: 419, text: '3,000.00' }, { right: 489, text: '0.00' })
  s.add([45, 'MONTO'], [67, 'POR INTERESES CORRIENTES DEL PERIODO(*)'])
  s.add({ right: 419, text: '2,500.00' }, { right: 489, text: '1.25' })
  s.add([45, 'REVERSIÓN DE INTERESES CORRIENTES DEL PERIODO ANTERIOR'])
  s.add({ right: 419, text: '-1,500.00' }, { right: 489, text: '0.00' })
  s.add([45, 'MONTO'], [67, 'POR INTERESES MORATORIOS'])
  s.add({ right: 419, text: '0.00' }, { right: 489, text: '0.00' })
  s.add([142, 'Total por concepto de intereses'], { right: 419, text: '4,000.00' }, { right: 489, text: '1.25' })
  s.add([45, '(*) Estos intereses no se cobran cuando el pago se realice de contado.'])
  s.add([250, 'Detalle de otros cargos'])
  s.add([406, 'Monto en'], [477, 'Monto en'])
  s.add([64, 'Fecha de Pagos'], [157, 'Concepto / Descripción'], [320, 'Lugar / Moneda'], { right: 433, text: 'colones' }, { right: 495, text: 'US$' })
  s.add([59, '15/03/2027'], [140, 'COSTO OPERATIVO POR ADM DE CUENTA'], [311, 'SAN JOSE'], [372, 'CRI'], { right: 448, text: '800.00' }, { right: 516, text: '0.00' })
  s.add([131, 'Total por concepto de otros cargos'], { right: 448, text: '800.00' }, { right: 516, text: '0.00' })
  s.add([187, 'Detalle de productos y servicios de elección voluntaria*'])
  s.add([80, 'Fecha'], [160, 'Concepto / Descripción'], [322, 'Lugar / Moneda'], { right: 433, text: 'Colones' }, { right: 498, text: 'US$' })
  s.add([71, '15/03/2027'], [143, 'SEGURO DEMO TH'], [313, 'SAN JOSE'], [375, 'CRI'], { right: 450, text: '3,000.00' }, { right: 518, text: '0.00' })
  s.add([210, 'Cargos por gestión evidenciable de cobro**'])
  s.add([80, 'Fecha'], [159, 'Concepto / Descripción'], [324, 'Lugar / Moneda'], { right: 433, text: 'colones' }, { right: 498, text: 'US$' })
  s.add([79, 'Total cargos por gestión evidenciable de cobro'], { right: 454, text: '0.00' }, { right: 517, text: '0.00' })
  s.add([163, 'SALDO AL CORTE POR RUBRO'], { right: 434, text: '1,000.00' })
  s.pageBreak()
  s.add([248, 'ASPECTOS DESTACADOS'])
  s.add([46, 'PUNTOS DEMO'], [277, 'Promoción del mes con texto largo'])
  s.add([47, 'Saldo'], [72, 'Anterior'], { right: 198, text: '1,000.00' }, [277, 'más texto de la promoción'])
  s.add([47, 'Débitos'], { right: 198, text: '0.00' })
  s.add([47, 'Créditos'], { right: 198, text: '250.00' })
  s.add([47, 'Saldo_Actual'], { right: 198, text: '1,250.00' })
  return s.lines
})()
