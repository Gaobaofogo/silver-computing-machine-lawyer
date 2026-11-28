"""0002 — flag `ativo` em `users` (issue 04c).

Adiciona a coluna `ativo BOOLEAN NOT NULL DEFAULT TRUE` em `users`.
Usuários existentes permanecem ativos após a aplicação.

Downgrade(): remove a coluna `ativo`.

NÃO APLICAR automaticamente — aguardar revisão humana (issue 04c).
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002"
down_revision: Optional[str] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {col["name"] for col in sa.inspect(op.get_bind()).get_columns("users")}
    if "ativo" not in columns:
        op.add_column(
            "users",
            sa.Column("ativo", sa.Boolean(), nullable=False, server_default=sa.true()),
        )


def downgrade() -> None:
    columns = {col["name"] for col in sa.inspect(op.get_bind()).get_columns("users")}
    if "ativo" in columns:
        op.drop_column("users", "ativo")
