import { crunchyroll } from './crunchyroll'
import { netflix } from './netflix'
import type { Service } from './types'

export const SERVICES: Service[] = [netflix(), crunchyroll()]
