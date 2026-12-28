"""Helpers para testes de rotas — seed de admin + vínculo real (ADR-0008 v. a).

O stub não inventa `escritorio_id`: ele persiste o User admin, o Escritório e o
VinculoEscritorio no banco em memória, no mesmo padrão da rotina de login real.
"""
from uuid import UUID

from sqlmodel import Session, select

from apps.api.src.auth.dependencies import current_user
from apps.api.src.main import app
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio

TEST_ESCRITORIO_ID = "00000000-0000-0000-0000-000000000099"
_ADMIN_USER_ID = "00000000-0000-0000-0000-000000000000"

_ADMIN = {
    "user_id": _ADMIN_USER_ID,
    "login": "admin@test",
    "nome": "Administrador",
    "role": "admin",
    "escritorio_id": TEST_ESCRITORIO_ID,  # resolvido do vínculo seedado abaixo
}


def _seed_vinculo():
    from apps.api.src.infra import database

    with Session(database.engine) as s:
        if s.get(User, UUID(_ADMIN_USER_ID)) is None:
            # Login próprio: há testes que criam o seu `admin@test`.
            s.add(User(user_id=UUID(_ADMIN_USER_ID), login="admin-stub@test", nome=_ADMIN["nome"],
                       senha_hash="$2b$12$" + "x" * 53, role=Role.ADMIN))
        esc = s.get(Escritorio, UUID(TEST_ESCRITORIO_ID))
        if esc is None:
            esc = Escritorio(
                escritorio_id=UUID(TEST_ESCRITORIO_ID),
                razao_social="Escritório de Teste",
                nome_fantasia="Teste",
                cnpj="11.111.111/0001-11",
                endereco="Rua de Teste, 1",
                telefone="(11) 11111-1111",
                email="teste@escritorio.test",
                responsavel_id=UUID(_ADMIN_USER_ID),
            )
            s.add(esc)
        vin = s.exec(
            select(VinculoEscritorio)
            .where(VinculoEscritorio.user_id == UUID(_ADMIN_USER_ID))
            .where(VinculoEscritorio.escritorio_id == UUID(TEST_ESCRITORIO_ID))
        ).first()
        if vin is None:
            s.add(VinculoEscritorio(user_id=UUID(_ADMIN_USER_ID), escritorio_id=UUID(TEST_ESCRITORIO_ID), role="advogado"))
        s.commit()


def enable_admin_override():
    _seed_vinculo()
    app.dependency_overrides[current_user] = lambda: dict(_ADMIN)


def disable_admin_override():
    app.dependency_overrides.pop(current_user, None)
