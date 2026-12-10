import { describe, expect, it } from 'vitest'
import { MERCHANT_RULES } from './merchantRules'
import { canonicalCity, guessMerchant, guessPlace, normalizeMerchant, titleCase } from './normalize'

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

  it('cuts the city that a 22-character name runs into, and the stub of a word it left', () => {
    expect(normalizeMerchant('FARMACIA BUENA SALUD NALA', 'JUELA_ CRI')).toBe('FARMACIA BUENA SALUD')
    expect(normalizeMerchant('SODA LA ESQUINA AZUL CSAN', 'JOSE_ CRI')).toBe('SODA LA ESQUINA AZUL')
  })

  it('drops a store code cut inside its bracket, so the branch is one merchant', () => {
    const branch = normalizeMerchant('BOTICA LUNA LOS ALAMOS (1', 'SAN JOS., CRI')
    expect(branch).toBe('BOTICA LUNA LOS ALAMOS')
    expect(normalizeMerchant('BOTICA LUNA LOS ALAMOS [1', 'SAN JOS., CRI')).toBe(branch)
    expect(normalizeMerchant('BOTICA LUNA LOS ALAMOS [', 'SAN JOS., CRI')).toBe(branch)
    expect(normalizeMerchant('Botica Luna eCommerce (188', 'San Jose, CRC')).toBe('BOTICA LUNA')
  })

  it('drops the city glued after the name when the Lugar holds only the country', () => {
    expect(normalizeMerchant('TIENDA SOL NACIENTE ALAJUELA', 'CR')).toBe('TIENDA SOL NACIENTE')
    expect(normalizeMerchant('TIENDA SOL PLAZA DEL ESTESAN JOSE', 'CR')).toBe('TIENDA SOL PLAZA DEL ESTE')
    expect(normalizeMerchant('DLC UBER RIDES SAN JOSE', 'CR')).toBe('UBER')
    expect(normalizeMerchant('LIBRERIA HEREDIA', 'HEREDIA')).toBe('LIBRERIA HEREDIA')
  })

  it('drops a phone number and the stub a narrow column leaves', () => {
    expect(normalizeMerchant('APPLE.COM BILL 866-555-0100', 'US')).toBe('APPLE')
    expect(normalizeMerchant('GIMNASIO ORION ESCAZ U', 'SAN JOSE CRI')).toBe('GIMNASIO ORION ESCAZ')
    expect(normalizeMerchant('MUNICIPALIDAD D')).toBe('MUNICIPALIDAD')
  })

  it('matches a name the statement cut only when the visible words point to one merchant', () => {
    expect(normalizeMerchant('LA CONCHA DE LA ')).toBe('LA CONCHA DE LA LORA')
    expect(normalizeMerchant('WALMART SANTA A')).toBe('WALMART')
    // `MUNICIPALIDAD DE …` could be any town: one visible word is never enough.
    expect(normalizeMerchant('MUNICIPALIDAD DE')).toBe('MUNICIPALIDAD DE')
  })

  it('cuts a city after collapsed padding only when the Lugar is domestic-format', () => {
    expect(normalizeMerchant('PANADERIA EL TRIGO HER', 'EDIA _CRI')).toBe('PANADERIA EL TRIGO')
    expect(normalizeMerchant('PANADERIA EL TRIGO', 'HEREDIA')).toBe('PANADERIA EL TRIGO')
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

  it('reads a description as a model copied it: mixed case, accents, doubled spaces, a place with a comma', () => {
    expect(normalizeMerchant('Walmart  Escazú', 'San José, CR')).toBe('WALMART')
    expect(normalizeMerchant('Uber *Trip', 'San Jose')).toBe('UBER')
    expect(normalizeMerchant('Tienda Sol, S.A.', 'CR')).toBe('TIENDA SOL')
    expect(normalizeMerchant('Servicentro La Luna   Heredia', 'CR')).toBe('SERVICENTRO LA LUNA')
    expect(normalizeMerchant('Spotify P3ABC12345', 'Stockholm, SE')).toBe('SPOTIFY')
    expect(guessMerchant(normalizeMerchant('Café Aurora', 'Heredia, Costa Rica'), ['Café Aurora'], 'Heredia, Costa Rica').category).toBe('cafes')
  })

  it('never returns an empty key', () => {
    expect(normalizeMerchant('PAYPAL *AB12CD34EF', '4029357733')).toBe('AB12CD34EF')
  })
})

