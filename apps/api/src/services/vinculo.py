"""Serviço de vínculo usuário-escritório (issue 04g, ADR-0008).

Regra única de posse (ADR-0008 §5, spec docs/specs/vinculos-escritorio-atual.md):
o admin administra um Escritório quando é o responsável ou tem Vínculo nele
(`admin_administra_escritorio`). Vale para `POST /users`, `POST /vinculos`,
`DELETE /vinculos/{id}` e `GET /vinculos/escritorio/{id}` (admin); fora dela o
Escritório conta como inexistente.

Guarda de criação: vínculo com papel `advogado` exige `oab_numero` e `oab_uf`
preenchidos no `User`. Vínculo `assistente` não exige OAB.

As rotas `POST /vinculos` e `POST /users` mapeiam este `ValueError` para
HTTP 422 (ver docs/glossario-erros.md).
"""
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from apps.api.src.infra.database import get_escritorio
from apps.api.src.models.auth import User
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio


class UsuarioNaoEncontrado(LookupError):
    pass


class EscritorioNaoEncontrado(LookupError):
    pass


class OabObrigatoria(ValueError):
    pass


class VinculoJaExiste(Exception):
    pass


def admin_administra_escritorio(session: Session, admin_id, escritorio_id) -> bool:
    """O Escritório existe e o admin é o responsável ou tem Vínculo nele."""
    escritorio = get_escritorio(session, str(escritorio_id))
    if escritorio is None:
        return False
    if str(escritorio.responsavel_id) == str(admin_id):
        return True
    vinculo = session.exec(
        select(VinculoEscritorio).where(
            VinculoEscritorio.user_id == UUID(str(admin_id)),
            VinculoEscritorio.escritorio_id == escritorio.escritorio_id,
        )
    ).first()
    return vinculo is not None


def check_papel_permitido(user: User, papel: str) -> None:
    """Vínculo `advogado` exige OAB completa no User; levanta `ValueError` se faltar."""
    if papel == PapelVinculo.ADVOGADO and not (user.oab_numero and user.oab_uf):
        raise ValueError("vinculo com papel advogado exige oab preenchida")


def create_vinculo_checked(session: Session, user: User, escritorio_id, papel: str) -> VinculoEscritorio:
    check_papel_permitido(user, papel)
    vin = VinculoEscritorio(user_id=user.user_id, escritorio_id=escritorio_id, role=papel)
    session.add(vin)
    session.commit()
    session.refresh(vin)
    return vin


def create_vinculo_as_admin(session: Session, admin_id, user_id, escritorio_id, papel: str) -> VinculoEscritorio:
    """`POST /vinculos`: User existe → admin administra o Escritório → OAB → duplicado."""
    alvo = session.get(User, user_id)
    if alvo is None:
        raise UsuarioNaoEncontrado()
    if not admin_administra_escritorio(session, admin_id, escritorio_id):
        raise EscritorioNaoEncontrado()
    try:
        return create_vinculo_checked(session, alvo, escritorio_id, papel)
    except IntegrityError:
        session.rollback()
        raise VinculoJaExiste()
    except ValueError as exc:
        raise OabObrigatoria(str(exc)) from exc
