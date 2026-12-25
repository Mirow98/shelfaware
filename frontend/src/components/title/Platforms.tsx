// Onde o jogo existe, cada plataforma com seu ícone. Na biblioteca, cada uma é
// um botão que diz "joguei aqui".
import { Check, Gamepad, Gamepad2, Globe, Joystick, Laptop, Monitor, RectangleGoggles, Smartphone, Terminal, type LucideIcon } from 'lucide-react'
import { createElement, useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { Title } from '../title'
import { CHIP } from './chips'
import { useTitleSave } from './useTitleSave'

// Pelo nome que o IGDB dá; a primeira que servir. Os logotipos das marcas não
// existem no lucide: o desenho diz o tipo e a cor diz a família.
const ICONS: [RegExp, LucideIcon][] = [
  [/\bVR\b|Quest|Oculus|Rift|Vive|Vision/i, RectangleGoggles],
  [/Windows|^PC\b|DOS/i, Monitor],
  [/Linux/i, Terminal],
  [/^Mac/i, Laptop],
  [/iOS|Android|iPhone|iPad|Mobile/i, Smartphone],
  [/Browser|Stadia|Luna/i, Globe],
  [/Arcade/i, Joystick],
  [/Switch|Game ?Boy|\b3?DSi?\b|Vita|Portable|Game Gear/i, Gamepad],
]
const TINTS: [RegExp, string][] = [
  [/PlayStation/i, '#8fb4ff'],
  [/Xbox/i, '#86d694'],
  [/Nintendo|Switch|Wii|Game ?Boy|GameCube/i, '#ff9a94'],
]
const SHORT: Record<string, string> = {
  'PC (Microsoft Windows)': 'PC',
  'Super Nintendo Entertainment System': 'SNES',
  'Nintendo Entertainment System': 'NES',
  'Sega Mega Drive/Genesis': 'Mega Drive',
}

const match = <T,>(pairs: [RegExp, T][], name: string) => pairs.find(([pattern]) => pattern.test(name))?.[1]

export function Platforms({ names, title, className }: { names: string[]; title: Title | null; className?: string }) {
  const { t } = useTranslation()
  const heading = useId()
  // O provedor pode ter deixado de listar uma que a pessoa já marcou.
  const all = [...new Set([...names, ...(title?.played_on ?? [])])]
  if (!all.length) return null

  return (
    <div className={className}>
      <p id={heading} className="mb-1.5 text-[13px] text-soft">
        {t(title ? 'title.platforms.mark' : 'title.platforms.label')}
      </p>
      <ul aria-labelledby={heading} className="flex flex-wrap gap-2">
        {all.map((name) => (
          <li key={name}>{title ? <Played name={name} title={title} /> : <span className={`${CHIP} bg-black/30`}><Face name={name} /></span>}</li>
        ))}
      </ul>
    </div>
  )
}

function Face({ name, played = false }: { name: string; played?: boolean }) {
  return (
    <>
      {createElement(match(ICONS, name) ?? Gamepad2, {
        size: 16,
        'aria-hidden': true,
        className: 'flex-none',
        style: played ? undefined : { color: match(TINTS, name) },
      })}
      {SHORT[name] ?? name}
    </>
  )
}

function Played({ name, title }: { name: string; title: Title }) {
  const { t } = useTranslation()
  const { save } = useTitleSave(title)
  const before = title.played_on
  const played = before.includes(name)
  const label = SHORT[name] ?? name
  const said = (on: boolean) => t(on ? 'title.platforms.marked' : 'title.platforms.unmarked', { name: label })

  const toggle = () =>
    save({ played_on: played ? before.filter((one) => one !== name) : [...before, name] }, said(!played), {
      label: t('common.undo'),
      run: () => save({ played_on: before }, said(played)),
    })

  return (
    <button
      type="button"
      aria-pressed={played}
      aria-label={t('title.platforms.playedOn', { name: label })}
      title={t('title.platforms.playedOn', { name: label })}
      onClick={toggle}
      className={`${CHIP} bg-black/30 hover:bg-black/50 aria-pressed:bg-ink aria-pressed:text-sidebar`}
    >
      <Face name={name} played={played} />
      {played && <Check size={14} aria-hidden="true" className="flex-none" />}
    </button>
  )
}
