"""0012 — OABs suplementares de um usuário (spec publicacoes-djen).

Cria `oabs_suplementares`, única por usuário, número e UF. A OAB principal continua
em `users`.

Idempotente: só cria a tabela se ela não existir (o `create_all` da 0001 ou de
`init_db()` pode tê-la criado antes).

Downgrade(): remove a tabela e o que há nela.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0012"
down_revision: Optional[str] = "0011"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABELA = "oabs_suplementares"


def _existe() -> bool:
    return _TABELA in sa.inspect(op.get_bind()).get_table_names()


def upgrade() -> None:
    if _existe():
        return
    op.create_table(
        _TABELA,
        sa.Column("oab_id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(),
                  sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("numero", sa.String(30), nullable=False),
        sa.Column("uf", sa.String(2), nullable=False),
        sa.UniqueConstraint("user_id", "numero", "uf", name="uq_oab_suplementar_user"),
    )


def downgrade() -> None:
    if _existe():
        op.drop_table(_TABELA)
