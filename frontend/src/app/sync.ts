// "Sincronização": o que veio dos serviços de streaming e o que se faz com isso.
import { useEffect, useRef } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { HttpError, SessionExpired, unwrap } from './session'

type Schemas = components['schemas']
export type Batch = Schemas['Batch']
export type BatchDetail = Schemas['BatchDetail']
export type BatchTitle = Schemas['BatchTitle']
export type SyncTitle = Schemas['SyncTitle']
export type Doubt = Schemas['Doubt']
export type TitleViewings = Schemas['TitleViewings']
export type DateOrder = Schemas['DateOrderEnum']
export type Episode = Schemas['PickedEpisode']
export type EpisodeSource = Schemas['SourceEnum']
export type PickViewing = Schemas['PickViewing']
export type Candidate = Schemas['Candidate']
export type Connection = Schemas['Connection']

/** O servidor ainda está recebendo ou trabalhando nesta importação. */
export const working = (batch: Pick<Batch, 'stage'>) =>
  batch.stage === 'receiving' ||
  batch.stage === 'recognising' ||
  batch.stage === 'recording' ||
  batch.stage === 'undoing'

// Com o provedor fora do ar, o servidor só volta a tentar em alguns minutos.
function every(batches: Batch[]) {
  const running = batches.filter(working)
  if (!running.length) return false
  return running.every((batch) => batch.error) ? 15_000 : 1_500
}

/** Quantas importações o histórico mostra de cada vez. */
export const HISTORY_PAGE = 20

/** As últimas importações, e as mais velhas que ainda esperam alguma coisa. */
export function useBatches(limit = HISTORY_PAGE) {
  return useQuery({
    queryKey: ['sync', 'batches', limit],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/sync/batches/', { params: { query: { limit } } })),
    refetchInterval: (query) => every(query.state.data?.results ?? []),
    // "Ver mais" não esvazia a lista enquanto chega.
    placeholderData: keepPreviousData,
  })
}

export function useBatch(id: number) {
  return useQuery({
    queryKey: ['sync', 'batch', id],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/sync/batches/{batch_id}/', { params: { path: { batch_id: id } } })),
    refetchInterval: (query) => every(query.state.data ? [query.state.data] : []),
  })
}

/** O que uma importação espera; enquanto o trabalho roda, ainda chegam dúvidas. */
export function useBatchReview(id: number, busy: boolean) {
  return useQuery({
    queryKey: ['sync', 'review', id],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/sync/batches/{batch_id}/review/', { params: { path: { batch_id: id } } }),
      ),
    refetchInterval: busy ? 1_500 : false,
  })
}

/** A língua da tela, como a API a conhece. */
function useScreenLanguage() {
  const { i18n } = useTranslation()
  return i18n.language === 'pt-BR' ? 'pt-BR' : 'en'
}

/** Cada registro de um título de uma importação, com o episódio ou a sugestão. */
export function useTitleViewings(batch: number, title: number) {
  const language = useScreenLanguage()
  return useQuery({
    queryKey: ['sync', 'review', batch, 'title', title, language],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/sync/batches/{batch_id}/titles/{title_id}/viewings/', {
          params: { path: { batch_id: batch, title_id: title }, query: { language } },
        }),
      ),
  })
}

/** Os episódios de uma temporada ou de um anime, e o que mais oferecer. */
export function useEpisodes(source: EpisodeSource, mediaId: string, season?: number) {
  const language = useScreenLanguage()
  return useQuery({
    queryKey: ['sync-episodes', source, mediaId, season ?? null, language],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/sync/episodes/', {
          params: { query: { source, media_id: mediaId, season, language } },
        }),
      ),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  })
}

export function useReview() {
  return useQuery({
    queryKey: ['sync', 'review'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/sync/review/')),
  })
}

/**
 * O catálogo, com ano e nome original: é o que separa dois títulos de mesmo nome.
 * Só busca depois de enviado o texto.
 */
export function useSyncSearch(media: 'movie' | 'tv' | 'anime', query: string) {
  const { i18n } = useTranslation()
  const language = i18n.language === 'pt-BR' ? 'pt-BR' : 'en'
  return useQuery({
    queryKey: ['sync-search', media, query, language],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/sync/search/', { params: { query: { media, q: query, language } } }),
      ).results,
    enabled: !!query,
    staleTime: 5 * 60 * 1000,
  })
}

