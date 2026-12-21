# Fluxo de trabalho do fork

## Repositórios

| Remote | URL | Papel |
| --- | --- | --- |
| `origin` | <https://github.com/Mirow98/shelfaware> | Este fork |
| `upstream` | <https://github.com/FuzzyGrim/Yamtrack> | Projeto original |

## Branches

| Branch | Papel |
| --- | --- |
| `main` | Branch padrão do Shelfaware. Todo o trabalho próprio entra aqui. |
| `dev` | Espelho do `dev` do upstream. Não recebe commits próprios. |
| `release` | Espelho do `release` do upstream (versões estáveis). |

As demais branches (`dependabot/*`, `feat/*` etc.) vieram junto com o fork e pertencem ao upstream. Podem ser apagadas do `origin` sem prejuízo.

Para funcionalidades novas, crie branches a partir de `main` (`feat/nome-curto`) e faça merge de volta.

## Trazendo novidades do upstream

```bash
git fetch upstream
git switch dev && git merge --ff-only upstream/dev && git push origin dev
git switch main && git merge dev
```

Resolva conflitos no merge para `main`. Quanto mais as mudanças próprias ficarem em arquivos e apps separados (por exemplo, um app Django novo em vez de editar os existentes), mais fácil fica essa sincronização.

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
