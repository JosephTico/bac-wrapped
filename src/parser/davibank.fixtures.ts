/**
 * Synthetic Davibank card statement lines. Column geometry matches the real
 * layout; every name, number and amount is invented.
 */
import type { TextLine } from './extract'
import { sheet } from './fixtures'

/** `legalName`: `DAVIbank (Costa Rica) S.A.`, or `Scotiabank de Costa Rica S.A.` before the rebrand. */
export function davibankCardStatement(legalName: string): TextLine[] {
  const s = sheet()
  s.add([555, 'Pag. 1/2'])
  s.add([235, 'Estado de Cuenta'])
  s.add([488, legalName])
  s.add([488, 'Cédula Juridica 3-101-046536.'])
  s.add([25, `${legalName}, Cédula Juridica 3-101-046536, Visa`], [420, 'Avisos Importantes'])
  s.add([24.8, 'Número de Cuenta'], { right: 308.7, text: '************4321' })
  s.add([24.8, 'Dueño de cuenta'], { right: 308.7, text: 'ANA' }, [337.6, 'Aviso inventado sobre tasas de interés.'])
  s.add([24.8, 'Fecha de corte'], { right: 308.7, text: '09/03/2026' })
  s.add([24.8, 'Límite de crédito'], { right: 308.7, text: '500,000.00' })
  // The left-margin strip: one token per row, merged into whatever row shares its baseline.
  s.add([17.9, '-'])
  s.add([17.9, '4321'], [26.2, 'Pago mínimo amortización'], { right: 231.7, text: '0.00' }, { right: 294.4, text: '0.00' })
  s.add([221.6, 'MOVIMIENTOS DE LA TARJETA DE CRÉDITO'])
  s.add({ right: 400.4, text: 'Transacciones' }, { right: 455.3, text: 'Interés en' }, { right: 528.3, text: 'Transacciones' }, { right: 583.2, text: 'Interés en' })
  s.add([27.4, 'Saldo anterior (09/02/2026)'], { right: 399.2, text: '0.00' }, { right: 465.2, text: '0.00' }, { right: 527.1, text: '0.00' }, { right: 590.3, text: '0.00' })

  s.add([254, 'Detalle de pagos del período'])
  s.add({ right: 400.4, text: 'Transacciones' }, { right: 455.3, text: 'Interés en' }, { right: 528.3, text: 'Transacciones' }, { right: 583.2, text: 'Interés en' })
  s.add([24.6, 'Fecha de pago'], [167.8, 'Concepto / Descripción'])
  s.add([24.7, 'Tarjeta: ************4321 ANA MORA S'])
  s.add([36.2, '15/02/2026'], [84.6, 'SINPE - Pago (-1,500.00)'], { right: 399, text: '(1,500.00)' }, { right: 463.1, text: '0.00' })
  s.add([36.2, '20/02/2026'], [84.6, 'PAGO EN LINEA'], { right: 527, text: '(10.00)' }, { right: 590.3, text: '0.00' })
  s.add([27.7, 'Total pagos recibidos:'], { right: 398.7, text: '1,500.00' }, { right: 463, text: '0.00' }, { right: 526.9, text: '10.00' }, { right: 590.9, text: '0.00' })

  s.add([249.1, 'Detalle de compras del período'])
  s.add([30.5, 'Fecha de la'])
  s.add([88.4, 'Concepto / Descripción'], [319.8, 'Lugar / Moneda'], { right: 505, text: 'Monto en colones' }, { right: 584.6, text: 'Monto en US$' })
  s.add([29.9, 'transacción'])
  s.add([17.9, 'ANA'], [24.7, 'Tarjeta: ************4321 ANA MORA S'])
  s.add([35.9, '20/02/2026'], [88.5, 'CAFE INVENTADO'], [325.7, 'SAN JOSE / CR'], { right: 514.2, text: '2,500.00' })
  s.add([35.9, '25/02/2026'], [88.5, 'TIENDA FICTICIA'], [325.7, 'MIAMI / US'], { right: 584, text: '25.10' })
  s.add([35.9, '26/02/2026'], [88.5, 'TIENDA FICTICIA'], [325.7, 'MIAMI / US'], { right: 584, text: '-5.10' })
  s.add([24.7, 'Tarjeta: ************8765 LUIS MORA S'])
  s.add([35.9, '27/02/2026'], [88.5, 'SUPER DE PRUEBA'], [325.7, 'HEREDIA / CR'], { right: 514.2, text: '1,000.00' })
  s.add([27.7, 'Total compras del período (09/02/2026 al 09/03/2026)'], { right: 514.1, text: '3,500.00' }, { right: 590.9, text: '20.00' })

  s.add([270.9, 'Detalle de intereses'])
  s.add([74.9, 'Concepto / Descripción'], { right: 482.1, text: 'Interés en colones' }, { right: 577.1, text: 'Interés en US$' })
  s.add([75.3, 'Monto por intereses corrientes'], { right: 497.5, text: '0.00' }, { right: 590.2, text: '0.00' })
  s.add([75.3, 'Monto por intereses corrientes del periodo actual'], { right: 497.5, text: '120.50' }, { right: 590.2, text: '0.00' })
  s.add([75.3, 'Reversión por intereses corrientes del periodo anterior'], { right: 497.5, text: '-80.00' }, { right: 590.2, text: '0.00' })
  s.add([26.7, 'Total por conceptos de intereses'], { right: 497.5, text: '40.50' }, { right: 589.9, text: '0.00' })

  s.add([264.2, 'Detalle de otros cargos'])
  s.add([41, 'Fecha'], [89, 'Concepto / Descripción'], [274.6, 'Lugar / Moneda'], { right: 467.6, text: 'Monto en colones' }, { right: 571.9, text: 'Monto en US$' })
  s.add([41, '28/02/2026'], [89, 'CARGO POR REPOSICION'], [274.6, 'SAN JOSE / CR'], { right: 488.7, text: '3,000.00' })
  s.add([26.5, 'Total por concepto otros cargos'], { right: 488.7, text: '3,000.00' }, { right: 590.9, text: '0.00' })
  s.add([203.9, 'Detalle de productos y servicios de elección voluntaria'])
  s.add([41, 'Fecha'], [89, 'Concepto / Descripción'], [262.9, 'Lugar / Moneda'], { right: 467, text: 'Monto en colones' }, { right: 571.6, text: 'Monto en US$' })
  s.add([156, 'NO HUBO DETALLE DE PRODUCTOS Y SERVICIOS DE ELECCIÓN VOLUNTARIA'])
  s.add([26.5, 'Total por concepto Productos y Servicios de Elección Voluntaria'], { right: 488.2, text: '0.00' }, { right: 590.9, text: '0.00' })

  s.pageBreak()
  s.add([555, 'Pag. 2/2'])
  s.add([227.6, 'Cargos por gestión evidenciable de cobro'])
  s.add([47.6, 'Fecha'], [94.6, 'Concepto / Descripción'], [262.2, 'Lugar / Moneda'], { right: 462, text: 'Monto en colones' }, { right: 563.3, text: 'Monto en US$' })
  s.add([188.7, 'NO HUBO CARGOS POR GESTIÓN EVIDENCIABLE DE COBRO'])
  s.add([33.9, 'Total cargos por gestión evidenciable de cobro'], { right: 481.3, text: '0.00' }, { right: 581.3, text: '0.00' })
  s.add([53.1, 'Saldos al Corte por rubro'], { right: 264.2, text: '3,500.00' }, { right: 376.4, text: '3,040.50' }, { right: 479.4, text: '20.00' }, { right: 583, text: '0.00' })
  s.add([17.9, '2'], [32, 'MONEDA LOCAL'], { right: 178, text: '36.00%' })
  return s.lines
}

