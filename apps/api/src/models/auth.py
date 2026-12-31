"""Modelo Auth — User e Role (ADR-0006/0007/0008).

- Role: advogado (acesso completo, exceto gestão de usuários), assistente (sem valor_causa), admin (tudo).
- Administrador no UI, role code `admin` no banco/JWT — convenção ADR-0001.
- OAB (inscrição na OAB) é um Value Object no User, exigido para atuação como advogado (criação de vínculo advogado).
- `OabSuplementar`: as outras OABs do User, usadas só na busca de Publicações. Os documentos imprimem a principal,
  que fica no User.
"""
from datetime import datetime, time, timezone
import enum
from uuid import UUID, uuid4

from sqlalchemy import Column, ForeignKey, UniqueConstraint
from sqlmodel import Field, SQLModel


class Role(str, enum.Enum):
    ADVOGADO = "advogado"
    ASSISTENTE = "assistente"
    ADMIN = "admin"


class User(SQLModel, table=True):
    __tablename__ = "users"

    user_id: UUID = Field(default_factory=uuid4, primary_key=True)
    login: str = Field(min_length=3, max_length=80, unique=True, index=True)
    nome: str = Field(min_length=2, max_length=120)
    role: Role
    senha_hash: str = Field(min_length=60, max_length=200)  # bcrypt digest ~60 chars
    oab_numero: str | None = Field(default=None, max_length=20, index=True)
    oab_uf: str | None = Field(default=None, max_length=2, index=True)
    # Hora da busca diária no DJEN, em São Paulo. Vazia: a padrão de `domain/agenda_da_busca.py`.
    hora_busca: time | None = Field(default=None)
    # A última mudança da hora, como em `domain/agenda_da_busca.py::Agenda`. Vazios: não houve.
    hora_busca_desde: datetime | None = Field(default=None)
    hora_busca_anterior_em: datetime | None = Field(default=None)
    hora_busca_penultima_em: datetime | None = Field(default=None)
    hora_busca_antepenultima_em: datetime | None = Field(default=None)
    busca_extra_em: datetime | None = Field(default=None)
    ativo: bool = Field(default=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column_kwargs={"onupdate": lambda: datetime.now(timezone.utc)},
    )
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column_kwargs={"onupdate": lambda: datetime.now(timezone.utc)},
    )


class OabSuplementar(SQLModel, table=True):
    __tablename__ = "oabs_suplementares"
    __table_args__ = (UniqueConstraint("user_id", "numero", "uf", name="uq_oab_suplementar_user"),)

    oab_id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(sa_column=Column(
        ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False))
    # Na forma normal (`domain/oab.py`), com que a restrição de unicidade compara.
    numero: str = Field(max_length=30)
    uf: str = Field(max_length=2)
