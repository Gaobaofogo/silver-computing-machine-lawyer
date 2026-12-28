"""Migração 0008 — Vínculo que falta ao Responsável de cada Escritório
(spec usuarios-e-escritorios-do-admin, "data migration").

Roda a revisão sobre as tabelas dos modelos, com Escritórios criados antes de
`POST /escritorios` vincular o Responsável.
"""
import importlib.util
from datetime import datetime
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlmodel import Session, SQLModel, create_engine, select

from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio

_ARQUIVO = (Path(__file__).resolve().parents[1] / "alembic" / "versions"
            / "0008_vinculo_do_responsavel.py")


def _migracao():
    spec = importlib.util.spec_from_file_location("migracao_0008", _ARQUIVO)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def engine():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    return engine


def _run(engine, passo):
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(_migracao(), passo)()


def _user(engine, login, **oab) -> UUID:
    user_id = uuid4()
    with Session(engine) as s:
        s.add(User(user_id=user_id, login=login, nome=login, role=Role.ADMIN, senha_hash="x" * 60, **oab))
        s.commit()
    return user_id


def _escritorio(engine, responsavel_id) -> UUID:
    escritorio_id = uuid4()
    with Session(engine) as s:
        s.add(Escritorio(escritorio_id=escritorio_id, razao_social="Antigo", nome_fantasia="Antigo",
                         cnpj="00.000.000/0001-00", endereco="Rua A", responsavel_id=responsavel_id))
        s.commit()
    return escritorio_id


def _vinculos(engine) -> list[dict]:
    with Session(engine) as s:
        return [v.model_dump() for v in s.exec(select(VinculoEscritorio)).all()]


def _papeis(engine) -> dict:
    return {(v["user_id"], v["escritorio_id"]): v["role"] for v in _vinculos(engine)}


def test_revisao_0008_segue_a_0007():
    migracao = _migracao()

    assert migracao.revision == "0008"
    assert migracao.down_revision == "0007"


@pytest.mark.parametrize("oab, papel", [
    ({"oab_numero": "123", "oab_uf": "RN"}, "advogado"),
    ({}, "assistente"),
    ({"oab_numero": "123"}, "assistente"),
    ({"oab_numero": "", "oab_uf": "RN"}, "assistente"),
])
def test_responsavel_sem_vinculo_ganha_o_papel_conforme_a_oab(engine, oab, papel):
    responsavel = _user(engine, "resp", **oab)
    escritorio = _escritorio(engine, responsavel)

    _run(engine, "upgrade")

    assert _papeis(engine) == {(responsavel, escritorio): papel}
    [vinculo] = _vinculos(engine)
    assert isinstance(vinculo["vinculo_id"], UUID)
    assert isinstance(vinculo["created_at"], datetime)


def test_responsavel_de_varios_escritorios_ganha_so_os_vinculos_que_faltam(engine):
    responsavel = _user(engine, "resp", oab_numero="123", oab_uf="RN")
    vinculado, *faltando = [_escritorio(engine, responsavel) for _ in range(3)]
    with Session(engine) as s:
        s.add(VinculoEscritorio(user_id=responsavel, escritorio_id=vinculado, role="assistente"))
        s.commit()
    [existente] = _vinculos(engine)

    _run(engine, "upgrade")

    assert existente in _vinculos(engine)
    assert _papeis(engine) == {
        (responsavel, vinculado): "assistente",
        **{(responsavel, e): "advogado" for e in faltando},
    }


def test_vinculo_de_outro_user_nao_conta_como_o_do_responsavel(engine):
    responsavel, outro = _user(engine, "resp"), _user(engine, "outro")
    escritorio = _escritorio(engine, responsavel)
    with Session(engine) as s:
        s.add(VinculoEscritorio(user_id=outro, escritorio_id=escritorio, role="advogado"))
        s.commit()

    _run(engine, "upgrade")

    assert _papeis(engine) == {(outro, escritorio): "advogado", (responsavel, escritorio): "assistente"}


def test_responsavel_que_nao_e_user_e_ignorado(engine):
    _escritorio(engine, uuid4())

    _run(engine, "upgrade")

    assert _vinculos(engine) == []


def test_segunda_execucao_e_downgrade_nao_mudam_nada(engine):
    _escritorio(engine, _user(engine, "resp"))
    _run(engine, "upgrade")
    depois = _vinculos(engine)

    _run(engine, "upgrade")
    assert _vinculos(engine) == depois

    _run(engine, "downgrade")
    assert _vinculos(engine) == depois
