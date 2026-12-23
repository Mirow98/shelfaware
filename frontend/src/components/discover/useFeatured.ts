// O estado do destaque: uma sugestão por vez, a posição, o "Já vi" aberto e a
// última resposta. A tela e o Início desenham o card cada um a seu modo.
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { keyOf, type Answers, type Featured, type Reply, type Target, type Undo } from '../../app/discover'

/** A última resposta, para dizer o que foi feito e desfazer. */
export type Last = { title: Target; kind: Reply['kind']; undo: Promise<Undo | null> }

/**
 * A chave do destaque: a ordem e a posição valem para uma mídia e uma leva. Só
 * recomeça quando a lista da outra chega; até lá a tela ainda mostra a anterior.
 */
export function useFeaturedKey(media: string, page: number, placeholder: boolean) {
  const wanted = `${media}|${page}`
  const [key, setKey] = useState(wanted)
  if (!placeholder && key !== wanted) setKey(wanted)
  return key
}

export function useFeatured(items: Featured[], answers: Answers) {
  const [position, setPosition] = useState(0)
  const [asking, setAsking] = useState<string | null>(null)
  const [last, setLast] = useState<Last | null>(null)
  const wantButton = useRef<HTMLButtonElement>(null)
  const seenButton = useRef<HTMLButtonElement>(null)

  // A ordem em que os títulos chegaram se mantém: uma releitura, depois de uma
  // resposta, não troca o card que já está na tela.
  const keys = items.map(keyOf)
  const [order, setOrder] = useState(keys)
  const unseen = keys.filter((key) => !order.includes(key))
  if (unseen.length) setOrder([...order, ...unseen])

  const byKey = new Map(items.map((item) => [keyOf(item), item]))
  const pool = order.flatMap((key) => (answers.replies.has(key) ? [] : (byKey.get(key) ?? [])))
  const index = pool.length ? ((position % pool.length) + pool.length) % pool.length : 0
  const item: Featured | undefined = pool[index]

  /** Fecha o "Já vi" e devolve o foco, que o formulário levaria junto. */
  const close = () => {
    flushSync(() => setAsking(null))
    ;(seenButton.current ?? wantButton.current)?.focus()
  }

  const reply = (title: Featured, sent: Reply) => {
    setPosition(index)
    const done: Last = { title, kind: sent.kind, undo: answers.answer(title, sent) }
    setLast(done)
    // Recusada pelo servidor: o aviso não fica dizendo que foi feito.
    void done.undo.then((undo) => undo || setLast((now) => (now === done ? null : now)))
  }

  const undo = async () => {
    if (!last) return
    setLast(null)
    const run = await last.undo
    if (!run) return
    await run()
    // Volta ao título que a resposta tirou da tela.
    // Na posição conta só o que está na lista: o título desfeito ainda pode
    // não ter voltado do servidor.
    const back = keyOf(last.title)
    const at = order.filter((key) => key === back || (byKey.has(key) && !answers.replies.has(key))).indexOf(back)
    setPosition(Math.max(0, at))
  }

  return {
    item,
    index,
    total: pool.length,
    step: (by: number) => setPosition(index + by),
    asking: item !== undefined && asking === keyOf(item),
    ask: () => item && setAsking(keyOf(item)),
    close,
    reply,
    // Desfeita por outro caminho, como a lista do que foi dispensado, some.
    last: last && answers.replies.has(keyOf(last.title)) ? last : null,
    undo,
    wantButton,
    seenButton,
  }
}
