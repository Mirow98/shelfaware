// As importações do Yamtrack pedidas daqui (spec 0018): agora ou agendadas, por
// nome, arquivo ou login, o que está agendado e o que deu cada uma.
import { useEffect, useRef } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useRefreshLibrary } from './changes'
import { leaveTo } from './leave'
import { useNotify } from './notify'
import { HttpError, SessionExpired, unwrap } from './session'

type Schemas = components['schemas']
export type Imports = Schemas['Imports']
export type ImportResult = Schemas['ImportResult']
export type ImportSchedule = Schemas['ImportSchedule']
export type ImportRefusal = Schemas['ImportRefusedReasonEnum'] | Schemas['LoginRefusedReasonEnum']
export type ImportMode = Schemas['ModeEnum']
export type Frequency = Schemas['ImportFrequencyEnum']
export type ImportService = Schemas['ImportServiceEnum']
export type LoginService = Schemas['LoginServiceEnum']
export type Login = Schemas['Login']
/** Tudo o que se importa do Yamtrack: o SIMKL só por login. */
export type Source = ImportService | LoginService

const KEY = ['imports']
const PATH = '/api/shelfaware/v1/sync/imports/'

export const pending = (result: ImportResult) => result.state === 'waiting' || result.state === 'running'

export function useImports() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => unwrap(await api.GET(PATH)),
    refetchInterval: (query) => (query.state.data?.results.some(pending) ? 4_000 : false),
  })
}

/** Todas as importações pedidas, da mais nova para a mais velha. */
export function useImportHistory(limit: number) {
  return useQuery({
    queryKey: [...KEY, 'history', limit],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/sync/imports/history/', { params: { query: { limit } } })),
    refetchInterval: (query) => (query.state.data?.results.some(pending) ? 4_000 : false),
    placeholderData: keepPreviousData,
  })
}

/** Uma importação terminou: a biblioteca mudou junto. */
export function useFollowImports(imports: Imports | undefined) {
  const refresh = useRefreshLibrary()
  const running = imports?.results.filter(pending).length
  const before = useRef(running)
  useEffect(() => {
    const was = before.current
    before.current = running
    if (was !== undefined && running !== undefined && running < was) refresh()
  })
}

export type ImportRequest = {
  service: ImportService
  mode: ImportMode
  frequency: Frequency
  time: string
  user?: string
  file?: File
}

/** Por que o servidor não pôs nada na fila. */
export class ImportRefused extends Error {
  readonly reason: ImportRefusal

  constructor(reason: ImportRefusal) {
    super(reason)
    this.reason = reason
  }
}

export function useStartImport() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ service, mode, frequency, time, user, file }: ImportRequest) => {
      const form = new FormData()
      form.append('service', service)
      form.append('mode', mode)
      form.append('frequency', frequency)
      if (frequency !== 'once') form.append('time', time)
      if (user) form.append('user', user)
      if (file) form.append('file', file)
      // O cliente passa um FormData como está; o tipo gerado descreve os campos.
      const body = form as unknown as Schemas['ImportRequest']
      const result = await api.POST(PATH, { body })
      const { status } = result.response
      if (status === 400 && result.error) throw new ImportRefused(result.error.reason)
      // O proxy da imagem recusa antes de o app ler o arquivo.
      if (status === 413) throw new ImportRefused('too_large')
      return unwrap(result)
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
  })
}

/** Começa um login: o navegador vai para o serviço e volta para esta tela. */
export function useStartLogin() {
  return useMutation({
    mutationFn: async ({ service, mode, frequency, time }: Schemas['LoginRequest']) => {
      const form = new FormData()
      form.append('service', service)
      form.append('mode', mode)
      form.append('frequency', frequency)
      form.append('time', time)
      const body = form as unknown as Schemas['LoginRequest']
      const result = await api.POST('/api/shelfaware/v1/sync/imports/login/', { body })
      if (result.response.status === 400 && result.error) throw new ImportRefused(result.error.reason)
      return unwrap(result)
    },
    onSuccess: ({ url }) => leaveTo(url),
  })
}

export function useRemoveSchedule() {
  const client = useQueryClient()
  const notify = useNotify()
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async (id: number) => {
      const { response } = await api.DELETE('/api/shelfaware/v1/sync/imports/schedules/{schedule_id}/', {
        params: { path: { schedule_id: id } },
      })
      if (response.status === 401 || response.status === 403) throw new SessionExpired()
      // Já removida em outra aba: a lista abaixo se acerta.
      if (!response.ok && response.status !== 404) throw new HttpError(response.status)
    },
    onError: (error) => {
      if (!(error instanceof SessionExpired)) notify(t('sync.failed.other'))
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: KEY })
      // O aviso da Steam sobre o agendamento do Yamtrack some junto.
      void client.invalidateQueries({ queryKey: ['steam'] })
    },
  })
}
