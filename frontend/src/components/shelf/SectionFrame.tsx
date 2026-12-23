import { useContext, useId, type ReactNode } from 'react'
import { useElementWidth } from '../../app/useElementWidth'
import { useMediaQuery } from '../../app/useMediaQuery'
import { MENU_COLUMN } from './layout'
import { MediaMenu, type Menu } from './MediaMenu'
import { SectionControls } from './sectionControls'

const PHONE = '(max-width: 767px)'

export type SectionSize = {
  phone: boolean
  /** Falso antes da primeira medida. */
  measured: boolean
  /** A largura que o conteúdo tem. */
  width: number
  /** A largura que teria com o menu de mídia ao lado: é por ela que se mede. */
  sized: number
}

type Props = {
  label: string
  icon?: ReactNode
  /** À direita do nome da seção. */
  action?: ReactNode
  menu?: Menu
  /** Com "Todas" no topo esta seção teria o menu de mídia. */
  menuColumn?: boolean
  busy?: boolean
  /** A altura do conteúdo, a mesma com qualquer mídia, vazia ou carregando. */
  height: (size: SectionSize) => number
  children: (size: SectionSize, height: number | undefined) => ReactNode
}

/** A moldura das seções: o nome, o menu de mídia e o lugar do conteúdo. */
export function SectionFrame({ label, icon, action, menu, menuColumn = !!menu, busy, height, children }: Props) {
  const headingId = useId()
  const { controls, onGrab } = useContext(SectionControls)
  const phone = useMediaQuery(PHONE)
  const [ref, rowWidth] = useElementWidth()

  const beside = (there: boolean) => Math.max(0, rowWidth - (there && !phone ? MENU_COLUMN : 0))
  const size = { phone, measured: rowWidth > 0, width: beside(!!menu), sized: beside(menuColumn) }
  const tall = size.measured ? height(size) : undefined

  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="px-3 py-4 md:px-7">
      {/* Sempre em uma linha: um atalho que aparece não pode empurrar o resto. */}
      <div className="mb-3 flex h-10 items-center gap-x-2 md:gap-x-4">
        <h2
          id={headingId}
          onPointerDown={onGrab}
          className={`mr-auto flex min-w-0 items-center gap-2.5 text-xl leading-7 font-bold [&>svg]:flex-none ${onGrab ? 'cursor-grab touch-none select-none' : ''}`}
        >
          {icon}
          <span className="truncate">{label}</span>
        </h2>
        {action}
        {controls}
      </div>
      <div ref={ref} className={phone ? 'flex flex-col gap-2' : 'flex items-start gap-3'}>
        {menu && <MediaMenu menu={menu} inline={phone} height={tall} />}
        {/* No celular o menu é uma linha: o lugar dele fica, para nada subir. */}
        {phone && menuColumn && !menu && <div aria-hidden="true" className="h-13" />}
        <div className="min-w-0 flex-1" style={{ minHeight: tall }}>
          {children(size, tall)}
        </div>
      </div>
    </section>
  )
}
