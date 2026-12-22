import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { login, logout, LoginError } from '../api/auth'

function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/shelfaware/v1/me/')
      if (response.status === 401 || response.status === 403) return null
      if (!data) throw new Error(`HTTP ${response.status}`)
      return data
    },
  })
}

function LoginForm() {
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
    <form onSubmit={submit} className="flex w-full max-w-xs flex-col gap-3">
      <input
        aria-label="Usuário"
        placeholder="Usuário"
        autoComplete="username"
        className="rounded-md bg-neutral-800 px-3 py-2 outline-none focus:ring-2 focus:ring-amber-400"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
      />
      <input
        aria-label="Senha"
        placeholder="Senha"
        type="password"
        autoComplete="current-password"
        className="rounded-md bg-neutral-800 px-3 py-2 outline-none focus:ring-2 focus:ring-amber-400"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <button
        type="submit"
        disabled={mutation.isPending}
        className="rounded-md bg-amber-400 px-3 py-2 font-semibold text-neutral-950 disabled:opacity-50"
      >
        Entrar
      </button>
      {mutation.error && (
        <p role="alert" className="text-sm text-red-400">
          {mutation.error instanceof LoginError ? mutation.error.message : 'Erro inesperado.'}
        </p>
      )}
    </form>
  )
}

export function Home() {
  const queryClient = useQueryClient()
  const me = useMe()
  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: () => queryClient.setQueryData(['me'], null),
  })

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-neutral-950 p-6 text-neutral-100">
      <h1 className="text-4xl font-black tracking-tight">Shelfaware</h1>
      {me.isPending && <p className="text-neutral-400">Carregando…</p>}
      {me.isError && <p role="alert" className="text-red-400">Não foi possível falar com o servidor.</p>}
      {me.data === null && <LoginForm />}
      {me.data && (
        <div className="flex flex-col items-center gap-3">
          <p>
            Olá, <strong>{me.data.username}</strong>!
          </p>
          <div className="flex gap-4 text-sm">
            <a href="/" className="text-amber-400 hover:underline">
              Ir para o Yamtrack
            </a>
            <button onClick={() => signOut.mutate()} className="text-neutral-400 hover:underline">
              Sair
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
