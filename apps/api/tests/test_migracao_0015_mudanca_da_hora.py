"""Migração 0015 — as três colunas da mudança de hora em `users` (spec hora-da-busca-djen)."""
import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
import sqlalchemy as sa
from sqlmodel import SQLModel, create_engine

from apps.api.src.models import auth  # noqa: F401 — registra `users` no metadata

_NOVAS = ("hora_busca_desde", "hora_busca_anterior_em", "hora_busca_penultima_em")
_ARQUIVO = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0015_mudanca_da_hora.py"


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0015", _ARQUIVO)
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
    """Banco anterior à revisão, com um User que já escolheu a hora."""
    engine = create_engine("sqlite://")
    users = SQLModel.metadata.tables["users"]
    antiga = sa.Table("users", sa.MetaData(), *(
        sa.Column(c.name, c.type, primary_key=c.primary_key, nullable=c.nullable)
        for c in users.columns if c.name not in _NOVAS))
    antiga.create(engine)
    with engine.begin() as conn:
        conn.execute(sa.text(
            "INSERT INTO users (user_id, login, nome, role, senha_hash, ativo, hora_busca, created_at, updated_at)"
            " VALUES ('u1', 'ana', 'Ana Teste', 'ADVOGADO', 'x', 1, '14:00:00.000000', '2026-12-01', '2026-12-01')"))
    return engine


def test_revisao_0015_segue_a_0014():
    assert (_migracao().revision, _migracao().down_revision) == ("0015", "0014")


def test_upgrade_deixa_a_tabela_igual_a_do_modelo_e_quem_existe_sem_mudanca(engine):
    dos_modelos = create_engine("sqlite://")
    SQLModel.metadata.tables["users"].create(dos_modelos)

    _run(engine, "upgrade")

    assert _colunas(engine) == _colunas(dos_modelos)
    assert _users(engine, f"login, hora_busca, {', '.join(_NOVAS)}") == [
        ("ana", "14:00:00.000000", None, None, None)]


def test_segunda_execucao_mantem_a_mudanca_e_downgrade_remove_so_as_colunas(engine):
    antes = _colunas(engine)
    _run(engine, "upgrade")
    with engine.begin() as conn:
        conn.execute(sa.text("UPDATE users SET hora_busca_desde = '2026-12-29 17:00:00'"))

    _run(engine, "upgrade")
    assert _users(engine, "hora_busca_desde") == [("2026-12-29 17:00:00",)]

    _run(engine, "downgrade")
    _run(engine, "downgrade")
    assert _colunas(engine) == antes
    assert _users(engine, "login, hora_busca") == [("ana", "14:00:00.000000")]
