# Fluxo de trabalho do fork

## Repositórios

| Remote | URL | Papel |
| --- | --- | --- |
| `origin` | <https://github.com/Mirow98/shelfaware> | Este fork |
| `upstream` | <https://github.com/FuzzyGrim/Yamtrack> | Projeto original |

## Branches

| Branch | Papel |
| --- | --- |
| `main` | Branch padrão do Shelfaware. Parte da última **versão estável** do Yamtrack (tag `vX.Y.Z`) e recebe todo o trabalho próprio. |
| `release` | Espelho do `release` do upstream (versões estáveis). Não recebe commits próprios. |
| `dev` | Espelho do `dev` do upstream (em desenvolvimento). Serve para acompanhar o que vem por aí e como base para PRs ao Yamtrack. **Nunca** é mesclado no `main`. |

As demais branches (`dependabot/*`, `feat/*` etc.) vieram junto com o fork e pertencem ao upstream. Podem ser apagadas do `origin` sem prejuízo.

Para funcionalidades novas, crie branches a partir de `main` (`feat/nome-curto`) e faça merge de volta.

## Trazendo novidades do upstream

O `main` acompanha só as **versões estáveis** do Yamtrack. O app em uso roda a imagem publicada `ghcr.io/fuzzygrim/yamtrack` (tag `latest`, que é a última versão estável), então o código e o banco de dados ficam alinhados com a mesma versão.

Quando o Yamtrack publicar uma versão nova:

```bash
git fetch upstream --tags
git tag --sort=-creatordate | head -3          # ver a versão mais recente, ex.: v0.27.0
git switch release && git merge --ff-only upstream/release && git push origin release
git switch main && git merge v0.27.0           # mesclar a tag da versão, não o dev
```

Resolva os conflitos no merge para o `main`, rode os testes e só então atualize a instância.

Regras:

- **Mesclar só tags de versão** (ou o `release`) no `main`. Mesclar o `dev`, mesmo uma vez, traz migrations ainda não publicadas e impede voltar para o trilho estável sem reescrever o histórico.
- **Correção urgente que só existe no `dev`**: trazer com `git cherry-pick <commit>` em vez de mesclar o `dev`. Na próxima versão estável o git reconhece a mudança.
- **Sincronizar a cada versão** (não acumular várias): conflitos pequenos são fáceis de resolver.
- Para manter o `dev` atualizado como referência: `git switch dev && git merge --ff-only upstream/dev && git push origin dev`.

Quanto mais as mudanças próprias ficarem em arquivos e apps separados, mais fácil fica essa sincronização. As regras para isso estão em [organizacao-do-codigo.md](organizacao-do-codigo.md).

## Identidade nos commits

Os commits deste repositório usam o e-mail **noreply** do GitHub, para não expor o e-mail pessoal. A configuração é local ao repositório:

```bash
git config user.name "Mirow"
git config user.email "38801006+Mirow98@users.noreply.github.com"
```

O `git config --global` desta máquina usa outro e-mail, então **ao clonar o repositório em outro lugar, repita os comandos acima** antes do primeiro commit. Confira com `git config user.email`.

Proteção extra recomendada no GitHub: *Settings → Emails →* marcar **Keep my email addresses private** e **Block command line pushes that expose my email**.

## GitHub Actions

Os workflows do upstream (testes, build da imagem Docker, deploy da documentação, Crowdin, limpeza de imagens) estão em `.github/workflows/`. Em forks, o GitHub mantém as Actions desativadas até que sejam habilitadas manualmente. Antes de habilitar, revise cada workflow: alguns publicam imagens ou dependem de segredos do upstream.

## Licença e créditos

O Yamtrack é licenciado sob a **AGPL-3.0**, e o Shelfaware herda essa licença. Na prática:

- O arquivo `LICENSE` e os créditos ao Yamtrack ([NOTICE.md](../../NOTICE.md)) devem ser mantidos.
- Se a instância for usada por outras pessoas pela rede (amigos), o código-fonte da versão em execução precisa estar disponível para elas. Manter este repositório público e atualizado com o que está em produção cumpre isso.
- As mudanças próprias também ficam sob AGPL-3.0.
