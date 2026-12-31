"""Modelos das Publicações do DJEN (glossário §6.2.4; ADRs 0015 a 0017).

- `Publicacao`: o que um tribunal disponibilizou sobre um Processo cadastrado. O
  Escritório é o do Processo. O teor fica sem cifra (ADR-0017).
- `PublicacaoLeitura`: quem já abriu cada Publicação; a leitura é individual.
- `BuscaDjen`: fila e registro das buscas; só o worker as executa (ADR-0016).
"""
from datetime import date, datetime
import enum
from uuid import UUID, uuid4

from sqlalchemy import JSON, BigInteger, Column, ForeignKey, Text, UniqueConstraint
from sqlalchemy import Enum as SAEnum
from sqlmodel import Field, SQLModel

from apps.api.src.domain import calendario


def _agora_utc() -> datetime:
    return calendario.agora_utc()


def _enum_em_texto(tipo: type[enum.Enum], nome: str) -> SAEnum:
    return SAEnum(tipo, name=nome, native_enum=False, length=20,
                  values_callable=lambda e: [item.value for item in e])


class Publicacao(SQLModel, table=True):
    __tablename__ = "publicacoes"
    # Repetir uma busca não duplica nada.
    __table_args__ = (UniqueConstraint("processo_id", "djen_id", name="uq_publicacao_processo_djen"),)

    publicacao_id: UUID = Field(default_factory=uuid4, primary_key=True)
    processo_id: UUID = Field(sa_column=Column(
        ForeignKey("processos.processo_id", ondelete="CASCADE"), nullable=False, index=True))
    djen_id: int = Field(sa_column=Column(BigInteger, nullable=False))
    djen_hash: str | None = Field(default=None, sa_type=Text)
    data_disponibilizacao: date = Field(index=True)
    tribunal: str | None = Field(default=None, sa_type=Text)
    orgao: str | None = Field(default=None, sa_type=Text)
    tipo: str | None = Field(default=None, sa_type=Text)
    tipo_documento: str | None = Field(default=None, sa_type=Text)
    classe: str | None = Field(default=None, sa_type=Text)
    meio: str | None = Field(default=None, sa_type=Text)
    link: str | None = Field(default=None, sa_type=Text)
    texto_original: str = Field(sa_type=Text)  # como veio; pode ser HTML, nunca vai para a tela
    texto: str = Field(sa_type=Text)  # texto limpo
    destinatarios: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))  # {nome, polo}
    advogados: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))  # {nome, numero, uf}
    # OABs dos advogados na forma normal, entre barras verticais: "|12345-A/CE|678/RN|".
    # O filtro "Minhas" procura por "|<oab>|".
    oabs: str = Field(default="|", sa_type=Text)
    cancelada_em: datetime | None = Field(default=None)
    motivo_cancelamento: str | None = Field(default=None, sa_type=Text)
    tratada_em: datetime | None = Field(default=None, index=True)
    tratada_por: UUID | None = Field(default=None)
    nota: str | None = Field(default=None, max_length=2000)
    historico: bool = Field(default=False)
    created_at: datetime = Field(default_factory=_agora_utc)
    updated_at: datetime = Field(default_factory=_agora_utc, sa_column_kwargs={"onupdate": _agora_utc})


class PublicacaoLeitura(SQLModel, table=True):
    __tablename__ = "publicacao_leituras"
    __table_args__ = (UniqueConstraint("publicacao_id", "user_id", name="uq_publicacao_leitura_user"),)

    leitura_id: UUID = Field(default_factory=uuid4, primary_key=True)
    publicacao_id: UUID = Field(sa_column=Column(
        ForeignKey("publicacoes.publicacao_id", ondelete="CASCADE"), nullable=False))
    user_id: UUID
    lida_em: datetime = Field(default_factory=_agora_utc)


class TipoBusca(str, enum.Enum):
    OAB = "oab"
    PROCESSO = "processo"


class OrigemBusca(str, enum.Enum):
    AUTOMATICA = "automatica"
    BUSCAR_AGORA = "buscar_agora"
    OAB_NOVA = "oab_nova"
    NUMERO_NOVO = "numero_novo"
    # Mudar a Hora da busca pediu uma busca agora: vale como a do dia de quem mudou.
    HORA_ALTERADA = "hora_alterada"


class StatusBusca(str, enum.Enum):
    PENDENTE = "pendente"
    EM_ANDAMENTO = "em_andamento"
    CONCLUIDA = "concluida"
    FALHOU = "falhou"


class BuscaDjen(SQLModel, table=True):
    __tablename__ = "buscas_djen"

    busca_id: UUID = Field(default_factory=uuid4, primary_key=True)
    tipo: TipoBusca = Field(sa_column=Column(_enum_em_texto(TipoBusca, "tipo_busca"), nullable=False))
    # O que buscar: OAB na forma normal ("12345-A/CE") ou os 20 dígitos do número CNJ.
    alvo: str = Field(max_length=40, index=True)
    # Busca por número: o Processo que a pediu e que recebe o resultado.
    processo_id: UUID | None = Field(default=None, sa_column=Column(
        ForeignKey("processos.processo_id", ondelete="CASCADE"), nullable=True, index=True))
    origem: OrigemBusca = Field(sa_column=Column(
        _enum_em_texto(OrigemBusca, "origem_busca"), nullable=False))
    escritorio_id: UUID | None = Field(default=None, index=True)  # onde foi pedida, se alguém pediu
    # Quem pediu, por "Buscar agora" ou ao mudar a Hora da busca. Vazio nas outras origens e nas
    # buscas anteriores a esta coluna.
    user_id: UUID | None = Field(default=None, index=True)
    status: StatusBusca = Field(default=StatusBusca.PENDENTE, sa_column=Column(
        _enum_em_texto(StatusBusca, "status_busca"), nullable=False, index=True))
    tentativas: int = Field(default=0)
    proxima_tentativa_em: datetime = Field(default_factory=_agora_utc, index=True)
    # Erro técnico curto ("HTTP 500"): nunca nomes, números de processo ou teor.
    erro: str | None = Field(default=None, max_length=200)
    created_at: datetime = Field(default_factory=_agora_utc)
    iniciada_em: datetime | None = Field(default=None)
    terminada_em: datetime | None = Field(default=None)
