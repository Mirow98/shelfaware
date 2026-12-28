from .settings import *  # noqa: F403

INSTALLED_APPS += ["shelfaware"]  # noqa: F405

# Own templates take precedence over src/templates (Yamtrack's).
TEMPLATES[0]["DIRS"] = [  # noqa: F405
    BASE_DIR / "shelfaware" / "templates_override",  # noqa: F405
    *TEMPLATES[0]["DIRS"],  # noqa: F405
]

# Own URLs are tried before Yamtrack's, without editing config/urls.py.
ROOT_URLCONF = "config.urls_shelfaware"

# --- API para o front novo (frontend/) ------------------------------------
INSTALLED_APPS += [  # noqa: F405
    "rest_framework",
    "drf_spectacular",
    "allauth.headless",
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        # Navegador (front servido em /app/): cookie de sessão + CSRF.
        "rest_framework.authentication.SessionAuthentication",
        # App desktop futuro: token de sessão do allauth headless (X-Session-Token).
        "allauth.headless.contrib.rest_framework.authentication.XSessionTokenAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Shelfaware API",
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SCHEMA_PATH_PREFIX": "/api/shelfaware/v[0-9]+",
    # Sem nome próprio, escolhas repetidas ganham um sufixo que não diz nada.
    "ENUM_NAME_OVERRIDES": {
        "DateOrderEnum": "shelfaware.api.sync.DATE_ORDERS",
        "MediaTypeEnum": "shelfaware.library.LIBRARY_TYPES",
        "SuggestedMediaEnum": "shelfaware.discover.MEDIA",
        "SuggestionBaseEnum": "shelfaware.api.serializers.SHELF_BASES",
        "KindEnum": "shelfaware.api.serializers.EXTRA_KINDS",
        "StateEnum": "shelfaware.api.serializers.STEP_STATES",
        "ServiceStateEnum": "shelfaware.api.link.SERVICE_STATES",
        "ViewingKindEnum": "shelfaware.api.link.VIEWING_KINDS",
        "SteamProblemEnum": "shelfaware.api.steam.PROBLEMS",
        "SteamRefusalEnum": "shelfaware.api.steam.REFUSALS",
        "ImportServiceEnum": "shelfaware.api.imports.IMPORT_SERVICES",
        "LoginServiceEnum": "shelfaware.api.imports.LOGIN_SERVICES",
        "ImportFrequencyEnum": "shelfaware.api.imports.WHEN",
        "StatusEnum": "shelfaware.states.SHOWN",
        "SongStatusEnum": "shelfaware.music.records.STATUSES",
        "AlbumKindEnum": "shelfaware.api.music.ALBUM_KINDS",
        "ListedMediaEnum": "shelfaware.api.lists.LISTED_TYPES",
        "ListFrontEnum": "shelfaware.api.lists.FRONTS",
    },
}

# As páginas de login do Yamtrack continuam funcionando ao lado da API headless.
HEADLESS_ONLY = False

# Cores das lombadas (shelfaware/covers.py): capas novas ou trocadas.
# Durações (shelfaware/durations.py): o que foi visto ou jogado e ainda não tem.
# Importações de streaming (shelfaware/streaming/): retoma as que pararam.
# Sugestões (shelfaware/discover_fill.py): o que o Descobrir mostra.
# Steam (shelfaware/steam.py): cada conta uma vez por dia, ou quando pedem.
# IMDb (shelfaware/imdb.py): as notas do arquivo que ele publica.
CELERY_BEAT_SCHEDULE = {
    **CELERY_BEAT_SCHEDULE,  # noqa: F405
    "shelfaware_cover_colors": {
        "task": "Compute cover colors",
        "schedule": 60 * 5,
    },
    "shelfaware_durations": {
        "task": "Fetch durations",
        "schedule": 60 * 5,
    },
    # Só baixa quando o arquivo guardado tem um dia.
    "shelfaware_imdb": {
        "task": "Fetch IMDb scores",
        "schedule": 60 * 60,
    },
    "shelfaware_suggestions": {
        "task": "Fill suggestions",
        "schedule": 60 * 5,
    },
    "shelfaware_title_statuses": {
        "task": "Tidy title statuses",
        "schedule": 60 * 5,
    },
    "shelfaware_streaming": {
        "task": "Resume streaming imports",
        "schedule": 60 * 5,
    },
    "shelfaware_steam": {
        "task": "Update Steam",
        "schedule": 60 * 5,
    },
}
