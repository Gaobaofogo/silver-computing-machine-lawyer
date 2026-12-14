"""Modelo Escritório — entidade raiz do agrupamento de domínio (tenant).

Fronteira de isolamento (ADR-0008): todo dado sensível (Processo, CadastroCliente,
Reclamado, MovimentoProcessual) pertence a exatamente um Escritório.
Cada Escritório pertence a exatamente um Admin criador.
"""
from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlmodel import Field, SQLModel


class Cnpj:
    """Value Object CNPJ (formato 99.999.999/9999-99)."""
    def __init__(self, valor: str):
        import re
        v = (valor or "").strip()
        if not re.match(r"^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$", v):
            raise ValueError(f"CNPJ fora do padrão: {v!r}")
        self.valor = v

    def __str__(self):
        return self.valor

    def __repr__(self):
        return f"Cnpj({self.valor!r})"

    def __eq__(self, other):
        return isinstance(other, Cnpj) and self.valor == other.valor

    def __hash__(self):
        return hash(("Cnpj", self.valor))


class Escritorio(SQLModel, table=True):
    __tablename__ = "escritorios"

    escritorio_id: UUID = Field(default_factory=uuid4, primary_key=True)
    razao_social: str = Field(min_length=2, max_length=100)
    nome_fantasia: str = Field(min_length=2, max_length=100)
    cnpj: str = Field(index=True)
    endereco: str = Field(min_length=3, max_length=200)
    telefone: str | None = Field(default=None, min_length=8, max_length=20)
    email: str | None = Field(default=None, min_length=5, max_length=120)
    responsavel_id: UUID = Field(index=True)
    # Chave do logo no armazenamento de objetos (ADR-0013), nunca os bytes;
    # convenção `escritorios/<escritorio_id>/logo`. Nunca exposta na API.
    logo: str | None = Field(default=None, max_length=200)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column_kwargs={"onupdate": lambda: datetime.now(timezone.utc)},
    )