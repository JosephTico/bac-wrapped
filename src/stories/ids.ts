/** Every story, in the order it plays. A story is skipped when its data is missing. */
export const STORY_IDS = [
  'cover',
  'purchases',
  'total-spent',
  'top-merchant',
  'top-merchants',
  'regular',
  // The guess comes before `categories`, which shows the answer in full.
  'quiz',
  'categories',
  'big-night',
  'months',
  'weekdays',
  'biggest-purchase',
  'subscriptions',
  'travel',
  'cards',
  'rewards',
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
