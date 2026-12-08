/** Every story, in the order it plays. A story is skipped when its data is missing. */
export const STORY_IDS = [
  'cover',
  'movements',
  'total-spent',
  'top-merchant',
  'top-merchants',
  'regular',
  'categories',
  'quiz',
  'big-night',
  'months',
  'weekdays',
  'biggest-purchase',
  'subscriptions',
  'travel',
  'cards',
  'sinpe',
  'people',
  'salary',
  'deductions',
  'bank-costs',
  'observations',
  'persona',
  'summary',
] as const

export type StoryId = (typeof STORY_IDS)[number]
