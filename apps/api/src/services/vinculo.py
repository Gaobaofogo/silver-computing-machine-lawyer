"""Serviço de vínculo usuário-escritório (issue 04g, ADR-0008).

Guarda de criação: vínculo com papel `advogado` exige `oab_numero` e `oab_uf`
preenchidos no `User`. Vínculo `assistente` não exige OAB.

As rotas `POST /vinculos` e `POST /users` mapeiam este `ValueError` para
HTTP 422 (ver docs/glossario-erros.md).
"""
from sqlmodel import Session

from apps.api.src.models.auth import User
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio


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
