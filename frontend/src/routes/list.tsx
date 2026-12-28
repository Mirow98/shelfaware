// Uma lista aberta.
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { ChevronLeft, Copy, Dices, Ellipsis, Flag, GripVertical, ListFilter, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useList, useListWrites, type ListDetail, type Rules } from '../app/lists'
import { useNotify } from '../app/notify'
import { formatMinutes } from '../app/record'
import { HttpError } from '../app/session'
import { useDelayed } from '../app/useDelayed'
import { genreName } from '../components/dashboard/genreNames'
import { AddDialog } from '../components/lists/AddDialog'
import { FavoriteButton } from '../components/lists/cards'
import { DrawDialog } from '../components/lists/DrawDialog'
import { GoalPanel } from '../components/lists/GoalPanel'
import { ListForm, type Seed } from '../components/lists/ListForm'
import { ListTitles } from '../components/lists/ListTitles'
import { inPart, type Part } from '../components/lists/media'
import { Organize } from '../components/lists/Organize'
import { Notice } from '../components/states'
import { Chip } from '../components/ui/chip'
import { ConfirmDialog } from '../components/ui/confirm'
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../components/ui/menu'

const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold md:px-4'
const PLAIN = `${BUTTON} bg-control hover:bg-selected`
const MAIN = `${BUTTON} bg-ink text-sidebar`

export function ListPage() {
  const { t } = useTranslation()
  const { id } = useParams({ strict: false })
  const list = useList(Number(id))
  const slow = useDelayed(!list.data && !list.isError)
  const gone = list.error instanceof HttpError && list.error.status === 404

  return (
    <div className="flex flex-col gap-4 px-3 py-3 md:px-7">
      <Link to="/listas" className="flex h-11 items-center gap-1 self-start rounded-lg pr-3.5 pl-1.5 text-sm font-semibold text-soft hover:bg-control">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('lists.back')}
      </Link>
      {gone ? (
        <Notice message={t('lists.gone')} />
      ) : list.data ? (
        // Outra lista começa do zero: filtro, organização e painéis.
        <Opened key={list.data.id} list={list.data} />
      ) : list.isError ? (
        <Notice role="alert" message={t('lists.loadFailed')}>
          <button type="button" onClick={() => void list.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
            {t('common.retry')}
          </button>
        </Notice>
      ) : (
        slow && (
          <div role="status" className="h-96 animate-pulse rounded-xl bg-panel">
            <span className="sr-only">{t('common.loading')}</span>
          </div>
        )
      )}
    </div>
  )
}

type Open = 'add' | 'draw' | 'edit' | 'delete' | null

