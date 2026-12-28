import { GripVertical, Plus, X } from 'lucide-react'
import { Fragment, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { HomeLayout, Section } from '../../app/home'
import { useNotify } from '../../app/notify'
import { useMediaQuery } from '../../app/useMediaQuery'
import { SectionControls } from '../shelf/sectionControls'
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../ui/menu'
import { ContinueSection } from './ContinueSection'
import { DiscoverSection } from './DiscoverSection'
import { ExtraShelf } from './ExtraShelf'
import { GoalsSection } from './GoalsSection'
import { MonthSection } from './MonthSection'
import { ReleasesSection } from './ReleasesSection'
import { sectionKind, useSectionInfo } from './sectionInfo'
import { useSectionDrag } from './useSectionDrag'

const PHONE = '(max-width: 767px)'
const CORNER = 'grid size-10 flex-none place-items-center rounded-lg text-quiet hover:bg-control hover:text-ink'

// Cada seção pede os próprios dados: uma lenta ou quebrada não segura as outras.
function Content({ section, types }: { section: Section; types: string[] }) {
  const kind = sectionKind(section.id)
  if (kind === 'month') return <MonthSection types={types} />
  if (kind === 'continue') return <ContinueSection types={types} />
  if (kind === 'releases') return <ReleasesSection types={types} />
  if (kind === 'discover') return <DiscoverSection types={types} />
  if (kind === 'goals') return <GoalsSection />
  return kind ? <ExtraShelf section={section} types={types} /> : null
}

type Props = { layout: HomeLayout; onChange: (ids: string[]) => void }

/**
 * As seções na ordem do usuário. Em telas largas elas se arrumam na própria
 * página; no celular, só pelo painel.
 */
export function HomeSections({ layout, onChange }: Props) {
  const { t } = useTranslation()
  const wide = !useMediaQuery(PHONE)
  const info = useSectionInfo()
  const notify = useNotify()
  const ids = layout.sections.map((section) => section.id)
  const [said, setSaid] = useState('')
  const focused = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    focused.current?.focus()
    focused.current = null
  }, [layout])

  const moved = (id: string, to: number) => {
    const next = ids.filter((other) => other !== id)
    next.splice(Math.max(0, Math.min(to, next.length)), 0, id)
    return next
  }

  const move = (id: string, to: number) => {
    const next = moved(id, to)
    if (next.join() === ids.join()) return
    const name = info(layout.sections.find((section) => section.id === id)!).label
    setSaid(t('home.moved', { name, position: next.indexOf(id) + 1, total: next.length }))
    onChange(next)
  }
  const { drag, grab, node } = useSectionDrag(ids, move)

  const insert = (at: number, id: string) => onChange([...ids.slice(0, at), id, ...ids.slice(at)])

  // Onde a seção arrastada cairia: antes de qual, ou no fim.
  const order = drag ? moved(drag.id, drag.to) : ids
  const dropBefore = drag && order.join() !== ids.join() ? (order[order.indexOf(drag.id) + 1] ?? 'end') : null
  const line = <div data-testid="drop" className="mx-3 h-1 rounded-full bg-ink md:mx-7" />

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      {layout.sections.map((section, at) => {
        const { label } = info(section)
        const hide = () => {
          onChange(ids.filter((id) => id !== section.id))
          notify(t('home.hidden', { name: label }), { label: t('common.undo'), run: () => onChange(ids) })
        }
        const arrows = (event: KeyboardEvent<HTMLElement>) => {
          const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
          if (!by) return
          event.preventDefault()
          focused.current = event.currentTarget
          move(section.id, at + by)
        }
        const controls = wide && (
          <div className="flex gap-0.5">
            <button
              type="button"
              aria-label={t('home.move', { name: label })}
              title={t('home.move', { name: label })}
              onPointerDown={grab(section.id)}
              onKeyDown={arrows}
              className={`${CORNER} cursor-grab touch-none`}
            >
              <GripVertical size={20} aria-hidden="true" />
            </button>
            <button type="button" aria-label={t('home.hide', { name: label })} title={t('home.hide', { name: label })} onClick={hide} className={CORNER}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )
        return (
          <Fragment key={section.id}>
            {dropBefore === section.id && line}
            {wide && <Insert available={layout.available} onPick={(id) => insert(at, id)} />}
            <div ref={node(section.id)} className={drag?.id === section.id ? 'opacity-50' : ''}>
              <SectionControls value={{ controls, onGrab: wide ? grab(section.id) : undefined }}>
                <Content section={section} types={layout.media_types} />
              </SectionControls>
            </div>
          </Fragment>
        )
      })}
      {dropBefore === 'end' && line}
      {wide && layout.sections.length > 0 && (
        <Insert available={layout.available} onPick={(id) => insert(ids.length, id)} />
      )}
    </>
  )
}

/** "Adicionar seção" entre duas seções. */
function Insert({ available, onPick }: { available: Section[]; onPick: (id: string) => void }) {
  const { t } = useTranslation()
  const info = useSectionInfo()
  if (available.length === 0) return null
  return (
    <div className="flex items-center gap-3 px-7 text-[13px] font-semibold text-quiet/70 focus-within:text-ink hover:text-ink">
      <span aria-hidden="true" className="flex-1 border-t border-dashed border-current opacity-40" />
      <MenuRoot>
        <MenuTrigger aria-label={t('home.addHere')} className="flex h-8 items-center gap-1.5 rounded-lg px-3 hover:bg-control">
          <Plus size={15} aria-hidden="true" />
          {t('home.addSection')}
        </MenuTrigger>
        <MenuContent align="center">
          {available.map((section) => {
            const { label, icon: Icon } = info(section)
            return (
              <MenuItem key={section.id} onSelect={() => onPick(section.id)}>
                <Icon size={18} aria-hidden="true" />
                {label}
              </MenuItem>
            )
          })}
        </MenuContent>
      </MenuRoot>
      <span aria-hidden="true" className="flex-1 border-t border-dashed border-current opacity-40" />
    </div>
  )
}
