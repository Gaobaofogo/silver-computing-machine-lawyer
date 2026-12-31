from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from apps.api.src.domain.filtros_publicacoes import FiltrosPublicacoes

__all__ = ["MudarHoraDaBusca", "TratarEmLote", "TratarPublicacao"]


class MudarHoraDaBusca(BaseModel):
    """Corpo de `PUT /publicacoes/busca/hora`, com a hora no formato "HH:MM"."""
    model_config = ConfigDict(extra="forbid")

    hora: Annotated[str, StringConstraints(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")]


class TratarPublicacao(BaseModel):
    """Corpo de `POST /publicacoes/{id}/tratar`. Nota em branco é nota nenhuma."""
    model_config = ConfigDict(extra="forbid")

    nota: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None = None

    @field_validator("nota")
    @classmethod
    def _em_branco_e_nenhuma(cls, v: str | None) -> str | None:
        return v or None


class _FiltrosDoLote(FiltrosPublicacoes):
    """Os da lista. Nome desconhecido é erro: ignorado, a ação alcançaria mais do que o pedido."""
    model_config = ConfigDict(extra="forbid")


class TratarEmLote(BaseModel):
    """Corpo de `POST /publicacoes/tratar-em-lote`: ou `ids`, ou `filtros` com o `total`
    que a pessoa viu na lista."""
    model_config = ConfigDict(extra="forbid")

    # Texto, e não UUID: malformado recebe o mesmo 404 de um id que não existe.
    ids: Annotated[list[str], Field(min_length=1, max_length=100)] | None = None
    filtros: _FiltrosDoLote | None = None
    total: Annotated[int, Field(ge=0)] | None = None

    @model_validator(mode="after")
    def _um_modo_so(self):
        por_ids = self.ids is not None and self.filtros is None and self.total is None
        por_filtros = self.ids is None and self.filtros is not None and self.total is not None
        if not (por_ids or por_filtros):
            raise ValueError("informe ids, ou filtros e total")
        return self
