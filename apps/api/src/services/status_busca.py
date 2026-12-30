"""Status da busca no DJEN para quem consulta (specs publicacoes-djen e hora-da-busca-djen,
"Search status").

Quem é `advogado` no Escritório vê só as próprias OABs; o `assistente` vê as de todos.

Calculado de `buscas_djen` e do relógio, nunca de um aviso do worker: um worker parado
também aparece. Nada aqui revela outro Escritório: a busca pedida nele só conta se foi o
dono da OAB, entre os que a visão mostra, quem a pediu.
"""
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from datetime import datetime, time, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import func, or_
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.infra.database import get_vinculo_by_user_escritorio
from apps.api.src.models.publicacao import BuscaDjen, StatusBusca, TipoBusca
from apps.api.src.models.vinculo import PapelVinculo
from apps.api.src.services.buscar_agora import disponivel_em
from apps.api.src.services.djen import busca_ligada
from apps.api.src.services.publicacao import OabDeAdvogado, desde_por_oab, oabs_dos_advogados

HORA_DA_BUSCA = time(5, 0)  # quando o worker cria as buscas do dia
PRAZO = timedelta(hours=3)  # para terminar as do dia, ou a primeira de uma OAB nova


@dataclass(frozen=True)
class StatusDaBusca:
    estado: Literal["em_dia", "buscando", "atrasada", "sem_oab", "desligada"]
    visao: Literal["propria", "escritorio"] = "escritorio"
    # A mais antiga das últimas buscas concluídas; None se falta a de alguma OAB.
    atualizado_em: datetime | None = None
    desde: datetime | None = None  # atrasada: desde quando não funciona
    advogados_afetados: list[OabDeAdvogado] = field(default_factory=list)  # vazia se forem todos
    oabs_invalidas: list[OabDeAdvogado] = field(default_factory=list)
    # Em qualquer estado com OAB: uma busca espera a vez ou está rodando. A que falhou e
    # espera a nova tentativa não conta aqui, e sim em `falhou`.
    busca_em_curso: bool = False
    falhou: bool = False  # a busca mais nova de alguma OAB
    # Quando a pessoa pode pedir outra; None: já pode, ou é assistente e não pede.
    buscar_agora_em: datetime | None = None


def status_da_busca(session: Session, escritorio_id: UUID, user_id: UUID) -> StatusDaBusca:
    """O papel que decide a visão é o do Vínculo neste Escritório, não o global."""
    vinculo = get_vinculo_by_user_escritorio(session, user_id, escritorio_id)
    propria = vinculo is not None and vinculo.role == PapelVinculo.ADVOGADO
    visao = "propria" if propria else "escritorio"
    if not busca_ligada():
        return StatusDaBusca("desligada", visao=visao)
    return replace(_estado(session, escritorio_id, user_id if propria else None),
                   visao=visao,
                   buscar_agora_em=disponivel_em(session, user_id) if propria else None)


def _estado(session: Session, escritorio_id: UUID, so_de: UUID | None) -> StatusDaBusca:
    """Das OABs do User `so_de` ou, sem ele, das de todo o Escritório."""
    do_escritorio = oabs_dos_advogados(session, escritorio_id)
    cadastradas = [item for item in do_escritorio if so_de is None or item.user_id == so_de]
    invalidas = [item for item in cadastradas if item.oab is None]
    # `desde` conta todos os donos da OAB no Escritório: o worker não a busca de novo quando
    # um colega já a tinha.
    desde_no_escritorio = desde_por_oab(do_escritorio)
    oabs = {item.oab: desde_no_escritorio[item.oab][escritorio_id]
            for item in cadastradas if item.oab is not None}
    contam = {oab: _buscas_que_contam(
        str(oab), escritorio_id, {item.user_id for item in cadastradas if item.oab == oab}) for oab in oabs}
    if not oabs:
        return StatusDaBusca("sem_oab", oabs_invalidas=invalidas)

    agora = calendario.agora()
    limite = _limite(agora)
    ultimas = {oab: _ultima_concluida(session, contam[oab], desde)
               for oab, desde in oabs.items()}
    atrasadas = {
        oab: ultimas[oab] or desde for oab, desde in oabs.items()
        if (ultimas[oab] is None or ultimas[oab] < limite) and agora >= _prazo_da_primeira(desde)
    }
    em_curso = any(_em_curso(session, contam[oab]) for oab in oabs)
    falhou = any(_falhou(session, contam[oab]) for oab in oabs)
    if atrasadas:
        afetados = [item for item in cadastradas if item.oab in atrasadas]
        return StatusDaBusca(
            "atrasada", desde=min(atrasadas.values()), oabs_invalidas=invalidas,
            busca_em_curso=em_curso, falhou=falhou,
            advogados_afetados=afetados if len(atrasadas) < len(oabs) else [])
    falta_alguma = None in ultimas.values()
    return StatusDaBusca(
        "buscando" if falta_alguma or em_curso or falhou else "em_dia",
        oabs_invalidas=invalidas, busca_em_curso=em_curso, falhou=falhou,
        atualizado_em=None if falta_alguma else min(ultimas.values()))