/** Quando uma importação muda de etapa, as dúvidas e a biblioteca mudam junto. */
export function useFollow(batches: Batch[] | undefined) {
  const client = useQueryClient()
  const refresh = useRefreshLibrary()
  const stages = batches?.map((batch) => `${batch.id}:${batch.stage}`).join()
  const before = useRef(stages)
  useEffect(() => {
    const was = before.current
    before.current = stages
    if (was === undefined || was === stages) return
    void client.invalidateQueries({ queryKey: ['sync', 'review'] })
    void client.invalidateQueries({ queryKey: ['sync', 'batch'] })
    refresh()
  })
}

/** Respostas sem corpo (204) não passam pelo `unwrap`. */
function accepted({ response }: { response: Response }) {
  if (response.status === 401 || response.status === 403) throw new SessionExpired()
  if (!response.ok) throw new HttpError(response.status)
}

/** O que toda gravação desta tela faz quando termina, bem ou mal. */
function useAfter() {
  const client = useQueryClient()
  const refresh = useRefreshLibrary()
  const notify = useNotify()
  const { t } = useTranslation()
  return {
    onError: (error: Error) => {
      if (error instanceof SessionExpired) return
      const status = error instanceof HttpError ? error.status : 0
      notify(t(`sync.failed.${status === 503 ? 'provider' : status === 409 ? 'notAvailable' : 'other'}`))
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['sync'] })
      refresh()
    },
  }
}

export function useConfirm() {
  return useMutation({
    mutationFn: async (id: number) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/sync/batches/{batch_id}/confirm/', { params: { path: { batch_id: id } } }),
      ),
    ...useAfter(),
  })
}

/** Traz de volta uma importação da extensão que foi desfeita. */
export function useRestore() {
  return useMutation({
    mutationFn: async ({ id, auto }: { id: number; auto?: boolean }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/sync/batches/{batch_id}/restore/', {
          params: { path: { batch_id: id } },
          // Sem pedir nada, vale o de sempre: esperar na conferência.
          ...(auto && { body: { auto } }),
        }),
      ),
    ...useAfter(),
  })
}

export function useUndo() {
  const notify = useNotify()
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async (id: number) =>
      unwrap(await api.DELETE('/api/shelfaware/v1/sync/batches/{batch_id}/', { params: { path: { batch_id: id } } })),
    onSuccess: ({ kept }) => notify(kept ? t('sync.undoneKept', { count: kept }) : t('sync.undone')),
    ...useAfter(),
  })
}

export function useTitleAnswer() {
  return useMutation({
    mutationFn: async ({ id, ...body }: Schemas['TitleAnswer'] & { id: number }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/sync/titles/{title_id}/', { params: { path: { title_id: id } }, body }),
      ),
    ...useAfter(),
  })
}

/** Deixa de fora, ou devolve, o que um título tem numa data da prévia. */
export function useDayAnswer() {
  return useMutation({
    mutationFn: async ({ batch, ...body }: Schemas['DayAnswer'] & { batch: number }) =>
      accepted(
        await api.POST('/api/shelfaware/v1/sync/batches/{batch_id}/days/', {
          params: { path: { batch_id: batch } },
          body,
        }),
      ),
    ...useAfter(),
  })
}

export function useViewingsAnswer() {
  return useMutation({
    mutationFn: async (body: Schemas['ViewingsAnswer']) =>
      accepted(await api.POST('/api/shelfaware/v1/sync/viewings/', { body })),
    ...useAfter(),
  })
}

export function useErase() {
  const notify = useNotify()
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async () => accepted(await api.DELETE('/api/shelfaware/v1/sync/data/')),
    onSuccess: () => notify(t('sync.erased')),
    ...useAfter(),
  })
}

export type Upload = { file: File; profiles: string[]; dateOrder?: DateOrder }

