"""Migração 0018 — `processos.numero_processo` opcional e `logs_acesso.op` com 32 caracteres,
nos bancos criados antes de os modelos mudarem."""
import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
import sqlalchemy as sa
from sqlmodel import SQLModel, create_engine

from apps.api.src.models import audit, processo  # noqa: F401 — registram as tabelas no metadata

_ARQUIVO = (Path(__file__).resolve().parents[1]
            / "alembic" / "versions" / "0018_alinha_colunas_antigas.py")
_TABELAS = ("processos", "logs_acesso")


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0018", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _run(engine, passo):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(), passo)()


def _esquema(engine) -> dict:
    inspetor = sa.inspect(engine)
    return {tabela: ({c["name"]: (str(c["type"]), c["nullable"]) for c in inspetor.get_columns(tabela)},
                     sorted(i["name"] for i in inspetor.get_indexes(tabela)))
            for tabela in _TABELAS}


def _linhas(engine) -> list[tuple]:
    with engine.connect() as conn:
        return [tuple(linha) for linha in conn.execute(sa.text(
            "SELECT p.numero_processo, l.op FROM processos p, logs_acesso l"))]


@pytest.fixture
def engine():
    """Banco antigo, com um Processo e um registro de acesso."""
    engine = create_engine("sqlite://")
    metadata = sa.MetaData()
    for nome in _TABELAS:
        SQLModel.metadata.tables[nome].to_metadata(metadata)
    metadata.tables["processos"].c.numero_processo.type = sa.String(30)
    metadata.tables["processos"].c.numero_processo.nullable = False
    metadata.tables["logs_acesso"].c.op.type = sa.String(10)
    metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(sa.text(
            "INSERT INTO processos (processo_id, id_cliente, id_escritorio, id_reclamado, numero_processo,"
            " valor_causa, id_area, id_rito, status, created_at, updated_at) VALUES ('p1', 'c1', 'e1', 'r1',"
            " '0000001-00.2026.5.07.0001', 0, 'x', 'x', 'x', '2026-12-01', '2026-12-01')"))
        conn.execute(sa.text(
            "INSERT INTO logs_acesso (log_id, ts, op, path) VALUES ('l1', '2026-12-01', 'GET', '/processos')"))
    return engine


def test_revisao_0018_segue_a_0017():
    assert (_migracao().revision, _migracao().down_revision) == ("0018", "0017")


def test_upgrade_so_muda_as_duas_colunas_e_guarda_os_dados(engine):
    esperado = _esquema(engine)
    esperado["processos"][0]["numero_processo"] = ("VARCHAR(30)", True)
    esperado["logs_acesso"][0]["op"] = ("VARCHAR(32)", False)

    _run(engine, "upgrade")
    assert _esquema(engine) == esperado
    assert _linhas(engine) == [("0000001-00.2026.5.07.0001", "GET")]

    _run(engine, "upgrade")
    assert _esquema(engine) == esperado


def test_banco_criado_do_zero_fica_como_esta():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    antes = _esquema(engine)

    _run(engine, "upgrade")

    assert _esquema(engine) == antes


def test_downgrade_aceita_processo_sem_numero(engine):
    _run(engine, "upgrade")
    with engine.begin() as conn:
        conn.execute(sa.text("UPDATE processos SET numero_processo = NULL"))
    depois = _esquema(engine)

    _run(engine, "downgrade")

    assert _esquema(engine) == depois
    assert _linhas(engine) == [(None, "GET")]
