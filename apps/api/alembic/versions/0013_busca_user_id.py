"""0013 — Quem pediu a busca no DJEN (spec hora-da-busca-djen).

Acrescenta `buscas_djen.user_id`, opcional. Vazio nas buscas automáticas e nas que já
existem: não se sabe quem as pediu.

Idempotente: a coluna e o índice só são criados se não existirem (o `create_all` da 0001
ou de `init_db()` pode tê-los criado antes).

Downgrade(): remove a coluna. As buscas ficam, só com o Escritório que as pediu.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0013"
down_revision: Optional[str] = "0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABELA = "buscas_djen"
_COLUNA = "user_id"
_INDICE = "ix_buscas_djen_user_id"


def _tem_coluna() -> bool:
    return _COLUNA in {c["name"] for c in sa.inspect(op.get_bind()).get_columns(_TABELA)}


def _tem_indice() -> bool:
    return _INDICE in {i["name"] for i in sa.inspect(op.get_bind()).get_indexes(_TABELA)}


def upgrade() -> None:
    if not _tem_coluna():
        op.add_column(_TABELA, sa.Column(_COLUNA, sa.Uuid(), nullable=True))
    if not _tem_indice():
        op.create_index(_INDICE, _TABELA, [_COLUNA])


def downgrade() -> None:
    if _tem_indice():
        op.drop_index(_INDICE, table_name=_TABELA)
    if _tem_coluna():
        with op.batch_alter_table(_TABELA) as tabela:
            tabela.drop_column(_COLUNA)
