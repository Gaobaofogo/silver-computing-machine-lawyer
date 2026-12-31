"""0015 — A última mudança da Hora da busca de cada usuário (spec hora-da-busca-djen).

Acrescenta a `users` três instantes opcionais: `hora_busca_desde`, a primeira busca na hora
escolhida, `hora_busca_anterior_em`, a última devida antes da mudança, e
`hora_busca_penultima_em`, a devida antes dessa. Vazios, a hora sempre valeu; é como ficam os
usuários que já existem.

Idempotente: cada coluna só é criada se não existir (o `create_all` da 0001 ou de
`init_db()` pode tê-las criado antes).

Downgrade(): remove as três colunas. A hora escolhida fica, como se sempre tivesse valido.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0015"
down_revision: Optional[str] = "0014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_COLUNAS = ("hora_busca_desde", "hora_busca_anterior_em", "hora_busca_penultima_em")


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
