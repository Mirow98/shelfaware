import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { login, LoginError } from '../api/auth'
import { yamtrackUrl } from '../app/yamtrack'

const FIELD = 'h-11 rounded-lg bg-control px-3 outline-none focus-visible:outline-2'

function errorKey(error: Error) {
  if (!(error instanceof LoginError)) return 'login.server'
  if (error.status === 429) return 'login.tooMany'
  return error.status < 500 ? 'login.wrong' : 'login.server'
}

/** Aparece no próprio endereço pedido: ao entrar, a pessoa já está onde queria. */
export function LoginScreen() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const mutation = useMutation({
    mutationFn: () => login(username, password),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate()
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 p-6">
      <h1 className="text-4xl font-extrabold tracking-tight [font-stretch:112%]">Shelfaware</h1>
      <form onSubmit={submit} aria-label={t('login.title')} className="flex w-full max-w-xs flex-col gap-3">
        <input
          aria-label={t('login.username')}
          placeholder={t('login.username')}
          autoComplete="username"
          autoCapitalize="none"
          required
          className={FIELD}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
        <input
          aria-label={t('login.password')}
          placeholder={t('login.password')}
          type="password"
          autoComplete="current-password"
          required
          className={FIELD}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button
          type="submit"
          disabled={mutation.isPending}
          className="h-11 rounded-lg bg-ink font-bold text-sidebar disabled:opacity-50"
        >
          {t('login.submit')}
        </button>
        {mutation.error && (
          <p role="alert" className="text-sm text-soft">
            {t(errorKey(mutation.error))}
          </p>
        )}
      </form>
      <a href={yamtrackUrl('/accounts/login/')} className="text-sm text-quiet underline">
        {t('login.other')}
      </a>
    </main>
  )
}
