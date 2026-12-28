"""Usuários: criação com Vínculo (`POST /users`).

Regras (spec docs/specs/usuarios-e-escritorios-do-admin.md; a rota só mapeia as
exceções para HTTP). Quem o admin pode ver está em `services/vinculo.py::usuarios_visiveis`.
- advogado e assistente têm sempre ao menos um Vínculo (glossário): `escritorio_id`
  é obrigatório;
- papel admin não entra por aqui: só `scripts/manage.py create-admin` cria admins;
- senha segue `password_policy`; login é único;
- ADR-0008 §5: o admin que cria só vincula a um Escritório que administra
  (`services/vinculo.py::admin_administra_escritorio`); os outros contam
  como inexistentes;
- Vínculo `advogado` exige OAB (`services/vinculo.py::check_papel_permitido`);
- User e Vínculo são gravados no mesmo commit: falha em um não grava o outro.
"""
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from apps.api.src.models.auth import Role, User
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.schemas.user import UserCreate
from apps.api.src.services.auth import get_user_by_login, new_user, password_policy
from apps.api.src.services.vinculo import (
    EscritorioNaoEncontrado, admin_administra_escritorio, check_papel_permitido,
)


class SenhaFraca(ValueError):
    def __init__(self, issues: list[str]):
        super().__init__("; ".join(issues))
        self.issues = issues


class LoginJaExiste(Exception):
    pass


class PapelAdminNaoPermitido(ValueError):
    pass


class EscritorioObrigatorio(ValueError):
    pass


@dataclass
class UserCriado:
    user: User
    vinculo: VinculoEscritorio


def create_user_with_vinculo(session: Session, data: UserCreate, admin_id: UUID) -> UserCriado:
    role = Role(data.role)
    if role == Role.ADMIN:
        raise PapelAdminNaoPermitido("papel admin so pode ser criado por create-admin")
    if data.escritorio_id is None:
        raise EscritorioObrigatorio("escritorio obrigatorio")
    issues = password_policy(data.password)
    if issues:
        raise SenhaFraca(issues)
    if get_user_by_login(session, data.login) is not None:
        raise LoginJaExiste()
    if not admin_administra_escritorio(session, admin_id, data.escritorio_id):
        raise EscritorioNaoEncontrado()

    user = new_user(data.login, data.nome, role, data.password,
                    oab_numero=data.oab_numero, oab_uf=data.oab_uf)
    check_papel_permitido(user, role.value)
    vinculo = VinculoEscritorio(user_id=user.user_id, escritorio_id=data.escritorio_id, role=role.value)

    session.add(user)
    session.add(vinculo)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise LoginJaExiste() from exc
    session.refresh(user)
    session.refresh(vinculo)
    return UserCriado(user=user, vinculo=vinculo)
