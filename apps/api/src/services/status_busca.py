"""Status da busca no DJEN para um Escritório (spec publicacoes-djen, "Search status").

Calculado de `buscas_djen` e do relógio, nunca de um aviso do worker: um worker parado
também aparece. Nada aqui depende de outro Escritório: a busca que ele pediu não conta,
mesmo quando a OAB é a mesma.
"""
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import func, or_
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.models.publicacao import BuscaDjen, StatusBusca, TipoBusca
from apps.api.src.services.djen import busca_ligada
from apps.api.src.services.publicacao import OabDeAdvogado, desde_por_oab, oabs_dos_advogados

HORA_DA_BUSCA = time(5, 0)  # quando o worker cria as buscas do dia
PRAZO = timedelta(hours=3)  # para terminar as do dia, ou a primeira de uma OAB nova


@dataclass(frozen=True)
class StatusDaBusca:
    estado: Literal["em_dia", "buscando", "atrasada", "sem_oab", "desligada"]
    # A mais antiga das últimas buscas concluídas; None se falta a de alguma OAB.
    atualizado_em: datetime | None = None
    desde: datetime | None = None  # atrasada: desde quando não funciona
    advogados_afetados: list[OabDeAdvogado] = field(default_factory=list)  # vazia se forem todos
    oabs_invalidas: list[OabDeAdvogado] = field(default_factory=list)


def status_da_busca(session: Session, escritorio_id: UUID) -> StatusDaBusca:
    if not busca_ligada():
        return StatusDaBusca("desligada")
    cadastradas = oabs_dos_advogados(session, escritorio_id)
    invalidas = [item for item in cadastradas if item.oab is None]
    oabs = {oab: escritorios[escritorio_id] for oab, escritorios in desde_por_oab(cadastradas).items()}
    if not oabs:
        return StatusDaBusca("sem_oab", oabs_invalidas=invalidas)

    agora = calendario.agora()
    limite = _limite(agora)
    ultimas = {oab: _ultima_concluida(session, escritorio_id, str(oab), desde)
               for oab, desde in oabs.items()}
    atrasadas = {
        oab: ultimas[oab] or desde for oab, desde in oabs.items()
        if (ultimas[oab] is None or ultimas[oab] < limite) and agora >= desde + PRAZO
    }
    if atrasadas:
        afetados = [item for item in cadastradas if item.oab in atrasadas]
        return StatusDaBusca(
            "atrasada", desde=min(atrasadas.values()), oabs_invalidas=invalidas,
            advogados_afetados=afetados if len(atrasadas) < len(oabs) else [])
    falta_alguma = None in ultimas.values()
    buscando = falta_alguma or any(_na_fila(session, escritorio_id, str(oab)) for oab in oabs)
    return StatusDaBusca(
        "buscando" if buscando else "em_dia", oabs_invalidas=invalidas,
        atualizado_em=None if falta_alguma else min(ultimas.values()))


def _limite(agora: datetime) -> datetime:
    """A última busca precisa ter terminado depois disto: 05:00 de hoje, ou de ontem
    enquanto a de hoje ainda está no prazo."""
    hoje = datetime.combine(agora.date(), HORA_DA_BUSCA, calendario.FUSO)
    return hoje if agora >= hoje + PRAZO else hoje - timedelta(days=1)


def _buscas_da_oab(alvo: str, escritorio_id: UUID):
    """Condições das buscas da OAB que contam para o Escritório: as automáticas e as dele."""
    return (BuscaDjen.tipo == TipoBusca.OAB, BuscaDjen.alvo == alvo,
            or_(BuscaDjen.escritorio_id.is_(None), BuscaDjen.escritorio_id == escritorio_id))


def _ultima_concluida(session: Session, escritorio_id: UUID, alvo: str, desde: datetime) -> datetime | None:
    """A que começou antes de `desde` não olhou os Processos deste Escritório."""
    return session.exec(select(func.max(BuscaDjen.terminada_em)).where(
        *_buscas_da_oab(alvo, escritorio_id),
        BuscaDjen.status == StatusBusca.CONCLUIDA, BuscaDjen.iniciada_em >= desde)).one()


def _na_fila(session: Session, escritorio_id: UUID, alvo: str) -> bool:
    """Se há busca esperando ou em andamento. A que falhou só espera se for a mais nova."""
    da_oab = _buscas_da_oab(alvo, escritorio_id)
    mais_nova = session.exec(
        select(BuscaDjen.status).where(*da_oab).order_by(BuscaDjen.created_at.desc()).limit(1)).first()
    return mais_nova == StatusBusca.FALHOU or session.exec(select(BuscaDjen.busca_id).where(
        *da_oab, BuscaDjen.status.in_([StatusBusca.PENDENTE, StatusBusca.EM_ANDAMENTO]),
    ).limit(1)).first() is not None


def status_da_busca_to_dict(status: StatusDaBusca) -> dict:
    return {
        "estado": status.estado,
        "atualizado_em": status.atualizado_em.isoformat() if status.atualizado_em else None,
        "desde": status.desde.isoformat() if status.desde else None,
        "advogados_afetados": _nomeadas(status.advogados_afetados),
        "oabs_invalidas": _nomeadas(status.oabs_invalidas),
    }


def _nomeadas(oabs: Iterable[OabDeAdvogado]) -> list[dict]:
    return [{"nome": item.nome, "oab": str(item.oab or item.informada)} for item in oabs]
