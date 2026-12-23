import '@testing-library/jest-dom/vitest'

// O jsdom não rola a página; o router chama isto a cada navegação.
window.scrollTo = () => {}
