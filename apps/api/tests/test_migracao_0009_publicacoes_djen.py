"""Migração 0009 — tabelas `publicacoes` e `buscas_djen` (spec publicacoes-djen)."""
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
from apps.api.src.models.processo import Area, Processo, Rito
from apps.api.src.models.publicacao import Publicacao

_ARQUIVO = (Path(__file__).resolve().parents[1] / "alembic" / "versions"
            / "0009_publicacoes_djen.py")
_TABELAS = {"publicacoes", "buscas_djen"}


def _migracao(arquivo=_ARQUIVO):
    spec = importlib.util.spec_from_file_location(arquivo.stem, arquivo)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def engine():
    """Banco anterior à revisão, com um Processo."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine, tables=[SQLModel.metadata.tables["processos"]])
    with Session(engine) as s:
        s.add(Processo(id_cliente=uuid4(), id_reclamado=uuid4(), id_escritorio=uuid4(),
                       id_area=Area.CIVEL, id_rito=Rito.ORDINARIO))
        s.commit()
    return engine


def _run(engine, passo, arquivo=_ARQUIVO):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(arquivo), passo)()


def _esquema(engine) -> dict:
    inspector = sa.inspect(engine)
    return {tabela: {
        "colunas": {c["name"]: (str(c["type"]), c["nullable"]) for c in inspector.get_columns(tabela)},
        "indices": {(i["name"], tuple(i["column_names"])) for i in inspector.get_indexes(tabela)},
        "unicas": {(u["name"], tuple(u["column_names"]))
                   for u in inspector.get_unique_constraints(tabela)},
        "fks": {(tuple(f["constrained_columns"]), f["referred_table"], f["options"].get("ondelete"))
                for f in inspector.get_foreign_keys(tabela)},
    } for tabela in _TABELAS}


def test_revisao_0009_segue_a_0008():
    assert (_migracao().revision, _migracao().down_revision) == ("0009", "0008")


def test_upgrade_cria_as_tabelas_iguais_as_dos_modelos(engine):
    dos_modelos = create_engine("sqlite://")
    SQLModel.metadata.create_all(dos_modelos)

    _run(engine, "upgrade")
    _run(engine, "upgrade", _ARQUIVO.with_name("0013_busca_user_id.py"))  # traz `user_id`

    assert _esquema(engine) == _esquema(dos_modelos)


def test_upgrade_repoe_indice_que_falta(engine):
    _run(engine, "upgrade")
    completo = _esquema(engine)
    with engine.begin() as conn:
        conn.execute(sa.text("DROP INDEX ix_publicacoes_tratada_em"))

    _run(engine, "upgrade")

    assert _esquema(engine) == completo


def _publicacao(processo_id, djen_id=1):
    return Publicacao(processo_id=processo_id, djen_id=djen_id, texto_original="a", texto="a",
                      data_disponibilizacao=date(2026, 12, 28))


def test_processo_e_id_do_djen_sao_unicos_juntos(engine):
    _run(engine, "upgrade")
    with Session(engine) as s:
        processo_id = s.exec(select(Processo.processo_id)).one()
        s.add_all([_publicacao(processo_id), _publicacao(processo_id, 2), _publicacao(uuid4())])
        s.commit()
        s.add(_publicacao(processo_id))
        with pytest.raises(IntegrityError):
            s.commit()


def test_segunda_execucao_mantem_os_dados_e_downgrade_remove_so_as_tabelas(engine):
    _run(engine, "upgrade")
    with Session(engine) as s:
        s.add(_publicacao(s.exec(select(Processo.processo_id)).one()))
        s.commit()

    _run(engine, "upgrade")
    with Session(engine) as s:
        assert len(s.exec(select(Publicacao)).all()) == 1

    _run(engine, "downgrade")
    _run(engine, "downgrade")
    assert _TABELAS.isdisjoint(sa.inspect(engine).get_table_names())
    with Session(engine) as s:
        assert len(s.exec(select(Processo)).all()) == 1


def test_init_db_e_drop_db_incluem_as_tabelas(_isolated_db):
    assert _TABELAS <= set(sa.inspect(_isolated_db).get_table_names())

    database.drop_db()

    assert _TABELAS.isdisjoint(sa.inspect(_isolated_db).get_table_names())
