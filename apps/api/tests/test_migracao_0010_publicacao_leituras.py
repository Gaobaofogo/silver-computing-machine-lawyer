"""Migração 0010 — tabela `publicacao_leituras` (spec publicacoes-djen)."""
import importlib.util
from datetime import date
from pathlib import Path
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
import sqlalchemy as sa
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine, select

from apps.api.src.infra import database
from apps.api.src.models.publicacao import Publicacao, PublicacaoLeitura

_ARQUIVO = (Path(__file__).resolve().parents[1] / "alembic" / "versions"
            / "0010_publicacao_leituras.py")
_TABELA = "publicacao_leituras"


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0010", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def engine():
    """Banco anterior à revisão, com uma Publicação."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine, tables=[
        SQLModel.metadata.tables[t] for t in ("processos", "publicacoes")])
    with Session(engine) as s:
        s.add(Publicacao(processo_id=uuid4(), djen_id=1, texto_original="a", texto="a",
                         data_disponibilizacao=date(2026, 12, 28)))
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


def _leitura(engine) -> PublicacaoLeitura:
    with Session(engine) as s:
        return PublicacaoLeitura(publicacao_id=s.exec(select(Publicacao.publicacao_id)).one(),
                                 user_id=uuid4())


def test_revisao_0010_segue_a_0009():
    assert (_migracao().revision, _migracao().down_revision) == ("0010", "0009")


def test_upgrade_cria_a_tabela_igual_a_do_modelo(engine):
    dos_modelos = create_engine("sqlite://")
    SQLModel.metadata.create_all(dos_modelos)

    _run(engine, "upgrade")

    assert _esquema(engine) == _esquema(dos_modelos)


def test_uma_leitura_por_publicacao_e_usuario(engine):
    _run(engine, "upgrade")
    leitura = _leitura(engine)
    repetida = PublicacaoLeitura(publicacao_id=leitura.publicacao_id, user_id=leitura.user_id)
    with Session(engine) as s:
        s.add(leitura)
        s.commit()
        s.add(repetida)
        with pytest.raises(IntegrityError):
            s.commit()


def test_segunda_execucao_mantem_os_dados_e_downgrade_remove_so_a_tabela(engine):
    _run(engine, "upgrade")
    with Session(engine) as s:
        s.add(_leitura(engine))
        s.commit()

    _run(engine, "upgrade")
    with Session(engine) as s:
        assert len(s.exec(select(PublicacaoLeitura)).all()) == 1

    _run(engine, "downgrade")
    _run(engine, "downgrade")
    assert _TABELA not in sa.inspect(engine).get_table_names()
    with Session(engine) as s:
        assert len(s.exec(select(Publicacao)).all()) == 1


def test_init_db_e_drop_db_incluem_a_tabela(_isolated_db):
    assert _TABELA in sa.inspect(_isolated_db).get_table_names()

    database.drop_db()

    assert _TABELA not in sa.inspect(_isolated_db).get_table_names()
