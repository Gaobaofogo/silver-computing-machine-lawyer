"""Modelo Escritório — entidade raiz do agrupamento de domínio (tenant).

Fronteira de isolamento (ADR-0008): todo dado sensível (Processo, CadastroCliente,
Reclamado, MovimentoProcessual) pertence a exatamente um Escritório.
Cada Escritório pertence a exatamente um Admin criador.
"""
from datetime import datetime, timezone
from enum import Enum
from uuid import UUID, uuid4

from sqlalchemy import JSON, Column, ForeignKey, Text, UniqueConstraint
from sqlalchemy import Enum as SAEnum
from sqlmodel import Field, SQLModel


class Cnpj:
    """Value Object CNPJ (formato 99.999.999/9999-99)."""
    def __init__(self, valor: str):
        import re
        v = (valor or "").strip()
        if not re.match(r"^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$", v):
            raise ValueError(f"CNPJ fora do padrão: {v!r}")
        self.valor = v

    def __str__(self):
        return self.valor

    def __repr__(self):
        return f"Cnpj({self.valor!r})"

    def __eq__(self, other):
        return isinstance(other, Cnpj) and self.valor == other.valor

    def __hash__(self):
        return hash(("Cnpj", self.valor))


# Os nove textos do Escritório que os relatórios imprimem (spec
# escritorio-logo-e-textos-de-relatorio).
TEXTOS_ESCRITORIO = (
    "declaracao_hipossuficiencia",
    "outorgado",
    "contratado",
    "atividade",
    "das_despesas",
    "atos_processuais",
    "honorarios",
    "duracao_e_rescisao",
    "foro",
)


class Escritorio(SQLModel, table=True):
    __tablename__ = "escritorios"

    escritorio_id: UUID = Field(default_factory=uuid4, primary_key=True)
    razao_social: str = Field(min_length=2, max_length=100)
    nome_fantasia: str = Field(min_length=2, max_length=100)
    cnpj: str = Field(index=True)
    endereco: str = Field(min_length=3, max_length=200)
    telefone: str | None = Field(default=None, min_length=8, max_length=20)
    email: str | None = Field(default=None, min_length=5, max_length=120)
    responsavel_id: UUID = Field(index=True)
    # Chave do logo no armazenamento de objetos (ADR-0013), nunca os bytes;
    # convenção `escritorios/<escritorio_id>/logo`. Nunca exposta na API.
    logo: str | None = Field(default=None, max_length=200)
    # Textos livres dos relatórios (sem limite, não cifrados: boilerplate do
    # escritório não é dado pessoal — ADR-0009).
    declaracao_hipossuficiencia: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    outorgado: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    contratado: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    atividade: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    das_despesas: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    atos_processuais: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    honorarios: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    duracao_e_rescisao: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    foro: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    # CONTRATADO do Contrato por Cliente em texto formatado (ADR-0014). Convive
    # com o `contratado` em texto simples até a retirada dos textos antigos.
    contratado_corpo: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column_kwargs={"onupdate": lambda: datetime.now(timezone.utc)},
    )


class DocumentoEscritorio(str, Enum):
    """Documento do Escritório: relatório por Cliente cujo texto o Escritório define em Seções."""

    DECLARACAO_HIPOSSUFICIENCIA = "declaracao_hipossuficiencia"
    PROCURACAO = "procuracao"
    CONTRATO = "contrato"

    @property
    def slug(self) -> str:
        """Nome do documento no caminho da API (`declaracao-hipossuficiencia`, ...)."""
        return self.value.replace("_", "-")

    @classmethod
    def from_slug(cls, slug: str) -> "DocumentoEscritorio | None":
        """Documento pelo nome do caminho da API; None se desconhecido."""
        return next((d for d in cls if d.slug == slug), None)


class SecaoDocumento(SQLModel, table=True):
    """Seção de um Documento do Escritório (ADR-0014; glossário §6.1).

    Título opcional + corpo em texto formatado, na posição `posicao` (0-based) da
    lista do documento. Não cifrada: boilerplate do escritório não é dado
    pessoal (ADR-0009).
    """

    __tablename__ = "secoes_documento"
    __table_args__ = (
        UniqueConstraint("escritorio_id", "documento", "posicao",
                         name="uq_secao_escritorio_documento_posicao"),
    )

    secao_id: UUID = Field(default_factory=uuid4, primary_key=True)
    escritorio_id: UUID = Field(sa_column=Column(
        ForeignKey("escritorios.escritorio_id", ondelete="CASCADE"), nullable=False, index=True))
    documento: DocumentoEscritorio = Field(sa_column=Column(
        SAEnum(DocumentoEscritorio, name="documento_escritorio", native_enum=False, length=40,
               values_callable=lambda enum: [item.value for item in enum]),
        nullable=False))
    posicao: int = Field(ge=0)
    titulo: str | None = Field(default=None, max_length=200)
    corpo: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))
