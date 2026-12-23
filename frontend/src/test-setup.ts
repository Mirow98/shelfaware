import '@testing-library/jest-dom/vitest'

// O jsdom não rola a página; o router chama isto a cada navegação.
window.scrollTo = () => {}

// O jsdom não mede nada; os testes que dependem de largura a simulam.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
