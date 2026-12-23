// O que todo serviço de streaming oferece: o seguinte é uma pasta nova.
import type { Viewing } from '../api'

export type Session = {
  /** O que vai ao servidor no lugar do identificador do perfil. */
  profile: string
  /** O nome do perfil, para a pessoa reconhecer. */
  name: string
  language: string
  /** O identificador do perfil no serviço. Não sai do navegador. */
  guid: string
}

export type History = { since: string | null; signal: AbortSignal }

export type Service = {
  id: string
  name: string
  /** A permissão a pedir ao ligar, e a única que o serviço usa. */
  origin: string
  /** A página de login do próprio serviço. */
  loginUrl: string
  /** Se um endereço já é de depois do login. */
  signedIn: (url: string) => boolean
  /** A sessão e o perfil ativos no navegador. */
  check: (signal?: AbortSignal) => Promise<Session>
  /** O histórico, do mais novo para o mais antigo, aos pedaços. */
  history: (session: Session, options: History) => AsyncIterable<Viewing[]>
}

export class NeedsLogin extends Error {}
export class OtherProfile extends Error {}
export class ServiceRefused extends Error {}
/** Não se falou com o serviço: sem internet, ou ele fora do ar. */
export class Offline extends Error {}
/** A resposta não é o que se esperava: nada dela é enviado. */
export class Changed extends Error {}
