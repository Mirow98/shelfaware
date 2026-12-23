// Preferências deste aparelho (menu recolhido, mídia escolhida, idioma).
// O armazenamento pode estar bloqueado no navegador: nesse caso, segue sem guardar.
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(`shelfaware.${key}`)
  } catch {
    return null
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(`shelfaware.${key}`, value)
  } catch {
    // sem armazenamento, a escolha vale só até recarregar
  }
}
