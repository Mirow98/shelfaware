import { fireEvent, within, screen } from '@testing-library/react'
import i18n from '../i18n'
import { render } from '../test-render'
import { Card } from './Card'
import { coverSources } from './cover'
import type { Title } from './title'

const TITLE: Title = {
  id: 1,
  media_type: 'movie',
  title: 'Um filme de nome comprido',
  image: 'https://image.tmdb.org/t/p/w500/abc.jpg',
  status: 'Completed',
  score: 8.5,
  progress: 1,
  finished_at: null,
  added_at: '2026-12-01T12:00:00Z',
  quick_action: null,
  source: 'tmdb',
  media_id: '7',
  yamtrack_url: '/details/tmdb/movie/1/um-filme',
  colors: null,
  favorite: false,
  tags: [],
  played_on: [],
  on_steam: false,
  steam_last_played: null,
}

beforeAll(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('card', () => {
  it('links the cover to the title page and names it in full', () => {
    const { container } = render(<Card title={TITLE} />)

    expect(screen.getByRole('link', { name: TITLE.title })).toHaveAttribute('href', '/app/titulo/movie/tmdb/7')
    const image = container.querySelector('img')!
    expect(image).toHaveAttribute('src', 'https://image.tmdb.org/t/p/w342/abc.jpg')
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer')
  })

  it('shows media, status and score in words', () => {
    render(<Card title={TITLE} />)

    expect(screen.getByText('Filme')).toBeInTheDocument()
    expect(screen.getByText('Concluído')).toBeInTheDocument()
    expect(screen.getByText('Nota 8,5')).toBeInTheDocument()
  })

  it('leaves the score out when there is none', () => {
    render(<Card title={{ ...TITLE, score: null }} />)

    expect(screen.queryByText(/Nota/)).not.toBeInTheDocument()
  })

  it('draws a cover when the title has none', () => {
    const { container } = render(<Card title={{ ...TITLE, image: null }} />)

    expect(screen.getByTestId('drawn-cover')).toHaveTextContent(TITLE.title)
    expect(container.querySelector('img')).toBeNull()
  })

  it('draws a cover when the image fails to load', () => {
    const { container } = render(<Card title={TITLE} />)

    fireEvent.error(container.querySelector('img')!)

    expect(screen.getByTestId('drawn-cover')).toBeInTheDocument()
  })

  it.each([
    [{ media_type: 'game', progress: 45, status: 'In progress' }, '45 min'],
    [{ media_type: 'game', progress: 850, status: 'Completed' }, '14 h'],
    [{ media_type: 'anime', progress: 8, status: 'In progress' }, 'Ep. 8'],
    [{ media_type: 'tv', progress: 13, status: 'In progress' }, '13 ep.'],
    [{ media_type: 'tv', progress: 13, status: 'Completed' }, 'Concluído'],
    [{ media_type: 'book', progress: 0, status: 'Planning' }, 'Quero ler'],
  ] as const)('describes %o as %s', (change, text) => {
    render(<Card title={{ ...TITLE, ...change }} />)

    expect(screen.getByText(text)).toBeInTheDocument()
  })
})

describe('cover size', () => {
  it('never asks IGDB for the stored full file', () => {
    const { src, srcSet } = coverSources('https://images.igdb.com/igdb/image/upload/t_original/co1.jpg')

    expect(src).toBe('https://images.igdb.com/igdb/image/upload/t_cover_big/co1.jpg')
    expect(srcSet).toContain('t_cover_big_2x/co1.jpg 2x')
    expect(`${src} ${srcSet}`).not.toContain('t_original')
  })

  it('leaves other hosts alone', () => {
    const url = 'https://cdn.myanimelist.net/images/anime/1/2.jpg'

    expect(coverSources(url)).toEqual({ src: url })
  })
})

describe('the card of an anime', () => {
  const ANIME: Title = {
    ...TITLE,
    media_type: 'anime',
    source: 'mal',
    title: 'Torre 3',
    status: 'In progress',
    score: null,
    progress: 5,
    group: {
      key: '1',
      name: 'Torre',
      image: 'https://cdn.myanimelist.net/3.jpg',
      colors: null,
      score: 8.3,
      favorite: true,
      position: 3,
      seasons: 4,
      entries: 3,
    },
  }

  it('shows the anime, and where the current season stands', () => {
    const { container } = render(<Card title={ANIME} />)

    // O link é o da temporada atual, com o nome do anime.
    expect(screen.getByRole('link', { name: 'Torre' })).toHaveAttribute('href', '/app/titulo/anime/mal/7')
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.myanimelist.net/3.jpg')
    expect(screen.getByText('3 de 4 · Ep. 5')).toBeInTheDocument()
    expect(screen.getByText('Nota 8,3')).toBeInTheDocument()
    expect(screen.getByText('3 na biblioteca')).toBeInTheDocument()
  })

  it('names the season in the panel, where the buttons act', () => {
    render(<Card title={ANIME} />)

    fireEvent.click(screen.getByRole('button', { name: 'Mais ações: Torre 3' }))

    expect(screen.getByRole('dialog', { name: 'Torre' })).toHaveAccessibleDescription('Torre 3')
  })

  it('offers in the panel to separate, join and go back', () => {
    render(<Card title={{ ...ANIME, moved: true }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Mais ações: Torre 3' }))

    const panel = within(screen.getByRole('dialog', { name: 'Torre' }))
    expect(panel.getByRole('button', { name: 'Separar deste anime' })).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Juntar a outro anime' })).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Voltar ao grupo original' })).toBeInTheDocument()
  })

  it('has nothing to separate on the card of a single entry', () => {
    render(<Card title={{ ...ANIME, group: undefined }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Mais ações: Torre 3' }))

    expect(screen.queryByRole('button', { name: 'Separar deste anime' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Voltar ao grupo original' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Juntar a outro anime' })).toBeInTheDocument()
  })

  it('says only the episode of a film or of an anime of one season', () => {
    render(<Card title={{ ...ANIME, group: { ...ANIME.group!, position: null } }} />)

    expect(screen.getByText('Ep. 5')).toBeInTheDocument()
  })
})
