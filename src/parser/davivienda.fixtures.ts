/**
 * Synthetic Davivienda "Cuenta Maestra" statement lines: one card and two
 * savings accounts. Column geometry matches the real layout; every name,
 * number and amount is invented.
 */
import type { TextLine } from './extract'
import { type Sheet, sheet } from './fixtures'

const paymentHeader = (s: Sheet) =>
  s.add([29.4, 'Fecha de pago'], [95.9, 'Concepto'], { right: 328.8, text: 'Transacción' }, { right: 396.7, text: 'Intereses' }, { right: 476.7, text: 'Transacción' }, { right: 544.6, text: 'Intereses' })
const purchaseHeader = (s: Sheet) =>
  s.add([29.4, 'Fecha de pago'], [108.6, 'Concepto'], [330.5, 'Lugar'], { right: 458.4, text: 'Transacción' }, { right: 545.3, text: 'Transacción' })
const footerHeader = (s: Sheet) =>
  s.add(
    { right: 97.2, text: 'Saldo inicial' },
    { right: 178, text: 'Débitos' },
    { right: 269.1, text: 'Créditos' },
    { right: 374.9, text: 'Saldo disponible' },
    { right: 473, text: 'Montos en tránsito' },
    { right: 550.8, text: 'Saldo actual' },
  )

/**
 * `cutDay` 3: the monthly mail, holding the card and both savings accounts.
 * `cutDay` 1: the second mail some months get, repeating the card period with the colones account only.
 */