def _prazo_da_primeira(desde: datetime) -> datetime:
    """Até quando a primeira busca de uma OAB nova pode terminar. Antes das 05:00 o worker
    não cria nenhuma, e as 3 horas só contam a partir daí."""
    desde = desde.astimezone(calendario.FUSO)
    return max(desde, datetime.combine(desde.date(), HORA_DA_BUSCA, calendario.FUSO)) + PRAZO


def _limite(agora: datetime) -> datetime:
    """A última busca precisa ter terminado depois disto: 05:00 de hoje, ou de ontem
    enquanto a de hoje ainda está no prazo."""
    hoje = datetime.combine(agora.date(), HORA_DA_BUSCA, calendario.FUSO)
    return hoje if agora >= hoje + PRAZO else hoje - timedelta(days=1)


def _buscas_que_contam(alvo: str, escritorio_id: UUID, donos: set[UUID]) -> tuple:
    """Condições das buscas da OAB que contam: as automáticas, as pedidas neste Escritório e
    as que um dos donos pediu em qualquer um."""
    return (BuscaDjen.tipo == TipoBusca.OAB, BuscaDjen.alvo == alvo,
            or_(BuscaDjen.escritorio_id.is_(None), BuscaDjen.escritorio_id == escritorio_id,
                BuscaDjen.user_id.in_(donos)))


def _ultima_concluida(session: Session, contam: tuple, desde: datetime) -> datetime | None:
    """A que começou antes de `desde` não olhou os Processos deste Escritório."""
    return session.exec(select(func.max(BuscaDjen.terminada_em)).where(
        *contam,
        BuscaDjen.status == StatusBusca.CONCLUIDA, BuscaDjen.iniciada_em >= desde)).one()


def _em_curso(session: Session, contam: tuple) -> bool:
    return session.exec(select(BuscaDjen.busca_id).where(
        *contam,
        BuscaDjen.status.in_([StatusBusca.PENDENTE, StatusBusca.EM_ANDAMENTO]),
    ).limit(1)).first() is not None


def _falhou(session: Session, contam: tuple) -> bool:
    """Se a busca mais nova falhou e espera a nova tentativa. As mais antigas foram substituídas."""
    return session.exec(
        select(BuscaDjen.status).where(*contam)
        .order_by(BuscaDjen.created_at.desc()).limit(1)).first() == StatusBusca.FALHOU


def status_da_busca_to_dict(status: StatusDaBusca) -> dict:
    return {
        "visao": status.visao,
        "estado": status.estado,
        "atualizado_em": status.atualizado_em.isoformat() if status.atualizado_em else None,
        "desde": status.desde.isoformat() if status.desde else None,
        "advogados_afetados": _nomeadas(status.advogados_afetados),
        "oabs_invalidas": _nomeadas(status.oabs_invalidas),
        "busca_em_curso": status.busca_em_curso,
        "falhou": status.falhou,
        "buscar_agora_em": status.buscar_agora_em.isoformat() if status.buscar_agora_em else None,
    }


def _nomeadas(oabs: Iterable[OabDeAdvogado]) -> list[dict]:
    return [{"nome": item.nome, "oab": str(item.oab or item.informada)} for item in oabs]
