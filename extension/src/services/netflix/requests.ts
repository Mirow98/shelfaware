import { serialRequests, type Options, type Request } from '../requests'

export const NETFLIX = 'https://www.netflix.com'
export { GAP } from '../requests'
export type { Request }

export const netflixRequests = (options: Options = {}) => serialRequests(NETFLIX, options)
