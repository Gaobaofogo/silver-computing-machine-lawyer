"""Alembic env — SQLModel metadata (ADR-0009: primeira migração do projeto)."""
import os
import sys
from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from apps.api.src.models.auth import OabSuplementar, User  # noqa: E402
from apps.api.src.models.audit import LogsAcesso  # noqa: E402
from apps.api.src.models.cliente import Cliente  # noqa: E402
from apps.api.src.models.escritorio import Escritorio  # noqa: E402
from apps.api.src.models.processo import MovimentoProcessual, Processo  # noqa: E402
from apps.api.src.models.publicacao import BuscaDjen, Publicacao, PublicacaoLeitura  # noqa: E402
from apps.api.src.models.reclamado import Reclamado  # noqa: E402
from apps.api.src.models.vinculo import VinculoEscritorio  # noqa: E402
from sqlmodel import SQLModel  # noqa: E402

# Imports acima registram todas as tabelas no SQLModel.metadata

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = SQLModel.metadata

database_url = os.getenv("DATABASE_URL", "sqlite://")
config.set_main_option("sqlalchemy.url", database_url)


def run_migrations_offline():
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url, target_metadata=target_metadata, literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online():
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
