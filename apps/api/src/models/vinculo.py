"""Modelo VinculoEscritorio — associação N:N entre User e Escritório (ADR-0008).

Registra userId, escritorioId e role (advogado|assistente).
O admin global NÃO aparece no vínculo — é permissão de criação/administração, não de atuação.
Unicidade: (user_id, escritorio_id).
"""
from datetime import datetime
from uuid import UUID, uuid4

from sqlmodel import Field, SQLModel
from sqlalchemy import UniqueConstraint, Index

from apps.api.src.domain import calendario


class PapelVinculo(str):
    ADVOGADO = "advogado"
    ASSISTENTE = "assistente"


class VinculoEscritorio(SQLModel, table=True):
    __tablename__ = "vinculos_escritorio"
    __table_args__ = (UniqueConstraint("user_id", "escritorio_id", name="uq_vinculo_user_escritorio"),)

    vinculo_id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(index=True)
    escritorio_id: UUID = Field(index=True)
    role: str = Field(max_length=20)  # advogado | assistente
    created_at: datetime = Field(default_factory=lambda: calendario.agora_utc())
