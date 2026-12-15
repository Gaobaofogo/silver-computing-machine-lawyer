"""Serviço de vínculo usuário-escritório (issue 04g, ADR-0008).

Guarda de criação: vínculo com papel `advogado` exige `oab_numero` e `oab_uf`
preenchidos no `User`. Vínculo `assistente` não exige OAB.

Quando uma rota HTTP de vínculos for criada, o adaptador deve mapear este
`ValueError` para HTTP 422 (ver docs/glossario-erros.md).
"""
from sqlmodel import Session

from apps.api.src.models.auth import User
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio


def create_vinculo_checked(session: Session, user: User, escritorio_id, papel: str, *,
                           commit: bool = True) -> VinculoEscritorio:
    """Com `commit=False` só faz flush: quem chama fecha a transação (ex.: o User
    e o Vínculo criados juntos em `POST /users`)."""
    if papel == PapelVinculo.ADVOGADO and not (user.oab_numero and user.oab_uf):
        raise ValueError("vinculo com papel advogado exige oab preenchida")
    vin = VinculoEscritorio(user_id=user.user_id, escritorio_id=escritorio_id, role=papel)
    session.add(vin)
    if not commit:
        session.flush()
        return vin
    session.commit()
    session.refresh(vin)
    return vin
