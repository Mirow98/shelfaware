from .settings import *  # noqa: F403

INSTALLED_APPS += ["shelfaware"]  # noqa: F405

# Own templates take precedence over src/templates (Yamtrack's).
TEMPLATES[0]["DIRS"] = [  # noqa: F405
    BASE_DIR / "shelfaware" / "templates_override",  # noqa: F405
    *TEMPLATES[0]["DIRS"],  # noqa: F405
]

# Own URLs are tried before Yamtrack's, without editing config/urls.py.
ROOT_URLCONF = "config.urls_shelfaware"
