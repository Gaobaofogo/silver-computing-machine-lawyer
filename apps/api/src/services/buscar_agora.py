"""Pedido de "Buscar agora" (spec publicacoes-djen): só põe buscas na fila; quem fala
com o DJEN é o worker (ADR-0016)."""
from datetime import datetime, timedelta
from math import ceil
from uuid import UUID

from sqlalchemy import func
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, TipoBusca
from apps.api.src.services.djen import busca_ligada
from apps.api.src.services.publicacao import desde_por_oab, oabs_dos_advogados

INTERVALO = timedelta(minutes=15)  # entre dois pedidos do mesmo Escritório


class BuscaIndisponivel(Exception):
    """Não há como buscar: a busca está desligada ou não há OAB válida."""


class PedidoRecente(Exception):
    """Ainda não passou o `INTERVALO` desde o último pedido do Escritório."""

    def __init__(self, falta: timedelta):
        self.segundos = ceil(falta.total_seconds())
        minutos = ceil(self.segundos / 60)
        super().__init__(
            "Uma busca já foi pedida há pouco. "
            f"Aguarde {minutos} minuto{'s' if minutos > 1 else ''} para pedir outra.")


def disponivel_em(session: Session, escritorio_id: UUID) -> datetime | None:
    """Quando o Escritório pode pedir de novo; None se já pode."""
    ultimo = session.exec(select(func.max(BuscaDjen.created_at)).where(
        BuscaDjen.origem == OrigemBusca.BUSCAR_AGORA,
        BuscaDjen.escritorio_id == escritorio_id)).one()
    if ultimo is None or ultimo + INTERVALO <= calendario.agora():
        return None
    return ultimo + INTERVALO


def pede_busca(session: Session, escritorio_id: UUID) -> None:
    """Põe na fila uma busca para cada OAB válida do Escritório."""
    if not busca_ligada():
        raise BuscaIndisponivel("A busca de publicações está desligada nesta instalação.")
    # Dois pedidos ao mesmo tempo: o segundo espera aqui e já vê o primeiro.
    session.exec(select(Escritorio.escritorio_id).where(
        Escritorio.escritorio_id == escritorio_id).with_for_update()).first()
    oabs = desde_por_oab(oabs_dos_advogados(session, escritorio_id))
    if not oabs:
        raise BuscaIndisponivel("Nenhum advogado do escritório tem uma OAB válida cadastrada.")
    livre_em = disponivel_em(session, escritorio_id)
    agora = calendario.agora_utc()
    if livre_em is not None:
        raise PedidoRecente(livre_em - agora)
    session.add_all(
        BuscaDjen(tipo=TipoBusca.OAB, alvo=str(oab), origem=OrigemBusca.BUSCAR_AGORA,
                  escritorio_id=escritorio_id, created_at=agora, proxima_tentativa_em=agora)
        for oab in sorted(oabs))
    session.commit()
