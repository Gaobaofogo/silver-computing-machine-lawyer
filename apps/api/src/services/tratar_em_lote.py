"""Marcar várias Publicações como tratadas (spec publicacoes-djen): tudo ou nada."""
from uuid import UUID

from sqlmodel import Session

from apps.api.src.infra.publicacoes import ids_do_escritorio, ids_filtrados, tratar_publicacoes
from apps.api.src.schemas.publicacao import TratarEmLote


class PublicacaoNaoEncontrada(Exception):
    """Algum dos ids não é de uma Publicação do Escritório."""


class ListaMudou(Exception):
    """As filtradas já não são tantas quantas a pessoa viu."""


def trata_em_lote(session: Session, escritorio_id: str, user_id: str, pedido: TratarEmLote) -> int:
    """Marca as do pedido, por ids ou pelos filtros da lista, e devolve quantas mudaram."""
    ids: set[UUID] | None
    if pedido.ids is not None:
        ids = ids_do_escritorio(session, escritorio_id, pedido.ids)
        if ids is None:
            raise PublicacaoNaoEncontrada
    else:
        ids = ids_filtrados(session, escritorio_id, user_id, pedido.filtros)
        if len(ids) != pedido.total:
            raise ListaMudou
    return tratar_publicacoes(session, ids, user_id)
