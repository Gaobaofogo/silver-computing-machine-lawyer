"""Serviço de vínculo usuário-escritório (issue 04g, ADR-0008).

Regra única de posse (ADR-0008 §5, spec docs/specs/vinculos-escritorio-atual.md):
o admin administra um Escritório quando é o responsável ou tem Vínculo nele
(`escritorios_administrados`, a consulta; `admin_administra_escritorio`, a
checagem de um só). Vale para `POST /users`, `POST /vinculos`,
`DELETE /vinculos/{id}`, `GET /vinculos/escritorio/{id}` (admin), as rotas de
`/escritorios` e os Users que o admin vê
(spec docs/specs/usuarios-e-escritorios-do-admin.md); fora dela o
Escritório conta como inexistente. Um Escritório pode ter vários admins que o administram.

Visibilidade de Users (mesma regra): o admin vê os Users com Vínculo num Escritório
que administra, mais a si mesmo (`usuarios_visiveis`, a consulta;
`list_usuarios_visiveis`, a lista; `get_usuario_visivel`, a checagem de um só). Vale
para `GET /users`, as ações sobre um User, `POST /vinculos` e o Responsável escolhido
para um Escritório (`check_responsavel`); fora dela o User conta como inexistente.

Guarda de criação: vínculo com papel `advogado` exige `oab_numero` e `oab_uf`
preenchidos no `User`. Vínculo `assistente` não exige OAB.

Guarda de remoção (`delete_vinculo_as_admin`): advogado e assistente têm sempre ao
menos um Vínculo, então o último não pode ser removido (o admin desativa o User).
Vínculos de Escritórios já excluídos continuam no banco e não contam.

`POST /escritorios` vincula ao Escritório criado o Responsável (`vincular_responsavel`) e,
se for outro, o admin que o criou (`vincular_criador`).

`check_papel_permitido` levanta `OabObrigatoria`, que as rotas `POST /vinculos`
e `POST /users` mapeiam para HTTP 422 (ver docs/glossario-erros.md).
"""
from uuid import UUID

from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
from sqlmodel.sql.expression import SelectOfScalar

from apps.api.src.infra.database import (
    delete_vinculo, get_vinculo, get_vinculo_by_user_escritorio,
)
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio


class UsuarioNaoEncontrado(LookupError):
    pass


class EscritorioNaoEncontrado(LookupError):
    pass


class ResponsavelNaoEncontrado(LookupError):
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


def usuarios_visiveis(admin_id: UUID) -> SelectOfScalar[User]:
    """Select dos Users que o admin pode ver."""
    vinculados = select(VinculoEscritorio.user_id).where(
        VinculoEscritorio.escritorio_id.in_(escritorios_administrados(admin_id))
    )
    return select(User).where(or_(User.user_id == admin_id, User.user_id.in_(vinculados)))


def list_usuarios_visiveis(session: Session, admin_id: UUID) -> list[User]:
    """Os Users que o admin pode ver, por login."""
    return list(session.exec(usuarios_visiveis(admin_id).order_by(User.login)))


def get_usuario_visivel(session: Session, admin_id: UUID, user_id: UUID) -> User | None:
    """O User, se o admin pode vê-lo; senão `None`, igual a um id desconhecido."""
    return session.exec(usuarios_visiveis(admin_id).where(User.user_id == user_id)).first()


def check_responsavel(session: Session, admin_id: UUID, responsavel_id: UUID, atual: UUID | None = None) -> None:
    """O Responsável escolhido é um User que o admin vê; levanta `ResponsavelNaoEncontrado` se não for.

    Vale para `POST /escritorios` e, quando muda, `PUT /escritorios/{id}`: o Responsável
    e quem cria ganham Vínculo no Escritório, o que tornaria visível um User alheio. Na
    edição, `atual` continua aceito mesmo que não seja (mais) um User visível.
    """
    if responsavel_id != atual and get_usuario_visivel(session, admin_id, responsavel_id) is None:
        raise ResponsavelNaoEncontrado("responsavel nao encontrado")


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
    """`POST /vinculos`: admin vê o User → administra o Escritório → OAB → duplicado."""
    alvo = get_usuario_visivel(session, admin_id, user_id)
    if alvo is None:
        raise UsuarioNaoEncontrado()
    if not admin_administra_escritorio(session, admin_id, escritorio_id):
        raise EscritorioNaoEncontrado()
    return create_vinculo_checked(session, alvo, escritorio_id, papel)


def _ids_dos_vinculos_validos(session: Session, user_id: UUID) -> set[UUID]:
    """Vínculos do User em Escritórios que ainda existem (excluir um Escritório não apaga os dele)."""
    return set(session.exec(
        select(VinculoEscritorio.vinculo_id)
        .join(Escritorio, Escritorio.escritorio_id == VinculoEscritorio.escritorio_id)
        .where(VinculoEscritorio.user_id == user_id)
    ))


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
    validos = _ids_dos_vinculos_validos(session, vinculo.user_id)
    if vinculo.vinculo_id not in validos:
        raise VinculoNaoEncontrado()
    if alvo is not None and alvo.role != Role.ADMIN and len(validos) <= 1:
        raise UltimoVinculo()
    if not delete_vinculo(session, vinculo_id):
        raise VinculoNaoEncontrado()


def _vincular_ao_novo_escritorio(session: Session, user_id: UUID, escritorio: Escritorio) -> VinculoEscritorio | None:
    """Papel `advogado` se o User tem OAB completa, senão `assistente`. Um id que não é de um User é ignorado."""
    user = session.get(User, user_id)
    if user is None:
        return None
    papel = PapelVinculo.ADVOGADO if user.oab_numero and user.oab_uf else PapelVinculo.ASSISTENTE
    return create_vinculo_checked(session, user, escritorio.escritorio_id, papel)


def vincular_responsavel(session: Session, escritorio: Escritorio) -> VinculoEscritorio | None:
    """Vínculo do Responsável no Escritório recém-criado (`POST /escritorios`).

    Sem ele o Escritório não pode ser ativado (ADR-0008 §6) nem aparece no seletor, e a
    tela Usuários só vincula no Escritório ativo.
    """
    return _vincular_ao_novo_escritorio(session, escritorio.responsavel_id, escritorio)


def vincular_criador(session: Session, escritorio: Escritorio, admin_id: UUID) -> VinculoEscritorio | None:
    """Vínculo do admin que criou o Escritório para outro Responsável (`POST /escritorios`).

    Sem ele quem criou não administraria o Escritório. Quando os dois são a mesma
    pessoa, `vincular_responsavel` já basta.
    """
    if admin_id == escritorio.responsavel_id:
        return None
    return _vincular_ao_novo_escritorio(session, admin_id, escritorio)
