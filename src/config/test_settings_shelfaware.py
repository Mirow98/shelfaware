from .settings_shelfaware import *  # noqa: F403
from .test_settings import (  # noqa: F401
    CACHES,
    CELERY_TASK_ALWAYS_EAGER,
    STEAM_API_KEY,
    TESTING,
)

# Os testes não leem as notas do IMDb que houver na máquina.
SHELFAWARE_IMDB_FILE = "/nonexistent/imdb_ratings.sqlite3"
