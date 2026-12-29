"""Filtros de Publicações, comuns à lista e a tudo o que age sobre "as filtradas"."""
from datetime import date
import enum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, model_validator


class SituacaoPublicacao(str, enum.Enum):
    PENDENTES = "pendentes"
    TRATADAS = "tratadas"
    CANCELADAS = "canceladas"
    TODAS = "todas"


class FiltrosPublicacoes(BaseModel):
    """Os filtros de `GET /publicacoes`, com os nomes que têm no endereço.

    Serve como query string e como corpo JSON; valor inválido → 422. Os filtros se
    somam, e texto vazio ou só com espaços não filtra. Quem os aplica é
    `select_filtradas` (`infra/publicacoes.py`).
    """
    model_config = ConfigDict(frozen=True, str_strip_whitespace=True)

    situacao: SituacaoPublicacao = SituacaoPublicacao.PENDENTES
    nao_lidas: bool = False
    """Só as pendentes que o usuário não abriu."""
    minhas: bool = False
    """Só as que citam uma das OABs do usuário."""
    tipo: str | None = None
    """Parte do tipo."""
    tribunal: str | None = None
    """Sigla inteira: "TRT1" não traz as do TRT10."""
    data_de: date | None = None
    data_ate: date | None = None
    busca: str | None = None
    """Palavras do texto limpo ou número do Processo, com ou sem pontuação; todas precisam aparecer."""
    processo_id: UUID | None = None

    @model_validator(mode="after")
    def _periodo_em_ordem(self):
        if self.data_de and self.data_ate and self.data_de > self.data_ate:
            raise ValueError("data_de nao pode ser maior que data_ate")
        return self
