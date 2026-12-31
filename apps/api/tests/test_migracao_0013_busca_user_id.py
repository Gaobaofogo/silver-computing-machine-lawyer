"""Migração 0013 — `buscas_djen.user_id` (spec hora-da-busca-djen)."""
import importlib.util
from pathlib import Path
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
import sqlalchemy as sa
from sqlmodel import Session, SQLModel, create_engine, select

from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, TipoBusca

_ARQUIVO = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0013_busca_user_id.py"
_TABELA = "buscas_djen"
_ANTIGA = uuid4()


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0013", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def engine():
    """Banco anterior à revisão, com uma busca pedida por um Escritório."""
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.exec_driver_sql(f"""
            CREATE TABLE {_TABELA} (
                busca_id CHAR(32) NOT NULL PRIMARY KEY, tipo VARCHAR(20) NOT NULL,
                alvo VARCHAR(40) NOT NULL, processo_id CHAR(32), origem VARCHAR(20) NOT NULL,
                escritorio_id CHAR(32), status VARCHAR(20) NOT NULL, tentativas INTEGER NOT NULL,
                proxima_tentativa_em DATETIME NOT NULL, erro VARCHAR(200),
                created_at DATETIME NOT NULL, iniciada_em DATETIME, terminada_em DATETIME)""")
        for coluna in ("alvo", "processo_id", "escritorio_id", "status", "proxima_tentativa_em"):
            conn.exec_driver_sql(f"CREATE INDEX ix_{_TABELA}_{coluna} ON {_TABELA} ({coluna})")
        conn.exec_driver_sql(
            f"INSERT INTO {_TABELA} VALUES (?, 'oab', '1/CE', NULL, 'buscar_agora', ?, 'pendente', 0,"
            " '2026-12-28 10:00:00', NULL, '2026-12-28 10:00:00', NULL, NULL)",
            (_ANTIGA.hex, uuid4().hex))
    return engine


def _run(engine, passo):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(), passo)()


def _esquema(engine) -> tuple:
    i = sa.inspect(engine)
    return (
        {c["name"]: (str(c["type"]), c["nullable"]) for c in i.get_columns(_TABELA)},
        {(x["name"], tuple(x["column_names"])) for x in i.get_indexes(_TABELA)},
    )


def test_revisao_0013_segue_a_0012():
    assert (_migracao().revision, _migracao().down_revision) == ("0013", "0012")


def test_upgrade_deixa_a_tabela_igual_a_do_modelo_e_a_busca_antiga_sem_autor(engine):
    dos_modelos = create_engine("sqlite://")
    SQLModel.metadata.create_all(dos_modelos)

    _run(engine, "upgrade")

    assert _esquema(engine) == _esquema(dos_modelos)
    with Session(engine) as s:
        [busca] = s.exec(select(BuscaDjen)).all()
        assert (busca.busca_id, busca.origem, busca.user_id) == (_ANTIGA, OrigemBusca.BUSCAR_AGORA, None)


def test_segunda_execucao_mantem_os_dados_e_downgrade_remove_so_a_coluna(engine):
    antes = _esquema(engine)
    ana = uuid4()
    _run(engine, "upgrade")
    with Session(engine) as s:
        s.add(BuscaDjen(tipo=TipoBusca.OAB, alvo="2/CE", origem=OrigemBusca.BUSCAR_AGORA, user_id=ana))
        s.commit()

    _run(engine, "upgrade")
    with Session(engine) as s:
        assert set(s.exec(select(BuscaDjen.user_id)).all()) == {None, ana}

    _run(engine, "downgrade")
    _run(engine, "downgrade")
    assert _esquema(engine) == antes
    with engine.connect() as conn:
        assert conn.exec_driver_sql(f"SELECT count(*) FROM {_TABELA}").scalar() == 2


def test_banco_criado_pelos_modelos_aceita_upgrade_e_downgrade():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    antes = _esquema(engine)

    _run(engine, "upgrade")
    assert _esquema(engine) == antes

    _run(engine, "downgrade")
    assert "user_id" not in _esquema(engine)[0]
