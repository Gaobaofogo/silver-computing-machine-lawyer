"""Serviço de vínculo usuário-escritório (issue 04g, ADR-0008).

Regra única de posse (ADR-0008 §5, spec docs/specs/vinculos-escritorio-atual.md):
o admin administra um Escritório quando é o responsável ou tem Vínculo nele
(`escritorios_administrados`, a consulta; `admin_administra_escritorio`, a
checagem de um só). Vale para `POST /users`, `POST /vinculos`,
`DELETE /vinculos/{id}`, `GET /vinculos/escritorio/{id}` (admin), as rotas de
`/escritorios` e os Users que o admin vê (`services/usuario.py::usuarios_visiveis`;
spec docs/specs/usuarios-e-escritorios-do-admin.md); fora dela o
Escritório conta como inexistente.

Guarda de criação: vínculo com papel `advogado` exige `oab_numero` e `oab_uf`
preenchidos no `User`. Vínculo `assistente` não exige OAB.

Guarda de remoção (`delete_vinculo_as_admin`): advogado e assistente têm sempre ao
menos um Vínculo, então o último não pode ser removido (o admin desativa o User).

`POST /escritorios` vincula o Responsável ao Escritório criado (`vincular_responsavel`).

`check_papel_permitido` levanta `OabObrigatoria`, que as rotas `POST /vinculos`
e `POST /users` mapeiam para HTTP 422 (ver docs/glossario-erros.md).
"""
from uuid import UUID

from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
from sqlmodel.sql.expression import SelectOfScalar

from apps.api.src.infra.database import (
    delete_vinculo, get_vinculo, get_vinculo_by_user_escritorio, list_vinculos_by_user,
)
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio


class UsuarioNaoEncontrado(LookupError):
    pass


class EscritorioNaoEncontrado(LookupError):
    pass


class OabObrigatoria(ValueError):
    pass


class VinculoJaExiste(Exception):
    pass


class VinculoNaoEncontrado(LookupError):
    pass


class UltimoVinculo(Exception):
    pass


def _uuid(valor) -> UUID | None:
    try:
        return UUID(str(valor))
    except ValueError:
        return None


def escritorios_administrados(admin_id: UUID) -> SelectOfScalar[UUID]:
    """Select dos ids dos Escritórios em que o admin é o responsável ou tem Vínculo.

    Única definição da regra de posse: compõe-se em outras consultas
    (`Escritorio.escritorio_id.in_(escritorios_administrados(admin_id))`).
    """
    com_vinculo = select(VinculoEscritorio.escritorio_id).where(VinculoEscritorio.user_id == admin_id)
    return select(Escritorio.escritorio_id).where(
        or_(Escritorio.responsavel_id == admin_id, Escritorio.escritorio_id.in_(com_vinculo))
    )


def admin_administra_escritorio(session: Session, admin_id: UUID, escritorio_id) -> bool:
    """O Escritório existe e o admin é o responsável ou tem Vínculo nele."""
    administrado = escritorios_administrados(admin_id).where(Escritorio.escritorio_id == _uuid(escritorio_id))
    return session.exec(administrado).first() is not None


def pode_ver_escritorio(session: Session, user: dict, escritorio_id) -> bool:
    """Ler o Escritório, o logo e os Vínculos: admin segue a regra de posse; os demais só como membro."""
    if user["role"] == "admin":
        return admin_administra_escritorio(session, UUID(user["user_id"]), escritorio_id)
    return get_vinculo_by_user_escritorio(session, user["user_id"], escritorio_id) is not None


def check_papel_permitido(user: User, papel: str) -> None:
    """Vínculo `advogado` exige OAB completa no User; levanta `OabObrigatoria` se faltar."""
    if papel == PapelVinculo.ADVOGADO and not (user.oab_numero and user.oab_uf):
        raise OabObrigatoria("vinculo com papel advogado exige oab preenchida")


def create_vinculo_checked(session: Session, user: User, escritorio_id, papel: str) -> VinculoEscritorio:
    """OAB → duplicado. Não confere posse: quem chama (rota ou `manage.py link-user`) decide."""
    check_papel_permitido(user, papel)
    vin = VinculoEscritorio(user_id=user.user_id, escritorio_id=escritorio_id, role=papel)
    session.add(vin)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise VinculoJaExiste() from exc
    session.refresh(vin)
    return vin


def create_vinculo_as_admin(session: Session, admin_id: UUID, user_id, escritorio_id, papel: str) -> VinculoEscritorio:
    """`POST /vinculos`: User existe → admin administra o Escritório → OAB → duplicado."""
    alvo = session.get(User, user_id)
    if alvo is None:
        raise UsuarioNaoEncontrado()
    if not admin_administra_escritorio(session, admin_id, escritorio_id):
        raise EscritorioNaoEncontrado()
    return create_vinculo_checked(session, alvo, escritorio_id, papel)


def delete_vinculo_as_admin(session: Session, admin_id: UUID, vinculo_id) -> None:
    """`DELETE /vinculos/{id}`: admin administra o Escritório → não é o último Vínculo → remove.

    O admin global é a exceção: o papel dele não depende de Vínculo.
    """
    vinculo = get_vinculo(session, vinculo_id)
    if vinculo is None or not admin_administra_escritorio(session, admin_id, vinculo.escritorio_id):
        raise VinculoNaoEncontrado()
    # A trava no User impede que duas remoções simultâneas o deixem sem Vínculo (o SQLite a ignora).
    alvo = session.get(User, vinculo.user_id, with_for_update=True)
    # Relê os Vínculos com a trava na mão: outro pedido pode ter removido este durante a espera.
    vinculos = list_vinculos_by_user(session, vinculo.user_id)
    if vinculo.vinculo_id not in {v.vinculo_id for v in vinculos}:
        raise VinculoNaoEncontrado()
    if alvo is not None and alvo.role != Role.ADMIN and len(vinculos) <= 1:
        raise UltimoVinculo()
    if not delete_vinculo(session, vinculo_id):
        raise VinculoNaoEncontrado()


def vincular_responsavel(session: Session, escritorio) -> VinculoEscritorio | None:
    """Vínculo do Responsável no Escritório recém-criado (`POST /escritorios`).

    Sem ele o Escritório não pode ser ativado (ADR-0008 §6) nem aparece no seletor, e a
    tela Usuários só vincula no Escritório ativo. Papel `advogado` se o User tem OAB
    completa, senão `assistente`. Responsável que não é um User não ganha Vínculo.
    """
    responsavel = session.get(User, escritorio.responsavel_id)
    if responsavel is None:
        return None
    papel = PapelVinculo.ADVOGADO if responsavel.oab_numero and responsavel.oab_uf else PapelVinculo.ASSISTENTE
    return create_vinculo_checked(session, responsavel, escritorio.escritorio_id, papel)
