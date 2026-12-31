"""0016 — A origem `hora_alterada` em `buscas_djen` (spec hora-da-busca-djen).

É a busca que uma mudança da Hora da busca pediu para rodar na hora. `origem` é texto, sem
restrição de valores no banco: o upgrade() não tem o que mudar, e a revisão existe pelo
downgrade().

Downgrade(): essas buscas viram automáticas, que não têm Escritório nem quem pediu, porque o
código anterior não lê a origem nova.
"""
from typing import Optional, Sequence, Union

from alembic import op

revision: str = "0016"
down_revision: Optional[str] = "0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    op.execute("UPDATE buscas_djen SET origem = 'automatica', escritorio_id = NULL, user_id = NULL"
               " WHERE origem = 'hora_alterada'")
