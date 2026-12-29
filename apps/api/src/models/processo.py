from decimal import Decimal
from datetime import date, datetime, timezone
from uuid import UUID, uuid4
import enum
from typing import Optional

from sqlalchemy import Column, ForeignKey
from sqlmodel import SQLModel, Field


class Area(str, enum.Enum):
    TRABALHISTA = "Trabalhista"
    CIVEL = "Civel"
    PREVIDENCIARIO = "Previdenciario"
    TRIBUTARIO = "Tributario"
    PENAL = "Penal"


class Rito(str, enum.Enum):
    ORDINARIO = "Ordinario"
    SUMARIO = "Sumario"
    ESPECIAL = "Especial"


class StatusProcesso(str, enum.Enum):
    CADASTRADO = "Cadastrado"
    EM_ANDAMENTO = "Em Andamento"
    CONCLUIDO = "Concluido"
    ARQUIVADO = "Arquivado"


STATUS_ATIVOS = frozenset({StatusProcesso.CADASTRADO, StatusProcesso.EM_ANDAMENTO})
"""Status de um Processo ativo (glossário)."""


class MovimentoProcessual(SQLModel, table=True):
    """Movimento processual — entidade interna ao agregado Processo."""

    __tablename__ = "movimentos_processuais"

    movimento_id: UUID = Field(default_factory=uuid4, primary_key=True)
    processo_id: UUID = Field(index=True)
    data_movimento: date
    tipo: str = Field(min_length=2, max_length=50)
    descricao: str | None = Field(default=None, min_length=2, max_length=2000)
    status_anterior: StatusProcesso | None = Field(default=None)
    status_novo: StatusProcesso | None = Field(default=None)
    # Publicação que gerou esta Movimentação do DJEN; vazio = digitada por alguém.
    publicacao_id: UUID | None = Field(default=None, sa_column=Column(
        ForeignKey("publicacoes.publicacao_id", ondelete="CASCADE"),
        nullable=True, unique=True, index=True))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column_kwargs={"onupdate": lambda: datetime.now(timezone.utc)},
    )


class Processo(SQLModel, table=True):
    __tablename__ = "processos"

    processo_id: UUID = Field(default_factory=uuid4, primary_key=True)
    id_cliente: UUID = Field(index=True)
    id_escritorio: UUID = Field(index=True)  # vínculo com o escritório (tenant)
    id_reclamado: UUID = Field(index=True)
    numero_processo: Optional[str] = Field(default=None, index=True)
    data_autua: Optional[date] = Field(default=None, index=True)
    valor_causa: Decimal = Field(default=Decimal("0.00"), max_digits=10, decimal_places=2, index=True)
    id_area: Area = Field()
    id_rito: Rito = Field()
    status: StatusProcesso = Field(default=StatusProcesso.CADASTRADO)
    observacao: Optional[str] = Field(default=None, min_length=2, max_length=2000)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column_kwargs={"onupdate": lambda: datetime.now(timezone.utc)},
    )
