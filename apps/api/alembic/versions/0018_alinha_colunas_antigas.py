"""0018 — Alinha aos modelos duas colunas de bancos antigos.

`processos.numero_processo` passa a aceitar vazio e `logs_acesso.op` passa de 10 para 32
caracteres. Os modelos mudaram antes de haver migrações, e o `create_all` da 0001 não altera
tabelas que já existem: num banco criado antes disso, salvar um Processo sem número falhava.

Idempotente: cada coluna só é alterada se ainda estiver como antes. Num banco criado do zero
não há nada a fazer.

Downgrade(): não faz nada. O código anterior já esperava as colunas assim, e voltar atrás
falharia com um Processo sem número ou cortaria um `op` longo.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0018"
down_revision: Optional[str] = "0017"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TAMANHO_DO_OP = 32


def _coluna(tabela: str, nome: str) -> dict:
    [coluna] = [c for c in sa.inspect(op.get_bind()).get_columns(tabela) if c["name"] == nome]
    return coluna


def upgrade() -> None:
    numero = _coluna("processos", "numero_processo")
    if not numero["nullable"]:
        with op.batch_alter_table("processos") as tabela:
            tabela.alter_column("numero_processo", existing_type=numero["type"], nullable=True)

    operacao = _coluna("logs_acesso", "op")
    tamanho = operacao["type"].length
    if tamanho is not None and tamanho < _TAMANHO_DO_OP:
        with op.batch_alter_table("logs_acesso") as tabela:
            tabela.alter_column("op", existing_type=operacao["type"], existing_nullable=False,
                                type_=sa.String(_TAMANHO_DO_OP))


def downgrade() -> None:
    pass
