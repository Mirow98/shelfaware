// Um dia de um gráfico leva ao mesmo dia do Calendário. Com o mouse e o teclado,
// direto; no toque o dia é estreito demais: o toque só lê, e o que se lê é o link.
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

/** O endereço do dia; o mês corrente não precisa aparecer nele. */
export const daySearch = (date: string, today: string) => ({
  mes: date.startsWith(today.slice(0, 7)) ? undefined : date.slice(0, 7),
  dia: date,
})

export function useOpenDay(today: string) {
  const navigate = useNavigate()
  const [touch, setTouch] = useState(false)
  return {
    touch,
    /** Para o elemento em volta dos dias. */
    watch: {
      onPointerDownCapture: (event: { pointerType: string }) => setTouch(event.pointerType === 'touch'),
      onKeyDownCapture: () => setTouch(false),
    },
    open: (date: string) => {
      if (!touch) void navigate({ to: '/calendario', search: daySearch(date, today) })
    },
  }
}
