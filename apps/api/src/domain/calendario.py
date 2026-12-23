"""Calendário do sistema: o "hoje" das regras de negócio.

Regras que dependem da data (Processos parados, Novos processos por mês)
usam `hoje()` em vez de `date.today()`, para que o dia seja o do escritório
(America/Sao_Paulo) e os testes possam congelá-lo com
`monkeypatch.setattr(calendario, "hoje", lambda: date(...))`.
"""
from datetime import date, datetime
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("America/Sao_Paulo")


def hoje() -> date:
    """Data atual em America/Sao_Paulo."""
    return datetime.now(FUSO).date()
