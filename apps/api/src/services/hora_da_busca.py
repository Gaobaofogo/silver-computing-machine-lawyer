"""A Hora da busca de um advogado e a troca dela (spec hora-da-busca-djen). O que a troca
faz é decidido em `domain/agenda_da_busca.py`; aqui só se lê e grava."""
from datetime import datetime, time, timezone
from uuid import UUID

from sqlalchemy import and_, func, or_
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.models.auth import User
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, TipoBusca
from apps.api.src.services.djen import busca_ligada
from apps.api.src.services.publicacao import agenda_de, oabs_dos_advogados


def muda_hora(session: Session, escritorio_id: UUID, user_id: UUID, hora: time) -> None:
    """Salva a hora. Se a mudança pede uma busca agora, põe na fila, no mesmo commit, uma para
    cada OAB válida da pessoa, pedidas no Escritório."""
    # Duas trocas ao mesmo tempo: a segunda espera aqui e já parte da primeira. O worker usa a
    # mesma trava para criar a busca do dia.
    user = session.get(User, user_id, with_for_update=True, populate_existing=True)
    agora = calendario.agora()
    oabs = {str(item.oab) for item in oabs_dos_advogados(session)
            if item.user_id == user_id and item.oab is not None}
    agenda = agenda_de(user)
    nova = agenda.muda(hora, agora, _ultima_busca(session, user_id, oabs))
    if nova != agenda:
        user.hora_busca = nova.hora
        user.hora_busca_desde = nova.desde
        user.hora_busca_anterior_em = nova.anterior_em
        user.hora_busca_penultima_em = nova.penultima_em
        user.hora_busca_antepenultima_em = nova.antepenultima_em
        user.busca_extra_em = nova.extra_em
        if nova.ultima_devida(agora) is not None and busca_ligada():
            # `created_at` é o mesmo instante da devida: é o que a faz contar como a do dia.
            em_utc = agora.astimezone(timezone.utc)
            session.add_all(
                BuscaDjen(tipo=TipoBusca.OAB, alvo=oab, origem=OrigemBusca.HORA_ALTERADA,
                          escritorio_id=escritorio_id, user_id=user_id,
                          created_at=em_utc, proxima_tentativa_em=em_utc)
                for oab in sorted(oabs))
    session.commit()


def _ultima_busca(session: Session, user_id: UUID, oabs: set[str]) -> datetime | None:
    """Quando a última busca do dia da pessoa entrou na fila: a automática das suas `oabs` ou a
    que uma mudança dela pediu. A de uma OAB basta: as de todas são criadas juntas."""
    return session.exec(select(func.max(BuscaDjen.created_at)).where(
        BuscaDjen.tipo == TipoBusca.OAB,
        or_(and_(BuscaDjen.origem == OrigemBusca.AUTOMATICA, BuscaDjen.alvo.in_(oabs)),
            and_(BuscaDjen.origem == OrigemBusca.HORA_ALTERADA, BuscaDjen.user_id == user_id)),
    )).one()
