from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator

__all__ = ["TratarPublicacao"]


class TratarPublicacao(BaseModel):
    """Corpo de `POST /publicacoes/{id}/tratar`. Nota em branco é nota nenhuma."""
    model_config = ConfigDict(extra="forbid")

    nota: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None = None

    @field_validator("nota")
    @classmethod
    def _em_branco_e_nenhuma(cls, v: str | None) -> str | None:
        return v or None
