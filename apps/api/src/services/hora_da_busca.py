"""A Hora da busca de um advogado e a troca dela (spec hora-da-busca-djen). O que a troca
faz é decidido em `domain/agenda_da_busca.py`; aqui só se lê e grava."""
from datetime import datetime, time, timezone
from uuid import UUID

from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.models.auth import User
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, TipoBusca
from apps.api.src.services.djen import busca_ligada
from apps.api.src.services.publicacao import (
    OabDeAdvogado, agenda_de, grava_agenda, oabs_validas_de, pede_buscas,
)


def muda_hora(session: Session, escritorio_id: UUID, user_id: UUID, hora: time) -> None:
    """Salva a hora. Se a mudança pede uma busca agora, põe na fila, no mesmo commit, uma para
    cada OAB válida da pessoa, pedidas no Escritório."""
    # Duas trocas ao mesmo tempo: a segunda espera aqui e já parte da primeira. O worker usa a
    # mesma trava para criar a busca do dia.
    user = session.get(User, user_id, with_for_update=True, populate_existing=True)
    agora = calendario.agora()
    oabs = oabs_validas_de(session, user_id)
    agenda = agenda_de(user)
    feita = _foi_feita(session, oabs, agenda.devida_ate(agora))
    nova = agenda.muda(hora, agora, feita)
    if nova != agenda:
        grava_agenda(user, nova)
        if nova.ultima_devida(agora) is not None and busca_ligada():
            # Criadas no mesmo instante da devida: é o que as faz contar como as do dia.
            pede_buscas(session, oabs, OrigemBusca.HORA_ALTERADA, escritorio_id, user_id, agora)
    session.commit()


def _foi_feita(session: Session, oabs: list[OabDeAdvogado], devida: datetime) -> bool:
    """Se nenhuma das `oabs`, todas da mesma pessoa, espera ainda a busca que venceu em
    `devida`. A que a pessoa passou a ter depois não espera: a primeira dela é pedida à parte.
    Sem OAB válida, nada foi feito."""
    buscas = session.exec(select(BuscaDjen).where(
        BuscaDjen.tipo == TipoBusca.OAB,
        BuscaDjen.alvo.in_({str(item.oab) for item in oabs}),
        BuscaDjen.created_at >= devida.astimezone(timezone.utc))).all()
    return bool(oabs) and all(
        item.desde > devida
        or any(busca.alvo == str(item.oab) and item.vale_como_a_do_dia(busca) for busca in buscas)
        for item in oabs)
