"""Schema Pydantic — Escritório (ADR-0008)."""
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator
import re

CNPJ_REGEX = r"^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$"


class EscritorioSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    razao_social: str = Field(min_length=2, max_length=100)
    nome_fantasia: str = Field(min_length=2, max_length=100)
    cnpj: str
    endereco: str = Field(min_length=3, max_length=200)
    telefone: str | None = Field(default=None, min_length=8, max_length=20)
    email: str | None = Field(default=None, min_length=5, max_length=120)
    responsavel_id: UUID

    @field_validator("cnpj")
    @classmethod
    def validar_cnpj(cls, v: str) -> str:
        v = v.strip()
        if not re.match(CNPJ_REGEX, v):
            raise ValueError("CNPJ fora do padrão 99.999.999/9999-99")
        return v

    @field_validator("email")
    @classmethod
    def validar_email(cls, v: str | None) -> str | None:
        if v is not None and "@" not in v:
            raise ValueError("email inválido")
        return v