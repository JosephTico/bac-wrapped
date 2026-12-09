/** Uppercase ASCII letters, digits and single spaces: `Ana_Mora` → `ANA MORA`. */
export function plainText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}

/** Words that mark a company, an association or an institution rather than a person. */
const ORGANISATION_WORD =
  /\b(?:PLC|LTD|LTDA|LLC|INC|CORP|CORPORACION|SRL|LIMITADA|GMBH|BV|AG|NV|ASOCIACION|ASOC|COOPERATIVA|COOPE\w*|FUNDACION|BANCO|BANK|MUTUAL|SOCIEDAD|EMPRESA|COMPANIA|CIA|GRUPO|SOLIDARISTA|MUNICIPALIDAD|UNIVERSIDAD|INSTITUTO|MINISTERIO|HOLDINGS?|SERVICES|PAYMENTS?)\b|\bS A\b|\bS R L\b|\bR L\b/

/** True for a counterparty or memo naming a company or an institution. */
export function isOrganisation(text: string): boolean {
  return ORGANISATION_WORD.test(plainText(text))
}
