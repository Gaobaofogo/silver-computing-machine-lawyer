"""Migração 0012 — tabela `oabs_suplementares` (spec publicacoes-djen)."""
import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
import sqlalchemy as sa
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine, select

from apps.api.src.infra import database
from apps.api.src.models.auth import OabSuplementar, Role, User

_ARQUIVO = (Path(__file__).resolve().parents[1] / "alembic" / "versions"
            / "0012_oabs_suplementares.py")
_TABELA = "oabs_suplementares"


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0012", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def engine():
    """Banco anterior à revisão, com um User."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine, tables=[SQLModel.metadata.tables["users"]])
    with Session(engine) as s:
        s.add(User(login="ana", nome="Ana Teste", role=Role.ADVOGADO, senha_hash="x" * 60))
        s.commit()
    return engine


def _run(engine, passo):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(), passo)()


def _esquema(engine) -> tuple:
    i = sa.inspect(engine)
    return (
        {c["name"]: (str(c["type"]), c["nullable"]) for c in i.get_columns(_TABELA)},
        {(x["name"], tuple(x["column_names"])) for x in i.get_indexes(_TABELA)},
        {(u["name"], tuple(u["column_names"])) for u in i.get_unique_constraints(_TABELA)},
        {(tuple(f["constrained_columns"]), f["referred_table"], f["options"].get("ondelete"))
         for f in i.get_foreign_keys(_TABELA)},
    )


def _oab(engine) -> OabSuplementar:
    with Session(engine) as s:
        return OabSuplementar(user_id=s.exec(select(User.user_id)).one(), numero="678", uf="RN")


def test_revisao_0012_segue_a_0011():
    assert (_migracao().revision, _migracao().down_revision) == ("0012", "0011")


def test_upgrade_cria_a_tabela_igual_a_do_modelo(engine):
    dos_modelos = create_engine("sqlite://")
    SQLModel.metadata.create_all(dos_modelos)

    _run(engine, "upgrade")

    assert _esquema(engine) == _esquema(dos_modelos)


def test_a_mesma_oab_uma_vez_por_usuario(engine):
    _run(engine, "upgrade")
    with Session(engine) as s:
        s.add(_oab(engine))
        s.commit()
        s.add(_oab(engine))
        with pytest.raises(IntegrityError):
            s.commit()


def test_segunda_execucao_mantem_os_dados_e_downgrade_remove_so_a_tabela(engine):
    _run(engine, "upgrade")
    with Session(engine) as s:
        s.add(_oab(engine))
        s.commit()

    _run(engine, "upgrade")
    with Session(engine) as s:
        assert len(s.exec(select(OabSuplementar)).all()) == 1

    _run(engine, "downgrade")
    _run(engine, "downgrade")
    assert _TABELA not in sa.inspect(engine).get_table_names()
    with Session(engine) as s:
        assert len(s.exec(select(User)).all()) == 1


def test_init_db_e_drop_db_incluem_a_tabela(_isolated_db):
    assert _TABELA in sa.inspect(_isolated_db).get_table_names()

    database.drop_db()

    assert _TABELA not in sa.inspect(_isolated_db).get_table_names()
