"""User schemas (Issue 04d) — criação e saída pública sem senha_hash.

UserOut inclui `user_id` (UUID) e os campos de OAB (`oab_numero`, `oab_uf`)
para permitir resolução login→UUID e checagem de OAB no frontend
(issues 01 e 03 de associar-usuario-escritorio).
"""
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from apps.api.src.models.auth import Role
from apps.api.src.schemas.vinculo import VinculoEscritorioOut

__all__ = ["OabDoUsuario", "OabsUpdate", "UserCreate", "UserCriadoOut", "UserOut"]


class OabDoUsuario(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)

    numero: str = Field(max_length=30)
    uf: str = Field(max_length=2)


class OabInformada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    numero: str = Field(max_length=20)
    uf: str


class OabsUpdate(BaseModel):
    """Corpo de `PUT /users/{id}/oabs`. Substitui tudo, então nada é opcional; a OAB
    principal nula é nenhuma. O formato é conferido em `services/oabs_do_usuario.py`."""
    model_config = ConfigDict(extra="forbid")

    oab_numero: Optional[str] = Field(max_length=20)
    oab_uf: Optional[str]
    oabs_suplementares: list[OabInformada]


class UserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    login: str = Field(min_length=1, max_length=120)
    nome: str = Field(min_length=1, max_length=200)
    role: str
    password: str
    # Obrigatório: a falta vira o 422 `escritorio obrigatorio` em `services/usuario.py`.
    escritorio_id: Optional[UUID] = None
    oab_numero: Optional[str] = Field(default=None, max_length=20)
    oab_uf: Optional[str] = Field(default=None, pattern=r"^[A-Za-z]{2}$")

    @field_validator("oab_numero")
    @classmethod
    def strip_oab_numero(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if not v:
            raise ValueError("oab_numero nao pode ficar em branco")
        return v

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
    oabs_suplementares: list[OabDoUsuario] = []


class UserCriadoOut(UserOut):
    """Resposta de `POST /users`: o User criado e o Vínculo feito junto."""

    vinculo: VinculoEscritorioOut

    @classmethod
    def from_models(cls, user, vinculo) -> "UserCriadoOut":
        return cls(
            user_id=user.user_id, login=user.login, nome=user.nome, role=user.role.value,
            ativo=user.ativo, oab_numero=user.oab_numero, oab_uf=user.oab_uf,
            vinculo=VinculoEscritorioOut.model_validate(vinculo, from_attributes=True),
        )