describe('merchant rules', () => {
  it('are sorted by pattern, one rule per pattern', () => {
    const patterns = MERCHANT_RULES.map((rule) => rule.pattern)
    expect(patterns).toEqual([...patterns].sort())
    expect(new Set(patterns).size).toBe(patterns.length)
  })

  it('are all reachable: each pattern normalises to its own key', () => {
    const unreachable = MERCHANT_RULES.filter((rule) => normalizeMerchant(rule.pattern.toUpperCase()) !== rule.key)
    expect(unreachable.map((rule) => rule.pattern)).toEqual([])
  })

  it('give one merchant the same fields under every pattern', () => {
    const first = new Map<string, object>()
    for (const { key, name, category, online, country, city } of MERCHANT_RULES) {
      const info = { key, name, category, online, country, city }
      if (!first.has(key)) first.set(key, info)
      expect(info).toEqual(first.get(key))
    }
  })

  it('try the longest pattern first', () => {
    expect(normalizeMerchant('MAXI PALI ALAJUELA VCN00PV_ ALA', 'JUELA_ CRI')).toBe('MAXI PALI')
    expect(normalizeMerchant('PALI LIBERIA VCN00PV_ GUA', 'NACASTE_ CRI')).toBe('PALI')
    expect(normalizeMerchant('UE *COSTA RICA_ 800', '5928996_ NLD')).toBe('UBER EATS')
    expect(normalizeMerchant('AMZN DIGITAL*5A00Z0AA0', '888-802-3080')).toBe('AMAZON DIGITAL')
    expect(normalizeMerchant('AMAZON.COM*B00AA0000', 'AMZN.COM/BILL')).toBe('AMAZON')
  })

  it('match a prefix only on a word boundary', () => {
    expect(normalizeMerchant('PALISADES MARKET', 'NEW YORK')).toBe('PALISADES MARKET')
    expect(normalizeMerchant('BKLYN BAGELS', 'BROOKLYN')).toBe('BKLYN BAGELS')
  })

  it('collapse every branch of a chain into one merchant', () => {
    const branches = [
      ['AUTO MERCADO LINDORSAN', 'JOSE_ CRI'],
      ['AUTO MERCADO CALDERAPUN', 'TARENAS_ CRI'],
      ['AUTO MERCADO ESCAZU_SAN', 'JOSE_ CRI'],
      ['AUTO MERCADO LINDORA', 'SAN JOSE'],
    ] as const
    expect(new Set(branches.map(([description, place]) => normalizeMerchant(description, place)))).toEqual(new Set(['AUTO MERCADO']))
    expect(normalizeMerchant('SUPERMERCADO COMPRE BIALA', 'JUELA_ CRI')).toBe(normalizeMerchant('COMPRE BIEN LIMON_ ALA', 'JUELA_ CRI'))
    expect(normalizeMerchant('LA VETE ESCAZU_ SAN', 'JOSE_ CRI')).toBe(normalizeMerchant('LA VETE HEREDIA_ SAN', 'JOSE_ CRI'))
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

  it('reads the trade from a whole word of the name', () => {
    const category = (description: string) => guessMerchant(normalizeMerchant(description), [description], null).category
    expect(category('SERVICENTRO LA LUNA')).toBe('fuel')
    expect(category('ESTACION DE SERVICIO EL SOL')).toBe('fuel')
    expect(category('CAFETERIA AURORA')).toBe('cafes')
    expect(category('Café Brisa')).toBe('cafes')
    expect(category('SODA DONA MARTA')).toBe('restaurants')
    expect(category('REST EL PATIO AZUL')).toBe('restaurants')
    expect(category('LA PIZZERIA DE TONO')).toBe('restaurants')
    expect(category('MINI SUPER LOS PINOS')).toBe('groceries')
    expect(category('FERRETERIA EL CLAVO')).toBe('home')
    expect(category('CLINICA SANTA LUCIA')).toBe('health')
    expect(category('MUNICIPALIDAD DE SAN ISIDRO')).toBe('utilities')
    expect(category('PAGO MUNICIPALIDAD SAN ISIDRO')).toBe('utilities')
    expect(category('MUNICIPALIDAD DE SAN ISI')).toBe('utilities')
  })

  it('reads the trade words found across many merchants of the statements', () => {
    const category = (description: string) => guessMerchant(normalizeMerchant(description), [description], null).category
    expect(category('HELADERIA LA NUBE')).toBe('cafes')
    expect(category('HELADOS Y CHURROS TITO')).toBe('cafes')
    expect(category('PASTELERIA DONA LILA')).toBe('cafes')
    expect(category('LA FLOR REPOSTERIA')).toBe('cafes')
    expect(category('PATISSERIE MARGOT')).toBe('cafes')
    expect(category('LUNA BAKERY')).toBe('cafes')
    expect(category('ROBLE COFFEE HOUSE')).toBe('cafes')
    expect(category('NUBE SUSHI')).toBe('restaurants')
    expect(category('PIZZA DON TITO')).toBe('restaurants')
    expect(category('COMIDAS TIPICAS LA ROCA')).toBe('restaurants')
    expect(category('SUPER Y LICORERA EL ROBLE')).toBe('bars')
    expect(category('EL ROBLE PUB')).toBe('bars')
    expect(category('BOTICA SAN ROQUE')).toBe('health')
    expect(category('OPTICA LUZ CLARA')).toBe('health')
    expect(category('CARNICERIA EL TORITO')).toBe('groceries')
    expect(category('PESCADERIA LA RED')).toBe('groceries')
    expect(category('LILA BOUTIQUE')).toBe('shopping')
    expect(category('TITAN GYM')).toBe('fitness')
    expect(category('GIMNASIO ROCA')).toBe('fitness')
    expect(category('PARQUEO LA ESQUINA')).toBe('transport')
    expect(category('HOTEL LAS PALMAS')).toBe('travel')
    expect(category('BOUTIQUE HOTEL LAS PALMAS')).toBe('travel')
  })

  it('takes the first trade word and reads cut names only when the word is whole', () => {
    const category = (description: string) => guessMerchant(normalizeMerchant(description), [description], null).category
    expect(category('RESTAURANTE Y CAFE LUNA')).toBe('restaurants')
    expect(category('CAFETERIA LUNAR')).toBe('cafes')
    expect(category('ESTACION DE SER')).toBe('other')
    expect(category('LUNA CAFE')).toBe('other')
    expect(category('SODASTREAM')).toBe('other')
    expect(category('BAR RESTO')).toBe('other')
  })
})

describe('titleCase', () => {
  it('keeps small words and domains lowercase', () => {
    expect(titleCase('BAR DE LA ESQUINA Y MAS')).toBe('Bar de la Esquina y Mas')
    expect(titleCase('SHOP.EXAMPLE.COM')).toBe('shop.example.com')
  })
})

describe('guessPlace', () => {
  const city = (place: string, hint?: string) => guessPlace(place, hint)

  it('reads the country code and completes a city cut at either end', () => {
    expect(city('RID _ESP')).toEqual({ country: 'ES', city: 'Madrid' })
    expect(city('ico City_ MEX')).toEqual({ country: 'MX', city: 'Ciudad de México' })
    expect(city('Ciudad De Mex')).toEqual({ country: 'MX', city: 'Ciudad de México' })
    expect(city('DAD DE')).toEqual({ country: 'MX', city: 'Ciudad de México' })
    expect(city('Alvaro Obreg?')).toEqual({ country: 'MX', city: 'Ciudad de México' })
  })

  it('keeps the country when the stub names no city it knows', () => {
    expect(city('XYZW_ USA')).toEqual({ country: 'US', city: null })
  })

  it('never takes a generic word for a city', () => {
    expect(city('CIUDAD')).toEqual({ country: null, city: null })
    expect(city('SAN')).toEqual({ country: null, city: null })
    expect(city('SAN', 'US')).toEqual({ country: null, city: null })
    expect(city('CIUDAD', 'AR')).toEqual({ country: null, city: null })
  })

  it('leaves short names that are also towns at home alone', () => {
    expect(city('SAN PEDRO')).toEqual({ country: null, city: null })
    expect(city('SANTIAGO')).toEqual({ country: null, city: null })
    expect(city('SANTIAGO_ CHL')).toEqual({ country: 'CL', city: 'Santiago' })
  })

  it('reads a two-letter country code printed alone or after a slash', () => {
    expect(city('US')).toEqual({ country: 'US', city: null })
    expect(city('CR')).toEqual({ country: 'CR', city: null })
    expect(city('MIAMI / US')).toEqual({ country: 'US', city: 'Miami' })
    expect(city('SAN JOSE / CR')).toEqual({ country: 'CR', city: null })
    expect(city('XYZW / MX')).toEqual({ country: 'MX', city: null })
  })

  it('never reads two letters at the end of a longer place as a country', () => {
    // A three-letter code cut short, a state, a word, and the e-commerce mark.
    expect(city('XYZW_ ME')).toEqual({ country: null, city: null })
    expect(city('XYZW FL')).toEqual({ country: null, city: null })
    expect(city('XYZW CA')).toEqual({ country: null, city: null })
    expect(city('EC')).toEqual({ country: null, city: null })
    expect(city('ZZ')).toEqual({ country: null, city: null })
    expect(city('XYZW / ZZ')).toEqual({ country: null, city: null })
  })
})

describe('canonicalCity', () => {
  it('spells a known city as the gazetteer does and drops a generic stub', () => {
    expect(canonicalCity('Mexico City', 'MX')).toBe('Ciudad de México')
    expect(canonicalCity('Ciudad', 'AR')).toBeNull()
    expect(canonicalCity('Ciudad', null)).toBeNull()
    expect(canonicalCity('Tamarindo', 'CR')).toBe('Tamarindo')
  })
})
