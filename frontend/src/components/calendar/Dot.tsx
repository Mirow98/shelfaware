/** O ponto de um título na grade estreita; vazado é o que ainda não foi visto. */
export function Dot({ color, hollow }: { color: string; hollow?: boolean }) {
  return (
    <span
      data-unseen={hollow || undefined}
      className="size-1.5 flex-none rounded-full"
      style={hollow ? { boxShadow: `inset 0 0 0 1.5px ${color}` } : { background: color }}
    />
  )
}
