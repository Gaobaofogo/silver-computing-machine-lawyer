"""0010 — Quem já abriu cada Publicação (spec publicacoes-djen).

Cria `publicacao_leituras`, única por Publicação e usuário. Excluir uma Publicação
exclui as suas leituras.

Idempotente: só cria a tabela se ela não existir (o `create_all` da 0001 ou de
`init_db()` pode tê-la criado antes).

Downgrade(): remove a tabela e o que há nela.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010"
down_revision: Optional[str] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABELA = "publicacao_leituras"


def _existe() -> bool:
    return _TABELA in sa.inspect(op.get_bind()).get_table_names()


def upgrade() -> None:
    if _existe():
        return
    op.create_table(
        _TABELA,
        sa.Column("leitura_id", sa.Uuid(), primary_key=True),
        sa.Column("publicacao_id", sa.Uuid(),
                  sa.ForeignKey("publicacoes.publicacao_id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("lida_em", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("publicacao_id", "user_id", name="uq_publicacao_leitura_user"),
    )


def downgrade() -> None:
    if _existe():
        op.drop_table(_TABELA)
