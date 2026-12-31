"""A Hora da busca de um advogado e a troca dela (spec hora-da-busca-djen). O que a troca
faz é decidido em `domain/agenda_da_busca.py`; aqui só se lê e grava."""
from datetime import datetime, time
from uuid import UUID

from sqlalchemy import func
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.models.auth import User
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, TipoBusca
from apps.api.src.services.publicacao import agenda_de, oabs_dos_advogados


def muda_hora(session: Session, user_id: UUID, hora: time) -> None:
    # Duas trocas ao mesmo tempo: a segunda espera aqui e já parte da primeira.
    user = session.get(User, user_id, with_for_update=True, populate_existing=True)
    agora = calendario.agora()
    agenda = agenda_de(user)
    nova = agenda.muda(hora, agora, _ultima_busca(session, user_id))
    if nova != agenda:
        user.hora_busca = nova.hora
        user.hora_busca_desde = nova.desde
        user.hora_busca_anterior_em = nova.anterior_em
        user.hora_busca_penultima_em = nova.penultima_em
    session.commit()


def _ultima_busca(session: Session, user_id: UUID) -> datetime | None:
    """Quando a última busca automática das OABs da pessoa entrou na fila. A de uma OAB basta: o
    worker cria as de todas juntas."""
    oabs = {str(item.oab) for item in oabs_dos_advogados(session)
            if item.user_id == user_id and item.oab is not None}
    return session.exec(select(func.max(BuscaDjen.created_at)).where(
        BuscaDjen.tipo == TipoBusca.OAB, BuscaDjen.origem == OrigemBusca.AUTOMATICA,
        BuscaDjen.alvo.in_(oabs))).one()
