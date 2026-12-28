"""0008 — Vínculo que falta ao Responsável de cada Escritório (ADR-0008 §6).

Antes de `POST /escritorios` vincular o Responsável, o Escritório criado ficava
sem o Vínculo dele: não aparecia no seletor nem podia ser ativado.

Upgrade(): para cada Escritório cujo Responsável é um User sem Vínculo ali, cria
o Vínculo: `advogado` se o User tem OAB completa (número e UF), senão
`assistente`. A regra é a de `services/vinculo.py::vincular_responsavel`,
congelada aqui: a migração não importa código da aplicação.

Idempotente: Vínculo existente fica como está, e a segunda execução não muda
nada. Responsável que não é um User é ignorado (`manage.py link-user` resolve).

Downgrade(): não faz nada. Os Vínculos criados aqui não se distinguem dos
criados depois pela API; apagá-los poderia tirar o acesso de alguém.
"""
from datetime import datetime, timezone
from typing import Optional, Sequence, Union
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision: str = "0008"
down_revision: Optional[str] = "0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_users = sa.table(
    "users", sa.column("user_id", sa.Uuid()),
    sa.column("oab_numero", sa.String()), sa.column("oab_uf", sa.String()),
)
_escritorios = sa.table(
    "escritorios", sa.column("escritorio_id", sa.Uuid()),
    sa.column("responsavel_id", sa.Uuid()), sa.column("created_at", sa.DateTime()),
)
_vinculos = sa.table(
    "vinculos_escritorio", sa.column("vinculo_id", sa.Uuid()),
    sa.column("user_id", sa.Uuid()), sa.column("escritorio_id", sa.Uuid()),
    sa.column("role", sa.String()), sa.column("created_at", sa.DateTime()),
)


def upgrade() -> None:
    conn = op.get_bind()
    # Do Escritório mais antigo ao mais novo: sem `escritorio_id` na requisição, o
    # Escritório ativo é o do Vínculo mais antigo.
    faltando = conn.execute(
        sa.select(_escritorios.c.escritorio_id, _users.c.user_id, _users.c.oab_numero, _users.c.oab_uf)
        .join_from(_escritorios, _users, _users.c.user_id == _escritorios.c.responsavel_id)
        .where(~sa.exists().where(
            _vinculos.c.user_id == _users.c.user_id,
            _vinculos.c.escritorio_id == _escritorios.c.escritorio_id,
        ))
        .order_by(_escritorios.c.created_at)
    ).all()
    for escritorio_id, user_id, oab_numero, oab_uf in faltando:
        conn.execute(_vinculos.insert().values(
            vinculo_id=uuid4(),
            user_id=user_id,
            escritorio_id=escritorio_id,
            role="advogado" if oab_numero and oab_uf else "assistente",
            created_at=datetime.now(timezone.utc),
        ))


def downgrade() -> None:
    """Nada a desfazer: não dá para distinguir estes Vínculos dos criados depois."""