/** Envia o arquivo; a resposta é a importação criada ou o que falta dizer. */
export function useUpload() {
  const client = useQueryClient()
  const { i18n } = useTranslation()
  return useMutation({
    mutationFn: async ({ file, profiles, dateOrder }: Upload) => {
      const form = new FormData()
      form.append('file', file)
      for (const profile of profiles) form.append('profiles', profile)
      if (dateOrder) form.append('date_order', dateOrder)
      form.append('language', i18n.language === 'pt-BR' ? 'pt-BR' : 'en')
      // O cliente passa um FormData como está; o tipo gerado descreve os campos.
      const body = form as unknown as Schemas['Upload']
      return unwrap(await api.POST('/api/shelfaware/v1/sync/files/netflix/', { body }))
    },
    onSuccess: (answer) => {
      if (answer.batch) void client.invalidateQueries({ queryKey: ['sync'] })
    },
  })
}

/** Envia o .zip do Letterboxd; a resposta é a importação criada. */
export function useLetterboxdUpload() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData()
      form.append('file', file)
      const body = form as unknown as Schemas['LetterboxdUpload']
      return unwrap(await api.POST('/api/shelfaware/v1/sync/files/letterboxd/', { body }))
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['sync'] }),
  })
}

/** O que a prévia do Letterboxd pergunta: datas a corrigir e notas diferentes. */
export function useLetterboxdChoices(id: number) {
  return useQuery({
    queryKey: ['sync', 'letterboxd', id],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/sync/batches/{batch_id}/letterboxd/', { params: { path: { batch_id: id } } }),
      ),
  })
}

export function useLetterboxdChoose() {
  return useMutation({
    mutationFn: async ({ batch, ...body }: Schemas['LetterboxdAnswer'] & { batch: number }) =>
      accepted(
        await api.POST('/api/shelfaware/v1/sync/batches/{batch_id}/letterboxd/', {
          params: { path: { batch_id: batch } },
          body,
        }),
      ),
    ...useAfter(),
  })
}

export type ExportOptions = { dates: boolean; tags: boolean; notes: boolean }

/** Quanto iria para o Letterboxd, e em quantos arquivos. */
export function useLetterboxdExport(options: ExportOptions) {
  return useQuery({
    queryKey: ['letterboxd-export', options],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/export/letterboxd/', { params: { query: options } })),
  })
}

/** O endereço de um dos arquivos: o navegador baixa com a própria sessão. */
export function letterboxdFile(content: 'films' | 'watchlist', part: number, options: ExportOptions) {
  const query = new URLSearchParams({ content, part: String(part) })
  for (const [name, on] of Object.entries(options)) if (on) query.set(name, 'true')
  return `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/shelfaware/v1/export/letterboxd/file/?${query}`
}

/** O nome de um serviço. "trial" é o teste da extensão, com dados inventados. */
export const serviceName = (t: TFunction, service: string) =>
  service === 'netflix'
    ? 'Netflix'
    : service === 'crunchyroll'
      ? 'Crunchyroll'
      : service === 'letterboxd'
        ? 'Letterboxd'
        : service === 'trial'
        ? t('sync.trial')
        : service

/** Há um navegador além dos que já existiam quando o código foi pedido. */
export const connectedSince = (links: Connection[] | undefined, known: number[]) =>
  !!links?.some((link) => !known.includes(link.id))

/**
 * Os navegadores ligados. Com um código na tela, pergunta de novo até o
 * navegador dele aparecer ou o código vencer.
 */
export function useConnections(code?: { known: number[]; until: string }) {
  return useQuery({
    queryKey: ['sync', 'links'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/sync/links/')).results,
    refetchInterval: (query) =>
      code && Date.parse(code.until) > Date.now() && !connectedSince(query.state.data, code.known) ? 3_000 : false,
  })
}

/** Pede o código que liga um navegador. */
export function useNewCode() {
  const after = useAfter()
  return useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/shelfaware/v1/sync/links/')),
    onError: after.onError,
  })
}

export function useDisconnect() {
  return useMutation({
    mutationFn: async (id: number) =>
      accepted(await api.DELETE('/api/shelfaware/v1/sync/links/{link_id}/', { params: { path: { link_id: id } } })),
    ...useAfter(),
  })
}
