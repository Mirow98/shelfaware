// A extensão do Firefox (specs 0008 e 0009).
import { defineConfig } from 'wxt'

export default defineConfig({
  // O código que vai à Mozilla não leva os arquivos já assinados.
  zip: { excludeSources: ['web-ext-artifacts/**'] },
  manifest: {
    name: 'Shelfaware',
    description: '__MSG_description__',
    default_locale: 'en',
    // activeTab: ao clicar no ícone, ler o endereço e o código da aba do
    // Shelfaware. Sem ele, só pedindo acesso a todos os sites.
    permissions: ['storage', 'alarms', 'scripting', 'activeTab'],
    // Pedido só para o endereço da instância, na hora de conectar.
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    // Sem o upgrade-insecure-requests do padrão, que trocaria http por https e
    // deixaria uma instância sem certificado fora do alcance.
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self';" },
    action: { default_title: 'Shelfaware' },
    icons: { 48: 'icon.svg', 96: 'icon.svg' },
    browser_specific_settings: {
      gecko: {
        id: 'extension@shelfaware',
        strict_min_version: '140.0',
        // O histórico vai para o servidor de quem usa.
        data_collection_permissions: { required: ['websiteContent'] },
      },
    },
  },
})
