import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRefreshLibrary, useStatusUndo, useTitleChange } from '../../app/changes'
import { useNotify, type NoticeAction } from '../../app/notify'
import { useQuickAction } from '../../app/record'
import { useScore } from '../../app/score'
import type { components } from '../../api/schema'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { face, type Title } from '../title'
import { CoverBar } from './CoverBar'
import { asksAmount } from './quick'
import { useAskWhen } from '../title/useAskWhen'
import { TitlePanel } from './TitlePanel'

type Change = components['schemas']['PatchedTitleChange']

/**
 * A barra sobre a capa e o painel do título. A barra não registra nada: isso é
 * do painel e da página do título (spec 0021).
 */
export function CardActions({ title }: { title: Title }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const change = useTitleChange()
  const statusUndo = useStatusUndo()
  const quick = useQuickAction()
  const refresh = useRefreshLibrary()
  const [open, setOpen] = useState(false)
  const isOpen = useRef(false)
  const changed = useRef(false)
  const busy = useRef(false)
  const { ask, dialog } = useAskWhen()
  const kind = title.quick_action

  const show = (next: boolean) => {
    isOpen.current = next
    setOpen(next)
    if (!next && changed.current) refresh()
    changed.current = false
  }

  const send = (amount?: number, date?: string | null) => {
    // A trava segura o segundo toque antes mesmo de a tela redesenhar.
    if (busy.current) return
    busy.current = true
    quick.mutate(
      { title, amount, date },
      {
        onSuccess: () => isOpen.current && show(false),
        onSettled: () => (busy.current = false),
      },
    )
  }

  /** Horas e páginas já vêm de um formulário; o resto pergunta a data. */
  const record = (amount?: number) => {
    if (!kind || asksAmount(kind)) return send(amount)
    ask({ heading: title.title, question: t('when.question'), run: (date) => send(undefined, date) })
  }

  /** Gravação feita na barra: a lista se refaz em seguida. */
  const save = (patch: Change) => change.mutate({ title, change: patch }, { onSuccess: refresh })

  /** Gravação feita no painel: a lista só se refaz quando ele fecha, senão um
      filtro ligado poderia sumir com o card e com o painel junto. */
  const saveFromPanel = (patch: Change, message?: string, action?: NoticeAction): void => {
    changed.current = true
    // Pela promessa, o "Desfazer" também vale depois de o card sair de cena.
    change.mutateAsync({ title, change: patch }).then(
      () => {
        if (message) notify(message, action ?? statusUndo(title, patch, (back) => saveFromPanel(back, message)))
        // Resposta que chegou depois de fechar.
        if (!isOpen.current) refresh()
      },
      // A falha já é avisada por quem grava.
      () => {},
    )
  }

  const scoreFromBar = useScore(title.score, (score, message, action) => {
    change.mutateAsync({ title, change: { score } }).then(
      () => {
        refresh()
        notify(message, action)
      },
      () => {},
    )
  })

  return (
    <DialogRoot open={open} onOpenChange={show}>
      <CoverBar
        name={title.title}
        favorite={title.favorite}
        score={title.score}
        onFavorite={() => save({ favorite: !title.favorite })}
        onScore={scoreFromBar}
      />
      {/* Num anime de várias temporadas, o painel diz em qual os botões mexem. */}
      <DialogPanel
        title={face(title).title}
        description={title.group ? title.title : t(`mediaOne.${title.media_type}`)}
        closeLabel={t('common.close')}
      >
        <TitlePanel
          title={title}
          saving={change.isPending && change.variables.change.status !== undefined}
          recording={quick.isPending}
          onRecord={record}
          onSave={saveFromPanel}
          onRegroup={() => show(false)}
        />
      </DialogPanel>
      {dialog}
    </DialogRoot>
  )
}
