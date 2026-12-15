"""User schemas (Issue 04d) — criação e saída pública sem senha_hash.

UserOut inclui `user_id` (UUID) e os campos de OAB (`oab_numero`, `oab_uf`)
para permitir resolução login→UUID e checagem de OAB no frontend
(issues 01 e 03 de associar-usuario-escritorio).
"""
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from apps.api.src.models.auth import Role

__all__ = ["UserCreate", "UserOut"]

class UserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    login: str = Field(min_length=1, max_length=120)
    nome: str = Field(min_length=1, max_length=200)
    role: str
    password: str
    escritorio_id: Optional[UUID] = None
    oab_numero: Optional[str] = Field(default=None, max_length=20)
    oab_uf: Optional[str] = Field(default=None, pattern=r"^[A-Za-z]{2}$")

    @field_validator("oab_uf")
    @classmethod
    def upper_oab_uf(cls, v: Optional[str]) -> Optional[str]:
        return v.upper() if v is not None else v

    @field_validator("role")
    @classmethod
    def validate_role(cls, v: str) -> str:
        try:
            return Role(v).value
        except ValueError:
            raise ValueError("role invalido")

class UserOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: UUID
    login: str
    nome: str
    role: str
    ativo: bool
    oab_numero: Optional[str] = None
    oab_uf: Optional[str] = None
