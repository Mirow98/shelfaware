// O que todo serviço de streaming oferece: o seguinte é uma pasta nova.
import type { Viewing } from '../api'

export type Service = {
  id: string
  name: string
  /** Entra nas sincronizações que ninguém pediu. */
  automatic: boolean
  /** A página de login do próprio serviço, quando há. */
  loginUrl?: string
  /** A sessão e o perfil ativos no navegador. */
  check: () => Promise<{ profile: string }>
  /** O histórico desde `since`, ou todo ele. */
  history: (since: string | null) => Promise<{ language: string; viewings: Viewing[] }>
}

export class NeedsLogin extends Error {}
export class OtherProfile extends Error {}
export class ServiceRefused extends Error {}
