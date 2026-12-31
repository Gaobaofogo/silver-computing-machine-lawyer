"""Migração 0016 — origem `hora_alterada` em `buscas_djen` (spec hora-da-busca-djen)."""
import importlib.util
from pathlib import Path
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
from sqlmodel import Session, SQLModel, create_engine, select

from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, TipoBusca

_ARQUIVO = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0016_origem_hora_alterada.py"


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0016", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _run(engine, passo):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(), passo)()


def _buscas(engine) -> list[tuple]:
    with Session(engine) as s:
        return sorted((b.alvo, b.origem, b.escritorio_id, b.user_id) for b in s.exec(select(BuscaDjen)))


@pytest.fixture
def engine():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    return engine


def test_revisao_0016_segue_a_0015():
    assert (_migracao().revision, _migracao().down_revision) == ("0016", "0015")


def test_upgrade_repetido_mantem_tudo_e_downgrade_faz_da_hora_alterada_uma_automatica(engine):
    escritorio, ana = uuid4(), uuid4()
    with Session(engine) as s:
        for alvo, origem in (("1/CE", OrigemBusca.HORA_ALTERADA), ("2/CE", OrigemBusca.BUSCAR_AGORA)):
            s.add(BuscaDjen(tipo=TipoBusca.OAB, alvo=alvo, origem=origem, escritorio_id=escritorio, user_id=ana))
        s.commit()
    antes = _buscas(engine)

    _run(engine, "upgrade")
    _run(engine, "upgrade")
    assert _buscas(engine) == antes

    _run(engine, "downgrade")
    _run(engine, "downgrade")
    assert _buscas(engine) == [
        ("1/CE", OrigemBusca.AUTOMATICA, None, None), ("2/CE", OrigemBusca.BUSCAR_AGORA, escritorio, ana)]