function Opened({ list }: { list: ListDetail }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const navigate = useNavigate()
  const writes = useListWrites()
  const [part, setPart] = useState<Part>('all')
  const [organizing, setOrganizing] = useState(false)
  const [open, setOpen] = useState<Open>(null)
  const [seed, setSeed] = useState<Seed | null>(null)

  const items = list.sections.flatMap((section) => section.items)
  const running = !!list.goal && !list.closed && list.goal.start <= list.today
  const manual = !list.automatic && !list.closed
  const left = list.total - list.waiting - list.done
  const canDraw = left > 1 && !list.closed && (!list.goal || running)
  const close = () => setOpen(null)
  const goTo = (id: number) => void navigate({ to: '/listas/$id', params: { id: String(id) } })
  const toDo = { count: left, minutes: list.minutes_left }

  const duplicate = () =>
    setSeed({
      name: t('lists.form.copyName', { name: list.name }),
      description: list.description,
      ...(list.rules ? { automatic: true, rules: list.rules } : { copy_from: list.id }),
    })

  const remove = async () => {
    if (!(await writes.remove(list.id))) return
    notify(t('lists.deleted'))
    void navigate({ to: '/listas' })
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-[1_1_22rem] items-center gap-1.5">
            <h2 className="min-w-0 text-[28px] leading-tight font-bold break-words">{list.name}</h2>
            <FavoriteButton list={list} />
          </div>
          {manual && (
            <button type="button" onClick={() => setOpen('add')} className={MAIN}>
              <Plus size={16} aria-hidden="true" />
              {t('lists.addTitles')}
            </button>
          )}
          {list.automatic && (
            <button type="button" onClick={() => setSeed({ name: list.name, isGoal: true, copy_from: list.id })} className={MAIN}>
              <Flag size={16} aria-hidden="true" />
              {t('lists.makeGoal')}
            </button>
          )}
          {canDraw && (
            <button type="button" onClick={() => setOpen('draw')} className={PLAIN}>
              <Dices size={16} aria-hidden="true" />
              {t('lists.draw')}
            </button>
          )}
          <MenuRoot>
            <MenuTrigger aria-label={t('lists.moreActions')} className="grid size-11 flex-none place-items-center rounded-lg bg-control hover:bg-selected">
              <Ellipsis size={20} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setOpen('edit')}>
                <Pencil size={16} aria-hidden="true" />
                {t('lists.edit')}
              </MenuItem>
              <MenuItem onSelect={duplicate}>
                <Copy size={16} aria-hidden="true" />
                {t('lists.duplicate')}
              </MenuItem>
              {list.is_owner && (
                <MenuItem onSelect={() => setOpen('delete')}>
                  <Trash2 size={16} aria-hidden="true" />
                  {t('lists.delete')}
                </MenuItem>
              )}
            </MenuContent>
          </MenuRoot>
        </div>
        {list.description && <p className="max-w-[68ch] whitespace-pre-line text-soft">{list.description}</p>}
        {(!list.is_owner || list.collaborators.length > 0) && (
          <p className="flex items-center gap-1.5 text-sm text-quiet">
            <Users size={14} aria-hidden="true" />
            {list.is_owner ? t('lists.sharedWith', { count: list.collaborators.length }) : t('lists.ownedBy', { name: list.owner })}
          </p>
        )}
      </div>

      {list.goal && (
        <GoalPanel
          list={list}
          onExtend={() => setOpen('edit')}
          onRepeat={() =>
            setSeed({
              name: t('lists.form.partTwo', { name: list.name }),
              description: list.description,
              isGoal: true,
              copy_from: list.id,
              copy_left: true,
            })
          }
        />
      )}
      {list.rules && <RulesPanel rules={list.rules} onEdit={() => setOpen('edit')} />}

      {list.total > 0 && !organizing && (
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t('lists.show')} className="flex flex-wrap gap-2">
            {(['all', 'left', 'done'] as const).map((one) => (
              <Chip key={one} on={part === one} onClick={() => setPart(one)}>
                {t(`lists.part.${one === 'done' && !list.goal ? 'completed' : one}`, { count: items.filter((item) => inPart(item, one, !!list.goal)).length })}
              </Chip>
            ))}
          </div>
          {manual && (
            <button type="button" onClick={() => setOrganizing(true)} className={`${BUTTON} ml-auto text-soft hover:bg-control`}>
              <GripVertical size={16} aria-hidden="true" />
              {t('lists.organize')}
            </button>
          )}
        </div>
      )}

      {organizing ? (
        <Organize list={list} onClose={() => setOrganizing(false)} />
      ) : list.total === 0 ? (
        <Notice message={t('lists.emptyList')}>
          {manual && (
            <button type="button" onClick={() => setOpen('add')} className={MAIN}>
              {t('lists.addTitles')}
            </button>
          )}
        </Notice>
      ) : (
        <ListTitles list={list} part={part} running={running} />
      )}

      {open === 'add' && <AddDialog list={list} onClose={close} />}
      {open === 'draw' && <DrawDialog list={list} onClose={close} />}
      {open === 'edit' && <ListForm list={list} toDo={toDo} today={list.today} onClose={close} />}
      {seed && (
        <ListForm
          seed={seed}
          toDo={seed.copy_left ? toDo : { count: left, minutes: list.minutes_left }}
          today={list.today}
          onClose={() => setSeed(null)}
          onSaved={goTo}
        />
      )}
      <ConfirmDialog
        open={open === 'delete'}
        title={t('lists.deleteTitle', { name: list.name })}
        description={t('lists.deleteText')}
        confirm={t('lists.deleteConfirm')}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => void remove()}
        onClose={close}
      />
    </>
  )
}

/** O que uma lista automática deixa entrar. */
function RulesPanel({ rules, onEdit }: { rules: Rules; onEdit: () => void }) {
  const { t, i18n } = useTranslation()
  const { year_from: from, year_to: to } = rules
  const tags = [
    rules.media && t(`media.${rules.media}`),
    rules.status && t(`status.${rules.status}`, { context: rules.media }),
    rules.min_score && t('lists.rule.score', { score: rules.min_score }),
    rules.max_minutes && t('lists.rule.time', { time: formatMinutes(rules.max_minutes, t) }),
    ...(rules.genres ?? []).map((name) => genreName(name, i18n.language)),
    ...(rules.tags ?? []),
    ...(rules.platforms ?? []),
    from && to ? t('lists.rule.years', { from, to }) : from ? t('lists.rule.since', { from }) : to && t('lists.rule.untilYear', { to }),
  ].filter(Boolean) as string[]

  return (
    <section aria-label={t('lists.editFilters')} className="flex flex-wrap items-center gap-2.5 rounded-xl bg-panel px-4 py-3">
      <span className="flex items-center gap-2 font-semibold">
        <ListFilter size={16} aria-hidden="true" />
        {t('lists.fills')}
      </span>
      {(tags.length ? tags : [t('lists.rule.everything')]).map((tag) => (
        <span key={tag} className="rounded-md bg-board px-2.5 py-1 text-sm font-semibold text-soft">
          {tag}
        </span>
      ))}
      <button type="button" onClick={onEdit} className={`${BUTTON} ml-auto text-soft hover:bg-control`}>
        {t('lists.editFilters')}
      </button>
    </section>
  )
}
