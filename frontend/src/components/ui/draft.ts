/** Esc com uma nota por gravar desfaz a escolha, sem fechar o painel. */
export function keepOpenForDraft(event: Event) {
  if ((event.target as Element).closest('[data-draft]')) event.preventDefault()
}
