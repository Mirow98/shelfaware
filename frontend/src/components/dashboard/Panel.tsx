import { useId, type ReactNode } from 'react'

/** O quadro de cada seção, com o título. */
export function Panel({ title, aside, className = '', children }: {
  title: string
  /** Ao lado do título. */
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={`min-w-0 rounded-xl bg-panel p-4 md:p-5 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-xl leading-[26px] font-bold">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}