/** A month without movements: every table empty, every total zero. */
export function davibankEmptyStatement(): TextLine[] {
  const s = sheet()
  s.add([25, 'DAVIbank (Costa Rica) S.A., Cédula Juridica 3-101-046536, Visa'], [420, 'Avisos Importantes'])
  s.add([24.8, 'Número de Cuenta'], { right: 308.7, text: '************4321' })
  s.add([24.8, 'Fecha de corte'], { right: 308.7, text: '09/04/2026' })
  s.add([221.6, 'MOVIMIENTOS DE LA TARJETA DE CRÉDITO'])
  s.add([254, 'Detalle de pagos del período'])
  s.add({ right: 400.4, text: 'Transacciones' }, { right: 455.3, text: 'Interés en' }, { right: 528.3, text: 'Transacciones' }, { right: 583.2, text: 'Interés en' })
  s.add([200, 'NO HUBO PAGOS EN EL PERÍODO'])
  s.add([27.7, 'Total pagos recibidos:'], { right: 398.7, text: '0.00' }, { right: 463, text: '0.00' }, { right: 526.9, text: '0.00' }, { right: 590.9, text: '0.00' })
  s.add([249.1, 'Detalle de compras del período'])
  s.add([88.4, 'Concepto / Descripción'], [319.8, 'Lugar / Moneda'], { right: 505, text: 'Monto en colones' }, { right: 584.6, text: 'Monto en US$' })
  s.add([200, 'NO HUBO COMPRAS EN EL PERÍODO'])
  s.add([27.7, 'Total compras del período (09/03/2026 al 09/04/2026)'], { right: 514.1, text: '0.00' }, { right: 590.9, text: '0.00' })
  s.add([53.1, 'Saldos al Corte por rubro'], { right: 264.2, text: '0.00' }, { right: 376.4, text: '0.00' }, { right: 479.4, text: '0.00' }, { right: 583, text: '0.00' })
  return s.lines
}
