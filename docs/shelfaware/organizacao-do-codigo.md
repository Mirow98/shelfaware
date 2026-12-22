# Organização do código próprio

Como escrever código no Shelfaware sem dificultar a sincronização com o Yamtrack. As decisões por trás destas regras estão em [direcionamento.md](direcionamento.md). O fluxo de sincronização em si (branches, tags, comandos) está em [fluxo-do-fork.md](fluxo-do-fork.md).

## Princípio

**Estender o Yamtrack, não editá-lo.** Cada arquivo do Yamtrack alterado pode gerar conflito na próxima versão. O código próprio fica em arquivos e apps próprios, e as alterações em arquivos do Yamtrack ficam limitadas a poucas linhas, todas marcadas e listadas.

## Estrutura

```text
src/
├── shelfaware/                  # app Django próprio (pode virar vários apps, um por funcionalidade grande)
│   ├── models.py                # modelos novos, ligados aos do Yamtrack por ForeignKey/OneToOne
│   ├── migrations/              # só migrations deste app
│   ├── views.py, urls.py, forms.py, signals.py
│   ├── templates/shelfaware/    # templates novos
│   ├── templates_override/      # só ajustes mínimos de identidade (ver Templates)
│   ├── static/shelfaware/       # CSS, JS, imagens próprias
│   ├── locale/                  # traduções das strings próprias
│   ├── api/                     # endpoints para o front novo (a criar)
│   └── tests/
├── config/
    ├── settings_shelfaware.py       # from .settings import * + ajustes do fork
    ├── urls_shelfaware.py           # URLs do fork na frente das do Yamtrack
    └── test_settings_shelfaware.py  # o mesmo para os testes
frontend/                            # front novo das funcionalidades do Shelfaware (a criar, stack a decidir)
```

## Onde cada tipo de mudança entra

| Necessidade | Como fazer | Arquivo do Yamtrack alterado |
| --- | --- | --- |
| Configuração | `config/settings_shelfaware.py` importa tudo de `config/settings.py` e acrescenta o que precisar (app em `INSTALLED_APPS`, pasta de templates, variáveis novas). Ativado por `DJANGO_SETTINGS_MODULE=config.settings_shelfaware` no ambiente: `manage.py`, `wsgi.py` e `celery.py` usam `setdefault`, então respeitam a variável. | Nenhum |
| Dados novos (reviews, diário, feed) | Modelos no app próprio, apontando para os modelos do Yamtrack. | Nenhum |
| Reagir a algo do Yamtrack (ex.: item marcado como visto) | Signals (`post_save`, `post_delete`) registrados no `apps.py` do app próprio. | Nenhum |
| Mudar uma tela ou view existente | View no app próprio que chama (ou herda de) a do Yamtrack e uma URL com o mesmo caminho em `shelfaware/urls.py`. O `urls_shelfaware.py` coloca as URLs do fork **antes** das do Yamtrack, então a do fork vence. | Nenhum |
| Páginas novas | Views e URLs no app próprio. | Nenhum |
| Telas de funcionalidades novas | No front novo (`frontend/`), consumindo a API do app `shelfaware`. Não em templates Django. | Nenhum |
| Visual e identidade das telas do Yamtrack (nome, logo) | Só se indispensável, com override mínimo de bloco (ver Templates). | Nenhum |
| Traduções | `locale/` do app próprio: o Django encontra sozinho. | Nenhum |
| Testes | `src/shelfaware/tests/`, rodando com `uv run pytest src --ds=config.test_settings_shelfaware` (a opção `--ds` tem prioridade sobre o `pytest.ini`). Salvar um modelo de mídia chama a API do provedor: use `@patch("app.models.providers.services.get_media_metadata")` como os testes do Yamtrack. | Nenhum |

### Nunca alterar modelos nem migrations do Yamtrack

É a regra mais importante. Se o fork criar `src/app/migrations/0065_...` e o Yamtrack publicar outra `0065_...`, as duas entram em conflito, e o banco de quem já rodou a do fork fica num estado que a versão nova não reconhece. Em vez de adicionar um campo a um modelo do Yamtrack, crie um modelo próprio com `OneToOneField` para ele. As migrations do app próprio só *dependem* das do Yamtrack, sem conflito.

