import { describe, expect, it } from 'vitest'
import { MERCHANT_RULES } from './merchantRules'
import { CATEGORY_IDS } from './types'

/**
 * Holds the listing rules in the header of `merchantRules.ts` mechanically, so
 * a later expansion of the list cannot bring back what was taken out.
 */

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Leading words of a person's title, a single practice, a specialist or another payee the list never names. */
const FORBIDDEN_START =
  /^(dr|dra|doctor|doctora|lic|licda|licenciad[oa]|ing|msc|clinica dental|consultorio|psicolog|psiquiatr|odontolog|ortodon|dental|dentista|optica|optometr|dermatolog|fisioterap|terapi|nutricionist|ginecolog|pediatr|oftalmolog|ortoped|abogad|bufete|notari|iglesia|parroquia|templo|partido|motel|casino|apuesta|loteria|escuela|colegio|kinder|guarderia|preescolar|tribunal|multa|municipalidad)\b/
/** A leading `clinica`, `hospital` or `centro medico` is allowed only for these large hospitals and multi-speciality clinics. */
const LARGE_HOSPITALS = ['Clínica Bíblica']
/** Health merchants other than pharmacies, general laboratories and their chains: large hospitals, prepaid plans, supplement chains. */
const HEALTH_NAMES = ['Clínica Bíblica', 'GNC', 'Laboratorios Páez', 'Macrobiótica Salud y Vida', 'MediSmart']

describe('merchant rules listing guard', () => {
  it('lists only Costa Rican merchants or brands without a country', () => {
    expect(MERCHANT_RULES.filter((rule) => rule.country !== null && rule.country !== 'CR').map((rule) => rule.pattern)).toEqual([])
  })

  it('never lists a municipality', () => {
    const bad = MERCHANT_RULES.filter((rule) =>
      [rule.pattern, rule.key, rule.name].some((text) => plain(text).startsWith('municipalidad')),
    )
    expect(bad.map((rule) => rule.pattern)).toEqual([])
  })

  it('gives a chain or an online merchant no city', () => {
    expect(MERCHANT_RULES.filter((rule) => (rule.match === 'prefix' || rule.online) && rule.city !== null).map((rule) => rule.pattern)).toEqual([])
    expect(MERCHANT_RULES.filter((rule) => rule.online && rule.country !== null).map((rule) => rule.pattern)).toEqual([])
  })

  it('names no person, single practice, specialist or sensitive payee', () => {
    const bad = MERCHANT_RULES.filter((rule) => [rule.pattern, rule.name].some((text) => FORBIDDEN_START.test(plain(text))))
    expect(bad.map((rule) => rule.pattern)).toEqual([])
    const clinics = MERCHANT_RULES.filter((rule) => /^(clinica|hospital|centro medico)\b/.test(plain(rule.name)) || /^(clinica|hospital|centro medico)\b/.test(rule.pattern))
    expect(clinics.filter((rule) => !LARGE_HOSPITALS.includes(rule.name)).map((rule) => rule.pattern)).toEqual([])
  })

  it('lists health merchants only as pharmacies, general laboratories or the allowed hospitals and chains', () => {
    const bad = MERCHANT_RULES.filter(
      (rule) => rule.category === 'health' && !/^(ecommerce )?(farma\w*|ecofarma|botica)\b/.test(rule.pattern) && !HEALTH_NAMES.includes(rule.name),
    )
    expect(bad.map((rule) => rule.pattern)).toEqual([])
  })

  it('keeps one set of fields per merchant and valid values', () => {
    const fields = new Map<string, string>()
    for (const { key, name, category, online, country, city } of MERCHANT_RULES) {
      const value = JSON.stringify({ name, category, online, country, city })
      expect(fields.get(key) ?? value, key).toBe(value)
      fields.set(key, value)
    }
    expect(MERCHANT_RULES.filter((rule) => !CATEGORY_IDS.includes(rule.category) || (rule.match !== 'exact' && rule.match !== 'prefix'))).toEqual([])
  })

  it('keeps patterns lower case, trimmed, sorted and unique', () => {
    const patterns = MERCHANT_RULES.map((rule) => rule.pattern)
    expect(patterns.filter((pattern) => pattern !== pattern.toLowerCase().trim() || pattern.length < 2)).toEqual([])
    expect(patterns).toEqual([...patterns].sort())
    expect(new Set(patterns).size).toBe(patterns.length)
  })
})
