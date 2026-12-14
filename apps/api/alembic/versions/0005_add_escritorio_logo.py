"""0005 — logo do Escritório (chave no armazenamento de objetos, ADR-0013).

Adiciona `escritorios.logo` (VARCHAR(200), nullable): guarda a chave do objeto
(`escritorios/<escritorio_id>/logo`), nunca os bytes. Escritórios existentes
ficam sem logo.

Idempotente: só cria a coluna se ela não existir (bases já criadas por
`create_all`). Downgrade remove a coluna (os objetos no storage não são
apagados).
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005"
down_revision: Optional[str] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _colunas() -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns("escritorios")}


def upgrade() -> None:
    if "logo" not in _colunas():
        op.add_column("escritorios", sa.Column("logo", sa.String(length=200), nullable=True))


def downgrade() -> None:
    if "logo" in _colunas():
        op.drop_column("escritorios", "logo")
