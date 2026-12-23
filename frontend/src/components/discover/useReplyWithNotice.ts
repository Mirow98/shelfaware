// Responder a partir de um card ou do ranking: o desfazer vai no aviso.
import { useTranslation } from 'react-i18next'
import type { Answers, Reply, Target } from '../../app/discover'
import { useNotify } from '../../app/notify'
import { doneText } from './text'

export function useReplyWithNotice(answers: Answers) {
  const notify = useNotify()
  const { t } = useTranslation()
  return async (title: Target, reply: Reply) => {
    const undo = await answers.answer(title, reply)
    if (!undo) return
    notify(`${title.title} ${doneText(reply.kind, title.media_type, t)}`, {
      label: t('common.undo'),
      run: () => void undo(),
    })
  }
}
