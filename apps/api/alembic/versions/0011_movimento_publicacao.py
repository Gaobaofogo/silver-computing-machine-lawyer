"""0011 — Movimentação do DJEN aponta para a sua Publicação (spec publicacoes-djen).

Acrescenta `movimentos_processuais.publicacao_id`, opcional e única. Vazio quer dizer
digitada por alguém: as Movimentações que já existem ficam assim, e as Publicações já
gravadas não ganham Movimentação. Excluir uma Publicação exclui a sua Movimentação.

Idempotente: coluna, chave estrangeira e índice só são criados se não existirem (o
`create_all` da 0001 ou de `init_db()` pode tê-los criado antes).

Downgrade(): remove a coluna. As Movimentações do DJEN continuam na linha do tempo, sem
nada que as distinga das digitadas.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0011"
down_revision: Optional[str] = "0010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABELA = "movimentos_processuais"
_COLUNA = "publicacao_id"
_INDICE = "ix_movimentos_processuais_publicacao_id"
_FK = "movimentos_processuais_publicacao_id_fkey"  # o nome que o Postgres dá no create_all


def _tem_coluna() -> bool:
    return _COLUNA in {c["name"] for c in sa.inspect(op.get_bind()).get_columns(_TABELA)}


def _tem_fk() -> bool:
    return any(f["constrained_columns"] == [_COLUNA]
               for f in sa.inspect(op.get_bind()).get_foreign_keys(_TABELA))


def _tem_indice() -> bool:
    return _INDICE in {i["name"] for i in sa.inspect(op.get_bind()).get_indexes(_TABELA)}


def upgrade() -> None:
    if not _tem_coluna():
        op.add_column(_TABELA, sa.Column(_COLUNA, sa.Uuid(), nullable=True))
    if not _tem_fk():
        # batch: o SQLite só acrescenta chave estrangeira recriando a tabela.
        with op.batch_alter_table(_TABELA) as tabela:
            tabela.create_foreign_key(_FK, "publicacoes", [_COLUNA], ["publicacao_id"],
                                      ondelete="CASCADE")
    if not _tem_indice():
        op.create_index(_INDICE, _TABELA, [_COLUNA], unique=True)


def downgrade() -> None:
    if _tem_indice():
        op.drop_index(_INDICE, table_name=_TABELA)
    if _tem_coluna():
        with op.batch_alter_table(_TABELA) as tabela:
            tabela.drop_column(_COLUNA)
