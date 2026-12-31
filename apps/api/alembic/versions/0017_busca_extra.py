"""0017 — A busca extra de cada usuário (spec hora-da-busca-djen).

Acrescenta a `users` dois instantes opcionais: `busca_extra_em`, quando é a busca extra da
última mudança de hora, vazio se ela não precisou de uma, e `hora_busca_antepenultima_em`, a
devida antes de `hora_busca_penultima_em`: com a extra, as duas últimas podem estar ainda no
prazo, e só a terceira diz se já havia atraso. Os usuários que já existem ficam com os dois vazios.

Idempotente: cada coluna só é criada se não existir (o `create_all` da 0001 ou de
`init_db()` pode tê-las criado antes).

Downgrade(): remove as duas colunas. Uma extra que ainda não chegou deixa de existir; a hora
nova começa quando já ia começar.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0017"
down_revision: Optional[str] = "0016"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_COLUNAS = ("busca_extra_em", "hora_busca_antepenultima_em")


def _existentes() -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}


def upgrade() -> None:
    existentes = _existentes()
    for nome in _COLUNAS:
        if nome not in existentes:
            op.add_column("users", sa.Column(nome, sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    existentes = _existentes()
    for nome in _COLUNAS:
        if nome in existentes:
            op.drop_column("users", nome)
