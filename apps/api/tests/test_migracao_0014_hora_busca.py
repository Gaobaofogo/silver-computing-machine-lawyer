"""Migração 0014 — coluna `users.hora_busca` (spec hora-da-busca-djen)."""
from datetime import time
import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
import sqlalchemy as sa
from sqlmodel import SQLModel, create_engine

from apps.api.src.models import auth  # noqa: F401 — registra `users` no metadata

_POSTERIORES = {"hora_busca_desde", "hora_busca_anterior_em", "hora_busca_penultima_em"}  # da 0015
_ARQUIVO = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0014_hora_busca.py"


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0014", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _run(engine, passo):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(), passo)()


def _colunas(engine) -> dict:
    return {c["name"]: (str(c["type"]), c["nullable"]) for c in sa.inspect(engine).get_columns("users")}


def _users(engine, colunas: str) -> list[tuple]:
    with engine.connect() as conn:
        return [tuple(linha) for linha in conn.execute(sa.text(f"SELECT {colunas} FROM users"))]


@pytest.fixture
def engine():
    """Banco anterior à revisão, com um User."""
    engine = create_engine("sqlite://")
    users = SQLModel.metadata.tables["users"]
    antiga = sa.Table("users", sa.MetaData(), *(
        sa.Column(c.name, c.type, primary_key=c.primary_key, nullable=c.nullable)
        for c in users.columns if c.name not in {"hora_busca", *_POSTERIORES}))
    antiga.create(engine)
    with engine.begin() as conn:
        conn.execute(sa.text(
            "INSERT INTO users (user_id, login, nome, role, senha_hash, ativo, created_at, updated_at)"
            " VALUES ('u1', 'ana', 'Ana Teste', 'ADVOGADO', 'x', 1, '2026-12-01', '2026-12-01')"))
    return engine


def test_revisao_0014_segue_a_0013():
    assert (_migracao().revision, _migracao().down_revision) == ("0014", "0013")


def test_upgrade_cria_a_coluna_do_modelo_e_deixa_quem_existe_sem_hora(engine):
    dos_modelos = create_engine("sqlite://")
    SQLModel.metadata.tables["users"].create(dos_modelos)

    _run(engine, "upgrade")

    assert _colunas(engine) == {
        nome: coluna for nome, coluna in _colunas(dos_modelos).items() if nome not in _POSTERIORES}
    assert _users(engine, "login, hora_busca") == [("ana", None)]


def test_segunda_execucao_mantem_a_hora_e_downgrade_remove_so_a_coluna(engine):
    antes = _colunas(engine)
    _run(engine, "upgrade")
    with engine.begin() as conn:
        conn.execute(sa.text("UPDATE users SET hora_busca = :h").bindparams(
            sa.bindparam("h", time(23, 50), sa.Time())))

    _run(engine, "upgrade")
    assert _users(engine, "hora_busca") == [("23:50:00.000000",)]

    _run(engine, "downgrade")
    _run(engine, "downgrade")
    assert _colunas(engine) == antes
    assert _users(engine, "login, nome") == [("ana", "Ana Teste")]
