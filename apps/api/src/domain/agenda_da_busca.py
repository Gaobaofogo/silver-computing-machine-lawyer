"""Agenda da busca diária no DJEN (ADR-0016, emenda; spec hora-da-busca-djen).

O único lugar que faz contas com a Hora da busca: o worker e o status perguntam aqui, ou
um buscaria numa hora e o outro avisaria do atraso em outra. Não usa o banco nem o DJEN.

A unidade não é o dia, e sim a última vez que a hora chegou, que pode ter sido ontem.
"""
from datetime import datetime, time, timedelta

from apps.api.src.domain.calendario import FUSO

HORA_PADRAO = time(5, 0)
PRAZO = timedelta(hours=3)  # para terminar a busca do dia, ou a primeira de uma OAB nova


def ultima_devida(hora: time, agora: datetime) -> datetime:
    """A última vez que a hora chegou, incluindo agora."""
    agora = agora.astimezone(FUSO)
    de_hoje = datetime.combine(agora.date(), hora, FUSO)
    return de_hoje if agora >= de_hoje else de_hoje - timedelta(days=1)


def proxima(hora: time, agora: datetime) -> datetime:
    """A próxima vez que a hora chega, depois de agora."""
    return ultima_devida(hora, agora) + timedelta(days=1)


def concluida_desde(hora: time, agora: datetime) -> datetime:
    """A última busca precisa ter terminado a partir daqui: a vez mais recente cujo prazo
    já acabou."""
    return ultima_devida(hora, agora - PRAZO)


def prazo_da_primeira(desde: datetime) -> datetime:
    """Até quando a primeira busca de um Vínculo ou OAB, criado em `desde`, pode terminar."""
    return desde + PRAZO
