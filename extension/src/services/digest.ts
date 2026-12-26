/** O que vai ao servidor no lugar do identificador de um perfil. */
export async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, '0')).join('')
}
