"""Pedido de "Buscar agora" (specs publicacoes-djen e hora-da-busca-djen): um advogado pede
uma busca das próprias OABs. Só põe buscas na fila; quem fala com o DJEN é o worker
(ADR-0016)."""
from datetime import datetime, timedelta
from math import ceil
from uuid import UUID

from sqlalchemy import func
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.models.auth import User
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, TipoBusca
from apps.api.src.services.djen import busca_ligada
from apps.api.src.services.publicacao import oabs_dos_advogados

INTERVALO = timedelta(minutes=15)  # entre dois pedidos da mesma pessoa, em qualquer Escritório


class BuscaIndisponivel(Exception):
    """Não há como buscar: a busca está desligada ou a pessoa não tem OAB válida."""


class PedidoRecente(Exception):
    """Ainda não passou o `INTERVALO` desde o último pedido da pessoa."""

    def __init__(self, falta: timedelta):
        self.segundos = ceil(falta.total_seconds())
        minutos = ceil(self.segundos / 60)
        super().__init__(
            "Uma busca já foi pedida há pouco. "
            f"Aguarde {minutos} minuto{'s' if minutos > 1 else ''} para pedir outra.")


def disponivel_em(session: Session, user_id: UUID) -> datetime | None:
    """Quando a pessoa pode pedir de novo; None se já pode."""
    ultimo = session.exec(select(func.max(BuscaDjen.created_at)).where(
        BuscaDjen.origem == OrigemBusca.BUSCAR_AGORA,
        BuscaDjen.user_id == user_id)).one()
    if ultimo is None or ultimo + INTERVALO <= calendario.agora():
        return None
    return ultimo + INTERVALO


def pede_busca(session: Session, escritorio_id: UUID, user_id: UUID) -> None:
    """Põe na fila uma busca para cada OAB válida da pessoa, que pede como advogada do
    Escritório."""
    if not busca_ligada():
        raise BuscaIndisponivel("A busca de publicações está desligada nesta instalação.")
    # Dois pedidos ao mesmo tempo: o segundo espera aqui e já vê o primeiro.
    session.get(User, user_id, with_for_update=True)
    oabs = {str(item.oab) for item in oabs_dos_advogados(session, escritorio_id)
            if item.user_id == user_id and item.oab is not None}
    if not oabs:
        raise BuscaIndisponivel("Você não tem uma OAB válida cadastrada.")
    livre_em = disponivel_em(session, user_id)
    agora = calendario.agora_utc()
    if livre_em is not None:
        raise PedidoRecente(livre_em - agora)
    session.add_all(
        BuscaDjen(tipo=TipoBusca.OAB, alvo=oab, origem=OrigemBusca.BUSCAR_AGORA,
                  escritorio_id=escritorio_id, user_id=user_id,
                  created_at=agora, proxima_tentativa_em=agora)
        for oab in sorted(oabs))
    session.commit()
