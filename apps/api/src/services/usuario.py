"""Criação de User com Vínculo opcional no Escritório atual (`POST /users`).

Spec: docs/specs/usuarios-vinculo-ao-criar-e-filtro-instantaneo.md.

Regras (a rota só mapeia as exceções para HTTP):
- senha segue `password_policy`; login é único;
- o admin global nunca recebe Vínculo (glossário): `escritorio_id` é ignorado;
- ADR-0008 §5: o admin que cria só vincula a um Escritório que administra
  (`services/vinculo.py::admin_administra_escritorio`); os outros contam
  como inexistentes;
- Vínculo `advogado` exige OAB (`services/vinculo.py::check_papel_permitido`);
- User e Vínculo são gravados no mesmo commit: falha em um não grava o outro.
"""
from dataclasses import dataclass

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from apps.api.src.models.auth import Role, User
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.schemas.user import UserCreate
from apps.api.src.services.auth import get_user_by_login, new_user, password_policy
from apps.api.src.services.vinculo import (
    EscritorioNaoEncontrado, OabObrigatoria, admin_administra_escritorio, check_papel_permitido,
)


class SenhaFraca(ValueError):
    def __init__(self, issues: list[str]):
        super().__init__("; ".join(issues))
        self.issues = issues


class LoginJaExiste(Exception):
    pass


@dataclass
class UserCriado:
    user: User
    vinculo: VinculoEscritorio | None


def create_user_with_vinculo(session: Session, data: UserCreate, admin_id) -> UserCriado:
    issues = password_policy(data.password)
    if issues:
        raise SenhaFraca(issues)
    if get_user_by_login(session, data.login) is not None:
        raise LoginJaExiste()
    role = Role(data.role)
    escritorio_id = data.escritorio_id if role != Role.ADMIN else None
    if escritorio_id is not None and not admin_administra_escritorio(session, admin_id, escritorio_id):
        raise EscritorioNaoEncontrado()

    user = new_user(data.login, data.nome, role, data.password,
                    oab_numero=data.oab_numero, oab_uf=data.oab_uf)
    vinculo = None
    if escritorio_id is not None:
        try:
            check_papel_permitido(user, role.value)
        except ValueError as exc:
            raise OabObrigatoria(str(exc)) from exc
        vinculo = VinculoEscritorio(user_id=user.user_id, escritorio_id=escritorio_id, role=role.value)

    session.add(user)
    if vinculo is not None:
        session.add(vinculo)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise LoginJaExiste()
    session.refresh(user)
    if vinculo is not None:
        session.refresh(vinculo)
    return UserCriado(user=user, vinculo=vinculo)
