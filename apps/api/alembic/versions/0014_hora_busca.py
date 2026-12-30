"""0014 — Hora da busca de cada usuário (spec hora-da-busca-djen).

Acrescenta `users.hora_busca`, opcional: a hora da busca diária no DJEN, no horário de
São Paulo. Vazia, vale 05:00; é como ficam os usuários que já existem.

Idempotente: a coluna só é criada se não existir (o `create_all` da 0001 ou de
`init_db()` pode tê-la criado antes).

Downgrade(): remove a coluna. Todos voltam às 05:00.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0014"
down_revision: Optional[str] = "0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _tem_coluna() -> bool:
    return "hora_busca" in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}


def upgrade() -> None:
    if not _tem_coluna():
        op.add_column("users", sa.Column("hora_busca", sa.Time(), nullable=True))


def downgrade() -> None:
    if _tem_coluna():
        op.drop_column("users", "hora_busca")
