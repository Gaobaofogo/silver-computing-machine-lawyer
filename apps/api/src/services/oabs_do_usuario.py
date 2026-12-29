"""Edição das OABs de um User (`PUT /users/{id}/oabs`; spec publicacoes-djen).

A principal fica no User, como digitada, porque é a impressa nos documentos; as
suplementares vão na forma normal. Cada OAB nova de quem se qualifica entra na fila de
buscas no mesmo commit. Outro User com a mesma OAB não é erro nem é revelado.
"""
from uuid import UUID

from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.domain.oab import OabNormal
from apps.api.src.infra.publicacoes import oabs_do_usuario
from apps.api.src.models.auth import OabSuplementar, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio
from apps.api.src.schemas.user import OabsUpdate
from apps.api.src.services.publicacao import oabs_dos_advogados, oabs_suplementares


class OabRecusada(ValueError):
    """OAB fora do formato ou repetida."""


class OabPrincipalObrigatoria(Exception):
    pass


def edita_oabs(session: Session, user: User, dados: OabsUpdate) -> None:
    """Substitui a OAB principal e as suplementares. Se recusa, nada muda."""
    numero, uf = (dados.oab_numero or "").strip(), (dados.oab_uf or "").strip().upper()
    tem_principal = bool(numero or uf)
    informadas = [(numero, uf)] if tem_principal else []
    informadas += [(oab.numero.strip(), oab.uf.strip().upper()) for oab in dados.oabs_suplementares]
    novas = _le_todas(informadas)

    # Duas edições ao mesmo tempo: a segunda espera e compara com o que a primeira gravou.
    session.refresh(user, with_for_update=True)
    if not tem_principal and _e_advogado(session, user):
        raise OabPrincipalObrigatoria("OAB principal obrigatória para usuário com vínculo de advogado")
    antes = oabs_do_usuario(session, user.user_id)
    user.oab_numero, user.oab_uf = numero or None, uf or None
    _troca_suplementares(session, user, novas[1:] if tem_principal else novas)
    session.flush()
    _pede_buscas(session, user, set(novas) - antes)
    session.commit()
    session.refresh(user)


def _le_todas(informadas: list[tuple[str, str]]) -> list[OabNormal]:
    lidas: list[OabNormal] = []
    for numero, uf in informadas:
        oab = OabNormal.ler(numero, uf)
        if oab is None:
            raise OabRecusada(f"OAB inválida: {numero}/{uf}")
        if oab in lidas:
            raise OabRecusada(f"OAB repetida: {oab}")
        lidas.append(oab)
    return lidas


def _e_advogado(session: Session, user: User) -> bool:
    """Tem Vínculo `advogado` num Escritório que ainda existe."""
    return session.exec(
        select(VinculoEscritorio.vinculo_id)
        .join(Escritorio, Escritorio.escritorio_id == VinculoEscritorio.escritorio_id)
        .where(VinculoEscritorio.user_id == user.user_id, VinculoEscritorio.role == PapelVinculo.ADVOGADO)
        .limit(1)
    ).first() is not None


def _troca_suplementares(session: Session, user: User, novas: list[OabNormal]) -> None:
    faltam = set(novas)
    for atual in oabs_suplementares(session, [user.user_id]).get(user.user_id, []):
        oab = OabNormal(atual.numero, atual.uf)
        if oab in faltam:
            faltam.remove(oab)
        else:
            session.delete(atual)
    session.add_all(OabSuplementar(user_id=user.user_id, numero=oab.numero, uf=oab.uf) for oab in faltam)


def _pede_buscas(session: Session, user: User, novas: set[OabNormal]) -> None:
    """Uma busca por OAB nova e Escritório em que o User se qualifica. A que já espera na
    fila, pedida pelo mesmo Escritório, serve. Se um colega do Escritório já tem a OAB, ela
    não é nova ali: outro pedido só faria o status descartar as buscas já feitas."""
    pedidos: set[tuple[str, UUID]] = set()
    de_colegas: set[tuple[str, UUID]] = set()
    for item in oabs_dos_advogados(session):
        if item.oab in novas:
            grupo = pedidos if item.user_id == user.user_id else de_colegas
            grupo.add((str(item.oab), item.escritorio_id))
    pedidos -= de_colegas
    if not pedidos:
        return
    na_fila = {tuple(linha) for linha in session.exec(
        select(BuscaDjen.alvo, BuscaDjen.escritorio_id).where(
            BuscaDjen.tipo == TipoBusca.OAB, BuscaDjen.origem == OrigemBusca.OAB_NOVA,
            BuscaDjen.status == StatusBusca.PENDENTE,
            BuscaDjen.alvo.in_({alvo for alvo, _ in pedidos})))}
    agora = calendario.agora_utc()
    session.add_all(
        BuscaDjen(tipo=TipoBusca.OAB, alvo=alvo, origem=OrigemBusca.OAB_NOVA,
                  escritorio_id=escritorio_id, created_at=agora, proxima_tentativa_em=agora)
        for alvo, escritorio_id in sorted(pedidos - na_fila))
