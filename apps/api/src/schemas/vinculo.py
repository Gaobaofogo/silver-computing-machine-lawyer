"""Schema Pydantic — Vínculo Escritório (ADR-0008)."""
from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field


class VinculoEscritorioSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: UUID
    escritorio_id: UUID
    role: str = Field(min_length=1, max_length=20)


class VinculoEscritorioOut(BaseModel):
    vinculo_id: UUID
    user_id: UUID
    escritorio_id: UUID
    role: str