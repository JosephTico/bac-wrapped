import { describe, expect, it } from 'vitest'
import { MERCHANT_RULES } from './merchantRules'
import { guessMerchant, normalizeMerchant, titleCase } from './normalize'

describe('normalizeMerchant', () => {
  it('joins ride-hailing variants across processors and countries', () => {
    const keys = [
      normalizeMerchant('DLC*UBER RIDES_ SAN', 'JOSE_ CRI'),
      normalizeMerchant('DLO*SERV UBER RIDES CACIU', 'DAD DE'),
      normalizeMerchant('UBER *TRIP HELP.UBER.CVor', 'den_ NLD'),
      normalizeMerchant('UBER *TRIP HELP.UBER.C'),
      normalizeMerchant('IVA -UBER *TRIP HELP.UBER', '.C_Vorden'),
    ]
    expect(new Set(keys)).toEqual(new Set(['UBER']))
  })

  it('keeps delivery apart from rides', () => {
    expect(normalizeMerchant('DLC*UBER EATS_ SAN', 'JOSE_ CRI')).toBe('UBER EATS')
    expect(normalizeMerchant('DLO*SERV UBER EATS CA_CIU', 'DAD DE')).toBe('UBER EATS')
    expect(normalizeMerchant('DLC*DIDI FOODS_ SAN', 'JOSE_ CRI')).toBe('DIDI FOOD')
    expect(normalizeMerchant('DLC*DIDI_ SAN', 'JOSE_ CRI')).toBe('DIDI')
  })

  it('joins supermarket branches and drops store codes and glued city letters', () => {
    expect(normalizeMerchant('MXM CENTRO OCN00PV_ SAN', 'JOSE_ CRI')).toBe('MAS X MENOS')
    expect(normalizeMerchant('WALMART ESCAZU CENTRO OCNSAN', 'JOSE_ CRI')).toBe('WALMART')
    expect(normalizeMerchant('PEQUENO MUNDO HEREDIA CEHER', 'EDIA_ CRI')).toBe('PEQUENO MUNDO')
  })

  it('cuts the city that a 22-character name runs into', () => {
    expect(normalizeMerchant('FARMACIA BUENA SALUD NALA', 'JUELA_ CRI')).toBe('FARMACIA BUENA SALUD N')
    expect(normalizeMerchant('SODA LA ESQUINA AZUL CSAN', 'JOSE_ CRI')).toBe('SODA LA ESQUINA AZUL C')
  })

  it('cuts a city after collapsed padding only when the Lugar is domestic-format', () => {
    expect(normalizeMerchant('PANADERIA EL TRIGO PAL', 'MARES _CRI')).toBe('PANADERIA EL TRIGO')
    expect(normalizeMerchant('PANADERIA EL TRIGO', 'LIBERIA')).toBe('PANADERIA EL TRIGO')
    expect(normalizeMerchant('CAFE DEL PARQUE', 'MEDELLIN')).toBe('CAFE DEL PARQUE')
  })

  it('strips processor prefixes', () => {
    expect(normalizeMerchant('PF*LIBRERIA LUNA_ SAN', 'JOSE_ CRI')).toBe('LIBRERIA LUNA')
    expect(normalizeMerchant('SQ *BLUE DOOR COFFEE', 'PORTLAND')).toBe('BLUE DOOR COFFEE')
    expect(normalizeMerchant('PAYPAL *GAMESHOP', '4029357733')).toBe('GAMESHOP')
    expect(normalizeMerchant('TST* NOODLE BAR 00012345', 'NEW YORK')).toBe('NOODLE BAR')
    expect(normalizeMerchant('MERCADOPAGO*TACOSLUPE', 'CIUDAD DE')).toBe('TACOSLUPE')
  })

  it('maps a tax row to the merchant it was billed with', () => {
    expect(normalizeMerchant('IVA -NETFLIX.COM LOS GATO', 'S')).toBe(normalizeMerchant('NETFLIX.COM', 'LOS GATOS'))
    expect(normalizeMerchant('IVA -SPOTIFY P1234ABCD5 6', '84488')).toBe('SPOTIFY')
  })

  it('drops reference numbers', () => {
    expect(normalizeMerchant('SPOTIFY P3ABC12345 123456', 'STOCKHOLM')).toBe('SPOTIFY')
    expect(normalizeMerchant('CORNER DRUGSTORE #1423 000014', 'NEW YORK')).toBe('CORNER DRUGSTORE')
    expect(normalizeMerchant('AIRLINE TICKETS2300000000001', 'PAYPAL COM')).toBe('AIRLINE TICKETS')
    expect(normalizeMerchant('AMAZON MKTPL*0A1B2C3D4', 'AMZN.COM/BILL')).toBe('AMAZON')
  })

  it('keeps Google products apart', () => {
    expect(normalizeMerchant('GOOGLE *FI 7ABC12', 'G.CO/')).toBe('GOOGLE FI')
    expect(normalizeMerchant('IVA -GOOGLE *GOOGLE ONE G', '.CO/HELPPAY#')).toBe('GOOGLE ONE')
    expect(normalizeMerchant('Google YouTubePremium_Mou', 'ntain Vie_USA')).toBe('YOUTUBE PREMIUM')
  })

  it('never returns an empty key', () => {
    expect(normalizeMerchant('PAYPAL *AB12CD34EF', '4029357733')).toBe('AB12CD34EF')
  })
})

describe('merchant rules', () => {
  it('are sorted by key and keyed by what normalizeMerchant produces', () => {
    const keys = MERCHANT_RULES.map((rule) => rule.key)
    expect(keys).toEqual([...keys].sort())
    expect(new Set(keys).size).toBe(keys.length)
    for (const key of keys) expect(normalizeMerchant(key)).toBe(key)
  })
})

describe('guessMerchant', () => {
  it('title-cases the key and files it under other', () => {
    const info = guessMerchant('LA CASA DEL TACO', ['LA CASA DEL TACO_ SAN'], 'JOSE_ CRI')
    expect(info).toEqual({
      key: 'LA CASA DEL TACO',
      name: 'La Casa del Taco',
      category: 'other',
      online: false,
      country: 'CR',
      city: null,
    })
  })

  it('treats a phone number, a URL or a billing site as online', () => {
    expect(guessMerchant('A', ['A'], '866-555-0100').online).toBe(true)
    expect(guessMerchant('B', ['B'], 'WWW.EXAMPLE.COM').online).toBe(true)
    expect(guessMerchant('C', ['C'], 'AMZN.COM/BILL').online).toBe(true)
    expect(guessMerchant('D', ['D'], 'EC').online).toBe(true)
    expect(guessMerchant('E', ['E'], 'MEDELLIN')).toMatchObject({ online: false, country: 'CO', city: 'Medellín' })
  })

  it('has no country for an online merchant', () => {
    expect(guessMerchant('F', ['F.COM'], 'LONDON')).toMatchObject({ online: true, country: null, city: null })
  })
})

describe('titleCase', () => {
  it('keeps small words and domains lowercase', () => {
    expect(titleCase('BAR DE LA ESQUINA Y MAS')).toBe('Bar de la Esquina y Mas')
    expect(titleCase('SHOP.EXAMPLE.COM')).toBe('shop.example.com')
  })
})
