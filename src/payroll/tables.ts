/**
 * Costa Rica payroll parameters per calendar year: the monthly brackets of the
 * tax on salaries (art. 33, Ley 7092 del Impuesto sobre la Renta, updated by
 * decree every year) and the social charges the CCSS collects on the gross
 * salary. The aguinaldo is outside both: art. 9 of Ley 2412 exempts it from
 * renta and the CCSS charges no contributions on it, so callers leave it out.
 *
 * Rates are integers to keep the arithmetic exact: bracket rates in percent,
 * social charges in hundredths of a percent (basis points).
 */

export interface RentaBracket {
  /** Monthly gross salary above which `ratePct` applies, colones. */
  fromCrc: number
  ratePct: number
}

/** Worker contributions withheld from the gross, basis points. */
export interface WorkerRates {
  /** Seguro de Enfermedad y Maternidad (CCSS). */
  sem: number
  /** Seguro de Invalidez, Vejez y Muerte (CCSS). */
  ivm: number
  /** Aporte trabajador al Banco Popular (Ley de Protección al Trabajador). */
  bancoPopular: number
}

/** Employer charges paid on top of the gross, basis points. */
export interface EmployerRates {
  sem: number
  ivm: number
  /** Cuota patronal Banco Popular. */
  bancoPopularCuota: number
  /** FODESAF. */
  asignacionesFamiliares: number
  imas: number
  ina: number
  /** Aporte patrono Banco Popular (Ley de Protección al Trabajador). */
  bancoPopularAporte: number
  /** Fondo de Capitalización Laboral. */
  fcl: number
  /** Fondo de pensiones complementarias (ROP). */
  pensionComplementaria: number
  /** INS (Ley de Protección al Trabajador). */
  ins: number
}

export interface PayrollYear {
  year: number
  /** Ascending; the first bracket starts at the exempt ceiling. */
  renta: readonly RentaBracket[]
  worker: WorkerRates
  employer: EmployerRates
}

/** Charges unchanged from 2023 to 2026; only IVM moves (Transitorio XI, Reglamento IVM). */
const BASE_EMPLOYER = {
  sem: 925,
  bancoPopularCuota: 25,
  asignacionesFamiliares: 500,
  imas: 50,
  ina: 150,
  bancoPopularAporte: 25,
  fcl: 150,
  pensionComplementaria: 200,
  ins: 100,
} as const

const BASE_WORKER = { sem: 550, bancoPopular: 100 } as const

/**
 * CCSS rates 2023-2025: worker 10.67%, employer 26.67%.
 * Breakdown: https://www.ccss.sa.cr/patronos ("¿Cuáles son las cargas sociales
 * recaudadas por la CCSS?"). IVM 4.17% / 5.42% from 1 January 2023 to
 * 31 December 2025: https://www.ey.com/es_ce/technical/tax/tax-alerts/costa-rica-aumento-de-los-porcentajes-de-contribucion-al-ivm
 */
const IVM_2023 = { worker: 417, employer: 542 } as const

/**
 * CCSS rates from 2026: IVM 4.33% / 5.58%, worker 10.83%, employer 26.83%.
 * https://www.ccss.sa.cr/noticias/noticia?v=822124515110 (IVM 11.16% to 11.66%),
 * https://www.bdo.cr/es-cr/publicaciones/2025/costa-rica-ajuste-en-cuotas-obrero-patronales-de-la-ccss-a-partir-del-1-de-enero-de-2026,
 * https://www.scp.cr/blog/actualizaci%C3%B3n-en-las-cargas-sociales-enero-2026
 */
const IVM_2026 = { worker: 433, employer: 558 } as const

function rates(ivm: { worker: number; employer: number }): Pick<PayrollYear, 'worker' | 'employer'> {
  return {
    worker: { ...BASE_WORKER, ivm: ivm.worker },
    employer: { ...BASE_EMPLOYER, ivm: ivm.employer },
  }
}

function brackets(edges: readonly [number, number, number, number]): readonly RentaBracket[] {
  return [
    { fromCrc: edges[0], ratePct: 10 },
    { fromCrc: edges[1], ratePct: 15 },
    { fromCrc: edges[2], ratePct: 20 },
    { fromCrc: edges[3], ratePct: 25 },
  ]
}

/** Ascending by year. */
export const PAYROLL_YEARS: readonly PayrollYear[] = [
  {
    // Decreto Ejecutivo 43852-H, Alcance 282 a La Gaceta 245, 23 Dec 2022.
    // https://www.hacienda.go.cr/docs/CP150HACI.pdf
    year: 2023,
    renta: brackets([941_000, 1_381_000, 2_423_000, 4_845_000]),
    ...rates(IVM_2023),
  },
  {
    // Decreto Ejecutivo 44276-H of 15 Nov 2023, in force from 1 Jan 2024.
    // https://www.hacienda.go.cr/docs/TramosImpuestoRenta2024.pdf
    year: 2024,
    renta: brackets([929_000, 1_363_000, 2_392_000, 4_783_000]),
    ...rates(IVM_2023),
  },
  {
    // Decreto Ejecutivo 44772-H, Alcance 195 a La Gaceta 227, 3 Dec 2024.
    // https://www.hacienda.go.cr/docs/CP1032024.pdf
    year: 2025,
    renta: brackets([922_000, 1_352_000, 2_373_000, 4_745_000]),
    ...rates(IVM_2023),
  },
  {
    // Decreto Ejecutivo 45333-H, La Gaceta 229, 5 Dec 2025.
    // https://www.hacienda.go.cr/docs/TramosRenta2026.pdf
    year: 2026,
    renta: brackets([918_000, 1_347_000, 2_364_000, 4_727_000]),
    ...rates(IVM_2026),
  },
]
