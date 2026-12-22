"""Filtros de Processos já validados, comuns à lista e aos relatórios."""
import dataclasses
from datetime import date

from typing import Literal

from apps.api.src.models.processo import STATUS_ATIVOS, Area, Rito, StatusProcesso

ATIVOS = "ativos"
"""Valor do filtro `status` para os Processos ativos (Cadastrado ou Em Andamento)."""


@dataclasses.dataclass(frozen=True)
class FiltrosProcessos:
    """Filtros de `GET /processos` e `GET /reports/processos` já validados."""
    area: Area | None = None
    rito: Rito | None = None
    de: date | None = None
    ate: date | None = None
    id_cliente: str | None = None
    id_reclamado: str | None = None
    status: StatusProcesso | Literal["ativos"] | None = None
    sem_numero: bool = False

    def como_kwargs(self) -> dict:
        """Argumentos nomeados de `list_processos`."""
        return {
            "area": self.area, "rito": self.rito, "data_autuacao_de": self.de,
            "data_autuacao_ate": self.ate, "id_cliente": self.id_cliente,
            "id_reclamado": self.id_reclamado,
            "status": STATUS_ATIVOS if self.status == ATIVOS else self.status,
            "sem_numero": self.sem_numero,
        }
