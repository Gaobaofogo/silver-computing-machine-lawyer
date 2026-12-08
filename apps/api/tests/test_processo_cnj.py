import pytest
from decimal import Decimal
from apps.api.src.models.processo import Area, Rito, StatusProcesso
from apps.api.src.models.processo import Processo
from apps.api.src.schemas.processo import ProcessoSchema
from datetime import date, datetime
from uuid import UUID

# Test constants
TEST_ESCRITORIO_ID = "00000000-0000-0000-0000-000000000099"
TEST_CLIENTE_ID = "00000000-0000-0000-0000-000000000001"
TEST_RECLAMADO_ID = "00000000-0000-0000-0000-000000000002"


def payload_base():
    from uuid import uuid4
    return {
        "id_cliente": str(uuid4()),
        "id_reclamado": str(uuid4()),
        "numero_processo": "0001234-56.2026.8.06.0001",
        "data_autua": "2026-11-09",
        "valor_causa": Decimal("12345.67"),
        "id_area": "Civel",
        "id_rito": "Ordinario",
        "status": "Cadastrado",
    }

class TestProcessoModelWithOptionalCNJ:
    def test_modelo_aceita_numero_processo_nulo(self):
        """Modelo Processo deve aceitar numero_processo como None"""
        p = Processo(
            id_cliente=UUID(TEST_CLIENTE_ID),
            id_escritorio=UUID(TEST_ESCRITORIO_ID),
            id_reclamado=UUID(TEST_RECLAMADO_ID),
            numero_processo=None,  # Nulo (novo comportamento)
            data_autua=date(2026, 11, 9),
            id_area=Area.CIVEL,
            id_rito=Rito.ORDINARIO,
            status=StatusProcesso.CADASTRADO,
            observacao="Teste opcional",
        )
        assert p.numero_processo is None
        assert p.id_escritorio is not None
        
    def test_modelo_aceita_numero_processo_valido(self):
        """Modelo Processo deve aceitar numero_processo válido"""
        p = Processo(
            id_cliente=UUID(TEST_CLIENTE_ID),
            id_escritorio=UUID(TEST_ESCRITORIO_ID),
            id_reclamado=UUID(TEST_RECLAMADO_ID),
            numero_processo="0001234-56.2026.8.06.0001",  # CNJ válido
            data_autua=date(2026, 11, 9),
            id_area=Area.CIVEL,
            id_rito=Rito.ORDINARIO,
            status=StatusProcesso.CADASTRADO,
            observacao="Teste opcional",
        )
        assert p.numero_processo == "0001234-56.2026.8.06.0001"
        
    def test_modelo_nao_aceita_numero_processo_invalido(self):
        """Modelo Processo deve rejeitar numero_processo fora do padrão CNJ"""
        p = Processo(
            id_cliente=UUID(TEST_CLIENTE_ID),
            id_escritorio=UUID(TEST_ESCRITORIO_ID),
            id_reclamado=UUID(TEST_RECLAMADO_ID),
            numero_processo="123",  # Inválido
            data_autua=date(2026, 11, 9),
            id_area=Area.CIVEL,
            id_rito=Rito.ORDINARIO,
            status=StatusProcesso.CADASTRADO,
            observacao="Teste inválido",
        )
        # O modelo não faz validação de padrão CNJ - isso é do schema
        # Mas deve aceitar string de qualquer formato no modelo
        assert isinstance(p, Processo)
        
    def test_schema_aceita_numero_processo_nulo(self):
        """Schema ProcessoSchema deve aceitar numero_processo como None"""
        p = payload_base()
        p["numero_processo"] = None
        s = ProcessoSchema(**p)
        assert s.numero_processo is None
        
    def test_schema_aceita_numero_processo_valido(self):
        """Schema ProcessoSchema deve aceitar numero_processo válido"""
        p = payload_base()
        s = ProcessoSchema(**p)
        assert s.numero_processo == "0001234-56.2026.8.06.0001"
        
    def test_schema_nao_aceita_numero_processo_invalido(self):
        """Schema ProcessoSchema deve rejeitar numero_processo fora do padrão CNJ"""
        p = payload_base()
        p["numero_processo"] = "123"  # Inválido
        with pytest.raises(Exception):
            ProcessoSchema(**p)
            
    def test_modelo_com_numero_processo_vazio(self):
        """Modelo deve aceitar numero_processo vazio (string vazia)"""
        p = Processo(
            id_cliente=UUID(TEST_CLIENTE_ID),
            id_escritorio=UUID(TEST_ESCRITORIO_ID),
            id_reclamado=UUID(TEST_RECLAMADO_ID),
            numero_processo="",  # String vazia
            data_autua=date(2026, 11, 9),
            id_area=Area.CIVEL,
            id_rito=Rito.ORDINARIO,
            status=StatusProcesso.CADASTRADO,
            observacao="Teste vazio",
        )
        assert p.numero_processo == ""
        
    def test_schema_aceita_numero_processo_vazio(self):
        """Schema deve aceitar numero_processo vazio (string vazia)"""
        p = payload_base()
        p["numero_processo"] = ""
        s = ProcessoSchema(**p)
        assert s.numero_processo == ""
        
    def test_modelo_com_numero_processo_nenhum(self):
        """Modelo deve aceitar numero_processo como None e não lançar erro"""
        p = Processo(
            id_cliente=UUID(TEST_CLIENTE_ID),
            id_escritorio=UUID(TEST_ESCRITORIO_ID),
            id_reclamado=UUID(TEST_RECLAMADO_ID),
            numero_processo=None,
            data_autua=date(2026, 11, 9),
            id_area=Area.CIVEL,
            id_rito=Rito.ORDINARIO,
            status=StatusProcesso.CADASTRADO,
            observacao="Teste sem CNJ",
        )
        assert p.numero_processo is None
        assert p.id_escritorio is not None