import pytest
from decimal import Decimal
from apps.api.src.models.cliente import (
    Cliente, Endereco, EstadoCivil, StatusCliente
)
from apps.api.src.schemas.cliente import ClienteSchema
from apps.api.src.schemas.endereco import EnderecoSchema
from datetime import date, datetime
from uuid import UUID

TEST_ESCRITORIO_ID = "00000000-0000-0000-0000-000000000099"


def _endereco_payload():
    return EnderecoSchema(
        logradouro="Rua das Flores",
        numero="123",
        bairro="Centro",
        cidade="São Paulo",
        uf="SP",
        cep="12345-678",
    )


def _cliente_base():
    return {
        "nome_completo": "João da Silva",
        "cpf": "123.456.789-01",
        "endereco": _endereco_payload(),
        "estado_civil": EstadoCivil.SOLTEIRO,
        "status": StatusCliente.ATIVO,
        "observacao": None,
    }


class TestClienteModelCamposOpcionais:
    def test_modelo_aceita_novos_campos_opcionais(self):
        """Modelo Cliente aceita profissao, ctps, serie, pis_pasep, rg, orgao como opcionais"""
        cliente = Cliente(
            escritorio_id=UUID(TEST_ESCRITORIO_ID),
            nome_completo="João da Silva",
            cpf="123.456.789-01",
            endereco=_endereco_payload(),
            estado_civil=EstadoCivil.SOLTEIRO,
            status=StatusCliente.ATIVO,
            profissao="Engenheiro",
            ctps="12.345.678-9",
            serie="1234",
            pis_pasep="123.456.789-00",
            rg="12.345.678-X",
            orgao="SSP",
        )
        assert cliente.profissao == "Engenheiro"
        assert cliente.ctps == "12.345.678-9"
        assert cliente.serie == "1234"
        assert cliente.pis_pasep == "123.456.789-00"
        assert cliente.rg == "12.345.678-X"
        assert cliente.orgao == "SSP"
        assert cliente.cpf == "123.456.789-01"
        assert cliente.estado_civil == EstadoCivil.SOLTEIRO

    def test_modelo_campos_opcionais_default_none(self):
        """Todos os novos campos default None quando não fornecidos"""
        cliente = Cliente(
            escritorio_id=UUID(TEST_ESCRITORIO_ID),
            nome_completo="Maria",
            cpf="987.654.321-09",
            endereco=_endereco_payload(),
            estado_civil=EstadoCivil.CASADO,
            status=StatusCliente.ATIVO,
        )
        assert cliente.profissao is None
        assert cliente.ctps is None
        assert cliente.serie is None
        assert cliente.pis_pasep is None
        assert cliente.rg is None
        assert cliente.orgao is None

    def test_schema_aceita_novos_campos_opcionais(self):
        """Schema ClienteSchema aceita novos campos opcionais com valores"""
        data = _cliente_base()
        data.update({
            "profissao": "Advogado",
            "ctps": "11.111.111-1",
            "serie": "0001",
            "pis_pasep": "111.111.111-11",
            "rg": "11.111.111-1",
            "orgao": "Detran",
        })
        s = ClienteSchema(**data)
        assert s.profissao == "Advogado"
        assert s.ctps == "11.111.111-1"
        assert s.serie == "0001"
        assert s.pis_pasep == "111.111.111-11"
        assert s.rg == "11.111.111-1"
        assert s.orgao == "Detran"

    def test_schema_campos_opcionais_default_none(self):
        """Schema aceita cliente sem novos campos (default None)"""
        data = _cliente_base()
        s = ClienteSchema(**data)
        assert s.profissao is None
        assert s.ctps is None
        assert s.serie is None
        assert s.pis_pasep is None
        assert s.rg is None
        assert s.orgao is None
        assert s.observacao is None

    def test_cpf_obrigatorio_mantido(self):
        """CPF continua obrigatório mesmo com novos campos opcionais"""
        data = _cliente_base()
        data.pop("cpf")
        with pytest.raises(Exception):
            ClienteSchema(**data)

    def test_estado_civil_obrigatorio_mantido(self):
        """EstadoCivil continua obrigatório mesmo com novos campos opcionais"""
        data = _cliente_base()
        data.pop("estado_civil")
        with pytest.raises(Exception):
            ClienteSchema(**data)

    def test_observacao_mantida_com_novos_campos(self):
        """Observação funciona junto com novos campos opcionais"""
        data = _cliente_base()
        data.update({
            "observacao": "Cliente importante",
            "profissao": "Médico",
        })
        s = ClienteSchema(**data)
        assert s.observacao == "Cliente importante"
        assert s.profissao == "Médico"


class TestClienteCamposOpcionaisLGPD:
    def test_campos_sensiveis_opcionais(self):
        """Campos sensíveis (CTPS, PIS/PASEP, RG) são opcionais - LGPD"""
        data = _cliente_base()
        data.update({
            "ctps": None,
            "pis_pasep": None,
            "rg": None,
        })
        s = ClienteSchema(**data)
        assert s.ctps is None
        assert s.pis_pasep is None
        assert s.rg is None

    def test_valor_extenso_nao_quebra_schema(self):
        """Valores extensos devem ser aceitos nos limites de tamanho"""
        data = _cliente_base()
        data.update({
            "profissao": "A" * 100,  # max_length=100
            "ctps": "B" * 20,
            "serie": "C" * 20,
            "pis_pasep": "D" * 20,
            "rg": "E" * 20,
            "orgao": "F" * 20,
        })
        s = ClienteSchema(**data)
        assert s.profissao == "A" * 100