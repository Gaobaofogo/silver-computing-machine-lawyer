"""Migração 0011 — `movimentos_processuais.publicacao_id` (spec publicacoes-djen)."""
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

from apps.api.src.models.processo import MovimentoProcessual
from apps.api.src.models.publicacao import Publicacao

_ARQUIVO = (Path(__file__).resolve().parents[1] / "alembic" / "versions"
            / "0011_movimento_publicacao.py")
_TABELA = "movimentos_processuais"
_DIGITADA, _PUBLICACAO = uuid4(), uuid4()


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0011", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def engine():
    """Banco anterior à revisão, com uma Publicação e uma Movimentação digitada."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine, tables=[
        SQLModel.metadata.tables[t] for t in ("processos", "publicacoes")])
    with engine.begin() as conn:
        conn.exec_driver_sql(f"""
            CREATE TABLE {_TABELA} (
                movimento_id CHAR(32) NOT NULL PRIMARY KEY, processo_id CHAR(32) NOT NULL,
                data_movimento DATE NOT NULL, tipo VARCHAR(50) NOT NULL, descricao VARCHAR(2000),
                status_anterior VARCHAR(12), status_novo VARCHAR(12),
                created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)""")
        conn.exec_driver_sql(
            f"CREATE INDEX ix_movimentos_processuais_processo_id ON {_TABELA} (processo_id)")
        conn.exec_driver_sql(
            f"INSERT INTO {_TABELA} VALUES (?, ?, '2026-12-01', 'Petição', 'Digitada', NULL,"
            " 'ARQUIVADO', '2026-12-01 10:00:00', '2026-12-01 10:00:00')",
            (_DIGITADA.hex, uuid4().hex))
    with Session(engine) as s:
        s.add(Publicacao(publicacao_id=_PUBLICACAO, processo_id=uuid4(), djen_id=1,
                         texto_original="a", texto="a", data_disponibilizacao=date(2026, 12, 28)))
        s.commit()
    return engine


def _run(engine, passo):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(), passo)()


def _esquema(engine) -> tuple:
    i = sa.inspect(engine)
    return (
        {c["name"]: c["nullable"] for c in i.get_columns(_TABELA)},
        {(x["name"], tuple(x["column_names"]), bool(x["unique"])) for x in i.get_indexes(_TABELA)},
        {(tuple(f["constrained_columns"]), f["referred_table"], f["options"].get("ondelete"))
         for f in i.get_foreign_keys(_TABELA)},
    )


def _linhas(engine) -> list[tuple]:
    with engine.connect() as conn:
        return [tuple(x) for x in conn.exec_driver_sql(
            f"SELECT movimento_id, data_movimento, tipo, descricao, status_novo FROM {_TABELA}")]


def _do_djen(publicacao_id=_PUBLICACAO) -> MovimentoProcessual:
    return MovimentoProcessual(processo_id=uuid4(), data_movimento=date(2026, 12, 28),
                               tipo="Intimação", publicacao_id=publicacao_id)


def test_revisao_0011_segue_a_0010():
    assert (_migracao().revision, _migracao().down_revision) == ("0011", "0010")


def test_upgrade_deixa_a_tabela_igual_a_do_modelo_e_a_digitada_intacta(engine):
    dos_modelos = create_engine("sqlite://")
    SQLModel.metadata.create_all(dos_modelos)
    antes = _linhas(engine)

    _run(engine, "upgrade")
    _run(engine, "upgrade")

    assert _esquema(engine) == _esquema(dos_modelos)
    assert _linhas(engine) == antes
    with Session(engine) as s:
        [m] = s.exec(select(MovimentoProcessual)).all()
        assert (m.movimento_id, m.publicacao_id) == (_DIGITADA, None)


def test_uma_movimentacao_por_publicacao_e_varias_digitadas(engine):
    _run(engine, "upgrade")
    with Session(engine) as s:
        s.add_all([_do_djen(), _do_djen(None), _do_djen(None)])
        s.commit()
        s.add(_do_djen())
        with pytest.raises(IntegrityError):
            s.commit()


def test_downgrade_remove_a_coluna_e_mantem_as_movimentacoes(engine):
    antes = _esquema(engine)
    _run(engine, "upgrade")
    with Session(engine) as s:
        s.add(_do_djen())
        s.commit()

    _run(engine, "downgrade")
    _run(engine, "downgrade")

    assert _esquema(engine) == antes
    assert len(_linhas(engine)) == 2


def test_banco_criado_pelos_modelos_aceita_upgrade_e_downgrade():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    antes = _esquema(engine)

    _run(engine, "upgrade")
    assert _esquema(engine) == antes

    _run(engine, "downgrade")
    assert "publicacao_id" not in _esquema(engine)[0]
