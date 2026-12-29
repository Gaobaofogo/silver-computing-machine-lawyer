"""Calendário do sistema: o "hoje" das regras de negócio.

Regras que dependem da data (Processos parados, Novos processos por mês)
usam `hoje()` em vez de `date.today()`, para que o dia seja o do escritório
(America/Sao_Paulo) e os testes possam congelá-lo com
`monkeypatch.setattr(calendario, "hoje", lambda: date(...))`. O que depende da
hora (busca no DJEN) usa `agora()`, congelável do mesmo jeito.
"""
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("America/Sao_Paulo")


def agora() -> datetime:
    """Data e hora atuais em America/Sao_Paulo."""
    return datetime.now(FUSO)


def agora_utc() -> datetime:
    """O mesmo instante de `agora()` em UTC, como as datas são gravadas no banco."""
    return agora().astimezone(timezone.utc)


def hoje() -> date:
    """Data atual em America/Sao_Paulo."""
    return agora().date()
