"""0003 — campos opcionais de Cliente (profissao, ctps, serie, pis_pasep, rg, orgao).

Adiciona as colunas opcionais VARCHAR adicionadas ao ClienteSchema/Cliente
model (ticket 05 / ciclo observacoes) que faltaram na migração do banco
PostgreSQL, causando erro 500 na criação de cliente via POST /clientes
(coluna inexistente: `profissao` of relation "clientes" does not exist).

Downgrade(): remove as colunas adicionadas.

Idempotente: só cria as colunas que não existirem (compatível com bases já
migradas e instâncias novas em bootstrap).

NÃO APLICAR automaticamente — aguardar revisão humana.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003"
down_revision: Optional[str] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_COLUMNS: tuple[tuple[str, str, Optional[int]], ...] = (
    ("profissao", "profissao", 100),
    ("ctps", "ctps", 20),
    ("serie", "serie", 20),
    ("pis_pasep", "pis_pasep", 20),
    ("rg", "rg", 20),
    ("orgao", "orgao", 20),
)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {c["name"] for c in inspector.get_columns("clientes")}
    for column_name, ddl_name, length in _COLUMNS:
        if column_name in existing:
            continue
        op.add_column(
            "clientes",
            sa.Column(ddl_name, sa.String(length=length), nullable=True),
        )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {c["name"] for c in inspector.get_columns("clientes")}
    for column_name, ddl_name, _length in reversed(_COLUMNS):
        if column_name not in existing:
            continue
        op.drop_column("clientes", ddl_name)