export function daviviendaStatement(cutDay: 1 | 3): TextLine[] {
  const s = sheet()
  s.add([412.9, 'Banco Davivienda (Costa Rica) S.A.'])
  s.add([434.1, 'Céd. Jur. Banco: 3-101-046008'])
  s.add([488.2, `Fecha: 0${cutDay + 4}/mar./2026`])
  s.add([38.9, 'Estimado Cliente:'])
  s.add([38.9, 'ANA MORA SOLIS'])
  s.add([38.9, 'Identificación: 0-0000-0000'])
  s.add([28.4, `Sírvase encontrar el resumen de sus cuentas a la fecha de corte del ${cutDay} de marzo.`])
  s.add([30.4, 'Resumen de saldos'], [345, 'No. Cuenta'], [442.7, 'Colones'], [528.9, 'Dólares'])
  s.add([30.4, 'Saldo Maestro'], [346.6, '00000000001'], { right: 479.5, text: '490,00' })
  s.add([30.4, 'Tarjetas'], [346.1, 'No. Tarjeta'], [442.7, 'Colones'], [528.9, 'Dólares'])
  s.add([30.4, 'MASTERCARD'], [305.7, 'XXXX-XXXX-XXXX-1234'])
  s.add([30.4, 'Pago contado'], { right: 479.5, text: '1 250,50' }, { right: 563.5, text: '12,00' })

  s.pageBreak()
  s.add([28.4, 'Cuenta Maestra 00000000'])
  s.add([28.4, 'Periodo del 2/2/2026 al 1/3/2026'])
  s.add([30.4, 'TARJETAS DE CRÉDITO'])
  s.add([33.3, 'Número de tarjeta: XXXX-XXXX-XXXX-1234'], [396, 'AVISOS IMPORTANTES'])
  s.add([30.4, 'Número de tarjeta'], [186.3, 'XXXX-XXXX-XXXX-1234'])
  s.add([30.4, 'Marca de tarjeta'], [186.3, 'MasterCard'])
  s.add([30.4, 'Tipo de tarjeta'], [186.3, 'Tienda Standard'])
  s.add([30.4, 'Dueño de cuenta'], [186.3, 'ANA MORA S'])
  s.add([30.4, 'Fecha de corte'], [186.3, '01/03/2026'])
  s.add([30.4, 'Límite de crédito'], [186.3, '1 000,00'])
  s.add([30.4, 'DETALLE DE PAGO'])
  s.add([30.4, 'Pago mínimo amortización'], { right: 222.8, text: '500,00' }, [277.5, '0,00 Saldo del principal adeudado'], { right: 489.5, text: '1 250,50' })
  s.add([29.4, 'MOVIMIENTOS DE LA TARJETA DE CRÉDITO'])
  s.add([38.4, 'Saldo anterior:'], [247, '2/2/2026'], { right: 377, text: '10 000,00' }, { right: 439.2, text: '150,00' }, { right: 501.4, text: '0,00' }, { right: 562.1, text: '0,00' })

  s.add([29.4, 'DETALLE DE PAGOS DEL PERIODO'])
  paymentHeader(s)
  s.add([38.4, 'Tarjeta número: XXXX-XXXX-XXXX-1234'])
  s.add([30.4, '10/02/2026'], [96.9, 'ABONO A SU CUENTA .... GRACIAS; 10,150.00'], { right: 340.3, text: '-10 000,00' }, { right: 414.2, text: '-150,00' }, { right: 488.2, text: '0,00' }, { right: 562.1, text: '0,00' })
  s.add([30.4, '28/02/2026'], [96.9, 'REV. INTERES CORRIENTE PERIODO;'], { right: 340.3, text: '0,00' }, { right: 414.2, text: '-150,00' }, { right: 488.2, text: '0,00' }, { right: 562.1, text: '0,00' })
  s.add([96.9, '150.00'])
  s.add([30.4, 'Total de Pagos recibidos'], { right: 340.2, text: '-10 000,00' }, { right: 414.2, text: '-300,00' }, { right: 488.2, text: '0,00' }, { right: 562.1, text: '0,00' })

  s.add([29.4, 'DETALLE DE COMPRAS DEL PERIODO'])
  purchaseHeader(s)
  s.add([38.4, 'Tarjeta número: XXXX-XXXX-XXXX-1234'])
  s.add([30.4, '05/02/2026'], [107.6, 'TIENDA INVENTADA (1'], [295.9, 'SAN JOSE, CRI'], { right: 475.3, text: '2 500,00' }, { right: 562.1, text: '0,00' })
  s.add([297.7, '3'])
  // The table carries on over a page break: the heading repeats, the card row does not.
  s.pageBreak()
  s.add([29.4, 'DETALLE DE COMPRAS DEL PERIODO'])
  purchaseHeader(s)
  s.add([30.4, '01/03/2026'], [107.6, 'Tienda Web (99'], [295.9, 'San Jose, CRC'], { right: 475.3, text: '1 250,50' }, { right: 562.1, text: '0,00' })
  s.add([30.4, '20/02/2026'], [107.6, 'APP DE PRUEBA'], [295.9, 'MIAMI, USA'], { right: 475.3, text: '0,00' }, { right: 562.1, text: '12,00' })
  s.add([30.4, 'Total de Compras del periodo (del 2/2/2026 al 1/3/2026)'], { right: 475.3, text: '3 750,50' }, { right: 562.1, text: '12,00' })

  s.add([30.4, 'DETALLE DE INTERESES'])
  s.add([30.4, 'Concepto'], { right: 419.9, text: 'Interés en Colones' }, { right: 540.1, text: 'Interés en Dólares' })
  s.add([38.4, 'Tarjeta número: XXXX-XXXX-XXXX-1234'])
  s.add([30.4, 'Monto por intereses corrientes'], { right: 440.9, text: '0,00' }, { right: 562.1, text: '0,00' })
  s.add([30.4, 'Monto por intereses corrientes del periodo actual'], { right: 440.9, text: '95,40' }, { right: 562.1, text: '0,00' })
  s.add([30.4, 'Reversión de intereses corrientes del periodo anterior'], { right: 440.8, text: '-150,00' }, { right: 562.1, text: '0,00' })
  s.add([30.4, 'Monto por intereses corrientes de periodos anteriores'], { right: 440.9, text: '150,00' }, { right: 562.1, text: '0,00' })
  s.add([30.4, 'Total por concepto de intereses'], { right: 440.8, text: '95,40' }, { right: 562, text: '0,00' })
  s.add([30.4, 'Saldos al corte por rubro'], { right: 273.8, text: '3 750,50' }, { right: 369.9, text: '95,40' }, { right: 465.9, text: '12,00' }, { right: 562, text: '0,00' })
  s.add([38.4, 'Resumen de la tarjeta'])
  s.add([38.4, 'Fecha de corte: 01/03/2026'])

  s.pageBreak()
  s.add([30.4, 'SALDO MAESTRO (Cuenta de Ahorro)'])
  s.add([31.7, 'Resumen Saldo Maestro (colones)'])
  s.add([31.7, 'Número de cuenta:'], { right: 284.9, text: '00000000001' })
  s.add([31.7, 'Cuenta IBAN:'], { right: 284.9, text: 'CR05000000000000000011' })
  s.add([31.7, 'Saldo inicial:'], { right: 284.9, text: '1 000,00' })
  s.add([31.7, 'Débitos:'], { right: 284.9, text: '12 660,00' })
  s.add([31.7, 'Créditos:'], { right: 284.9, text: '12 150,00' })
  s.add([31.7, 'Saldo actual:'], { right: 284.9, text: '490,00' })
  s.add([30.9, 'Movimientos'], [480.8, 'Saldo inicial: 00,00'])
  s.add([30.9, 'Fecha'], [97, 'Descripción'], [284, 'Referencia'], { right: 404.2, text: 'Débitos' }, { right: 472.7, text: 'Créditos' }, { right: 544.2, text: 'Balance' })
  s.add([30.9, '01/02/2026'], [97, 'POR SALDO INFERIOR AL MINIMO (POR SALDO'], [286, '100000001'], { right: 420.8, text: '10,00' }, { right: 564.9, text: '990,00' })
  s.add([97, 'INFERIOR AL MINIMO)'])
  s.add([30.9, '10/02/2026'], [97, 'DR/CR LINEA SINPE'], [286, '100000002'], { right: 487, text: '10 150,00' }, { right: 564.9, text: '11 140,00' })
  s.add([97, '(20260210000000000000000001 - pizza'])
  s.add([97, 'LUIS MORA SOLIS)'])
  s.add([30.9, '10/02/2026'], [97, 'PAGO TARJETA CRED (xxxx-xxxx-xxxx-1234)'], [286, '100000003'], { right: 420.8, text: '10 150,00' }, { right: 564.9, text: '990,00' })
  s.add([30.9, '15/02/2026'], [97, 'DR/CR LINEA SINPE'], [286, '100000004'], { right: 487, text: '2 000,00' }, { right: 564.9, text: '2 990,00' })
  s.add([97, '(20260215000000000000000002 -'])
  s.add([97, 'Alquiler febrero)'])
  s.add([30.9, '20/02/2026'], [97, 'DAVIVIENDA LINEA-TRF (TE 1 TE 1)'], [286, '100000005'], { right: 420.8, text: '2 500,00' }, { right: 564.9, text: '490,00' })
  s.add([30.9, 'Saldo actual:'], { right: 565, text: '490,00' })
  footerHeader(s)
  s.add({ right: 116, text: '1 000,00' }, { right: 205.5, text: '12 660,00' }, { right: 295.1, text: '12 150,00' }, { right: 384.7, text: '490,00' }, { right: 483.3, text: '0,00' }, { right: 564.9, text: '490,00' })
  s.add([297.7, '6'])

  if (cutDay === 3) {
    s.pageBreak()
    s.add([31.7, 'Resumen Saldo Maestro (dólares)'])
    s.add([31.7, 'Número de cuenta:'], { right: 284.9, text: '00000000002' })
    s.add([31.7, 'Cuenta IBAN:'], { right: 284.9, text: 'CR05000000000000000022' })
    s.add([31.7, 'Saldo inicial:'], { right: 284.9, text: '0,00' })
    s.add([31.7, 'Débitos:'])
    s.add([31.7, 'Créditos:'])
    s.add([183.7, 'NO EXISTEN MOVIMIENTOS PARA EL PERIODO'])
    footerHeader(s)
    s.add({ right: 116, text: '0,00' }, { right: 384.7, text: '0,00' }, { right: 483.3, text: '0,00' }, { right: 564.9, text: '0,00' })
  }

  // The card's loyalty block, after the accounts.
  s.pageBreak()
  s.add([32.3, 'Saldo anterior:'], { right: 565, text: '0,00' })
  s.add([32.3, 'DETALLE DE TRANSACCIÓN'], [498.9, 'CANTIDAD'])
  s.add([30.4, 'Tarjeta (MasterCard)'], [143.7, 'Créditos aplicados'], { right: 565, text: '0,00' })
  return s.lines
}
