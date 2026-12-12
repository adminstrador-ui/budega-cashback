"""Configuração do Budega Cashback (Django)."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

(BASE_DIR / "dados").mkdir(exist_ok=True)


def _secret_key():
    """Usa SECRET_KEY do ambiente; senão cria uma chave aleatória guardada em dados/chave-secreta.txt."""
    if os.environ.get("SECRET_KEY"):
        return os.environ["SECRET_KEY"]
    f = BASE_DIR / "dados" / "chave-secreta.txt"
    if not f.exists():
        import secrets
        f.write_text(secrets.token_urlsafe(50))
    return f.read_text().strip()


SECRET_KEY = _secret_key()
DEBUG = os.environ.get("DEBUG", "1") == "1"
ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "*").split(",")
CSRF_TRUSTED_ORIGINS = [o for o in os.environ.get("CSRF_TRUSTED_ORIGINS", "").split(",") if o]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.humanize",
    "cashback",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "budega.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "OPTIONS": {
            # Em DEBUG os templates são lidos do disco a cada página: editou o HTML, é só recarregar o navegador.
            "loaders": (["django.template.loaders.filesystem.Loader", "django.template.loaders.app_directories.Loader"]
                        if DEBUG else
                        [("django.template.loaders.cached.Loader", ["django.template.loaders.filesystem.Loader",
                                                                     "django.template.loaders.app_directories.Loader"])]),
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]
WSGI_APPLICATION = "budega.wsgi.application"

# Banco: SQLite num arquivo (zero instalação). Para produção, defina DATABASE_URL do PostgreSQL.
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "dados" / "cashback.sqlite3"}}
_pg = os.environ.get("DATABASE_URL", "")
if _pg.startswith("postgres"):
    from urllib.parse import urlparse

    u = urlparse(_pg)
    DATABASES["default"] = {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": u.path.lstrip("/"), "USER": u.username, "PASSWORD": u.password,
        "HOST": u.hostname, "PORT": u.port or 5432,
    }

AUTH_PASSWORD_VALIDATORS = []
LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATICFILES_DIRS = [BASE_DIR / "static"]
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

LOGIN_URL = "painel:login"
LOGIN_REDIRECT_URL = "painel:dashboard"

# Envio do código de login do cliente: "console" mostra o código na tela (demonstração)
OTP_PROVIDER = os.environ.get("OTP_PROVIDER", "console")
