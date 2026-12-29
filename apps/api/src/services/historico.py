"""Histórico do Processo no DJEN: quando a busca pelo número é pedida e em que pé está
(spec publicacoes-djen). A API só põe a busca na fila; quem fala com o DJEN é o worker."""
import re
from typing import Literal

from sqlmodel import Session, select

from apps.api.src.models.processo import Processo
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca

EstadoDoHistorico = Literal["aguardando", "concluida", "falhou"]

_ESTADOS: dict[StatusBusca, EstadoDoHistorico] = {
    StatusBusca.PENDENTE: "aguardando",
    StatusBusca.EM_ANDAMENTO: "aguardando",
    StatusBusca.CONCLUIDA: "concluida",
    StatusBusca.FALHOU: "falhou",
}


def _digitos(numero: str | None) -> str:
    return re.sub(r"[^0-9]", "", numero or "")


def ao_gravar_numero(session: Session, processo: Processo, numero_anterior: str | None) -> None:
    """O que a troca do número exige, sem commit: cabe no de quem grava o Processo.

    Só os dígitos contam: mudar o formato, ou salvar outro campo, não é troca. Número
    antigo fora do padrão CNJ não é buscável.
    """
    numero = _digitos(processo.numero_processo)
    if numero == _digitos(numero_anterior):
        return
    if len(numero) == 20:
        session.flush()  # a chave estrangeira da busca exige o Processo antes
        session.add(BuscaDjen(
            tipo=TipoBusca.PROCESSO, alvo=numero, processo_id=processo.processo_id,
            origem=OrigemBusca.NUMERO_NOVO, escritorio_id=processo.id_escritorio))


def estado_do_historico(session: Session, processo: Processo) -> EstadoDoHistorico | None:
    """Estado da última busca pelo número atual, ou None se nenhuma foi pedida."""
    status = session.exec(
        select(BuscaDjen.status)
        .where(BuscaDjen.tipo == TipoBusca.PROCESSO,
               BuscaDjen.processo_id == processo.processo_id,
               BuscaDjen.alvo == _digitos(processo.numero_processo))
        .order_by(BuscaDjen.created_at.desc())
        .limit(1)
    ).first()
    return _ESTADOS[status] if status else None