### Templates

> **Regra:** os templates do Yamtrack não são editados nem copiados. A próxima versão do Yamtrack reescreve 51 dos 74 templates para traduções ([direcionamento.md](direcionamento.md#3-interface-os-templates-do-yamtrack-ficam-intocados--decidida)). Telas novas vão para o front novo. O mecanismo abaixo fica disponível só para ajustes mínimos de identidade, e só a opção 1.

> O `settings_shelfaware.py` troca o `ROOT_URLCONF` para `config.urls_shelfaware`, que importa as URLs do Yamtrack e põe as do fork na frente. Assim o `config/urls.py` do Yamtrack não é editado.

O `config/settings.py` do Yamtrack busca templates primeiro em `src/templates/` e só depois nos apps. Para substituir um template, o settings próprio coloca `src/shelfaware/templates_override/` **antes** dessa pasta em `TEMPLATES["DIRS"]`. Um arquivo com o mesmo caminho passa a valer no lugar do original.

Do jeito mais leve para o mais pesado:

1. **Estender e sobrescrever só um bloco.** Atenção: se um template filho (por exemplo `lists/custom_lists.html`) redefine o mesmo bloco sem `{{ block.super }}`, a versão do filho vence a do override. Escolha blocos que as páginas filhas não redefinem, ou confira na página que importa. O override pode começar com `{% extends "base.html" %}` mesmo se chamando `base.html`: o Django carrega o próximo template com esse nome na ordem de busca, que é o original. Basta redefinir o `{% block %}` desejado (o `base.html` já tem `extra_head`, `content`, `sidebar_*` etc.).
2. **Criar o bloco que falta.** Se não houver bloco no lugar certo, acrescentar no template original um bloco vazio, `{% block shelfaware_xxx %}{% endblock %}`. É uma alteração de uma linha, que raramente conflita.
3. **Copiar o template inteiro.** Não usar (ver a regra acima). Registrado aqui só para documentar o risco: A cópia não gera conflito quando o original muda, ela simplesmente fica desatualizada sem aviso. Anote no topo da cópia de qual versão ela veio (`{# shelfaware: copiado da v0.26.3 #}`) e registre na tabela de pontos de contato.

## Quando for inevitável alterar o Yamtrack

- Mantenha a alteração mínima e marque com um comentário: `# shelfaware: motivo` (Python) ou `{# shelfaware: motivo #}` (templates).
- Registre na tabela abaixo.
- Faça um commit separado para essas alterações ("cola"), sem misturar com a funcionalidade.
- Se a mudança for útil para qualquer usuário do Yamtrack (correção de bug, melhoria genérica), abra um PR no Yamtrack a partir do `dev`. Se for aceito, ela volta numa versão futura e deixa de ser diferença.

Para ver todos os arquivos do Yamtrack que o fork alterou (a "superfície de conflito"):

```bash
git diff release...main --stat -- . ':!src/shelfaware' ':!src/config/*shelfaware*' ':!docs/shelfaware'
```

A lista deve bater com a tabela abaixo e continuar curta.

### Pontos de contato

| Arquivo | Alteração | Motivo |
| --- | --- | --- |
| `README.md` | Seção do Shelfaware no topo | Identificar o fork e dar créditos |
| `.gitignore` | `/db/` e `docker-compose.override.yml` | Dados e configuração locais |
| `NOTICE.md`, `.env.example` | Arquivos novos | Créditos e modelo de variáveis de ambiente |

Nada do código do Yamtrack (`src/app`, `src/users` etc.) é alterado pelo esqueleto atual.

## Validação

O esqueleto em `src/shelfaware/` é um "canário": cada ponto de extensão acima tem um teste em `src/shelfaware/tests/test_canary.py` (modelo ligado ao Yamtrack, signal, URL nova, URL sobreposta, override de template). Em 2026-12-22 ele foi validado:

- Suíte completa do Yamtrack com os settings do fork: 737 testes passando e 1 falha (`test_hardcover_book`), que depende da API real do Hardcover e falha igual sem o fork. Os testes de integração com navegador (Playwright) não foram incluídos.
- Ensaio de sincronização: mesclar o `upstream/dev` (106 commits e 7 migrations novas à frente da v0.26.3) no esqueleto, em branch descartável, gerou **um** conflito, no `.gitignore`. `makemigrations --check` não detectou mudanças, o plano de migrations aplicou as do Yamtrack antes da do fork e os testes do canário continuaram passando.

## Ao mesclar uma versão nova do Yamtrack

1. Resolver os conflitos (devem aparecer só nos pontos de contato).
2. Conferir os templates copiados: `git diff <versão anterior> <versão nova> -- src/templates/<arquivo>` mostra o que mudou no original.
3. Rodar a suíte inteira: `pytest --ds=config.test_settings_shelfaware`.
4. Conferir se as migrations do app próprio ainda aplicam sobre as novas do Yamtrack: `python manage.py migrate --plan`.

## Desenvolvimento diário

Para desenvolver, **não é preciso reconstruir a imagem a cada mudança**. O script [scripts/dev.sh](../../scripts/dev.sh) roda o app direto na máquina, com recarga automática:

```bash
./scripts/dev.sh        # http://127.0.0.1:8100, Ctrl+C encerra tudo
```

| O que muda | O que acontece |
| --- | --- |
| Arquivo Python (views, models, signals) | O `runserver` recarrega sozinho em 1 ou 2 segundos |
| Template ou override | Vale na próxima requisição (com `DEBUG=True` os templates não ficam em cache) |
| Task do Celery | Precisa reiniciar o script, o worker não recarrega |
| Model novo ou alterado | `uv run python src/manage.py makemigrations shelfaware`; o `migrate` roda ao reiniciar o script |
| Classe nova de CSS (Tailwind) | O script recompila sozinho se o CLI estiver instalado (`npm install -g tailwindcss @tailwindcss/cli`) |

O ambiente de desenvolvimento é **isolado da instância em uso**: banco próprio (`src/db/db.sqlite3`, vazio no início: crie uma conta pela tela de cadastro), Redis próprio (container `shelfaware-dev-redis`, porta 6380) e porta própria (8100). O isolamento do Redis importa: se o worker de desenvolvimento usasse o Redis da instância, ele poderia consumir tarefas dela. Para testar com dados reais, copie um backup do banco para `src/db/db.sqlite3` com o app parado (nunca aponte o dev para o `db/` da instância).

Fluxo sugerido para cada funcionalidade:

1. `./scripts/dev.sh` e programar vendo o resultado no navegador.
2. `uv run pytest src/shelfaware --ds=config.test_settings_shelfaware` (rápido, sem Redis nem rede).
3. Antes de mesclar, `./scripts/build-image.sh` e `docker compose up -d`, para confirmar que funciona na imagem real.

## Imagem Docker

A imagem publicada do Yamtrack (`ghcr.io/fuzzygrim/yamtrack`) não contém nada do fork. Para rodar o código próprio, a imagem é construída a partir do `main`, sem editar o `Dockerfile` do Yamtrack:

```bash
DOCKER_BUILD_NETWORK=host ./scripts/build-image.sh   # gera shelfaware:local
```

O script faz duas etapas: constrói a imagem base com o `Dockerfile` do Yamtrack (`yamtrack-base:local`) e depois aplica o [Dockerfile.shelfaware](../../Dockerfile.shelfaware), uma camada fina que define `DJANGO_SETTINGS_MODULE=config.settings_shelfaware` e refaz o `collectstatic`. O entrypoint, o gunicorn e o celery respeitam essa variável (usam `setdefault`), então o `migrate` do container já aplica as migrations do fork. O `DOCKER_BUILD_NETWORK=host` só é necessário se o build não resolver DNS (VPN/NAT do Docker), como acontece na máquina de desenvolvimento.

Para usar a imagem no `docker-compose.override.yml` local, acrescente ao serviço `yamtrack`:

```yaml
    image: shelfaware:local
```

Depois de qualquer mudança no código, rode o script de novo e `docker compose up -d`.

Validado em 2026-12-22: imagem construída a partir do `main`, container saudável (`/health/`), migration do fork aplicada pelo entrypoint e páginas do canário respondendo (`/shelfaware/ping/`, cabeçalho `X-Shelfaware` na home, comentário do override no HTML). O teste rodou em rede, Redis e banco descartáveis, sem tocar na instância de uso.
