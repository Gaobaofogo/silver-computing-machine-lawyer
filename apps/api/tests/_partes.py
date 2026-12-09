"""Helper de testes — semeia Cliente e Reclamado reais pelas rotas de criação.

`POST /processos` exige que o Cliente e o Reclamado pertençam ao Escritório do
usuário (422 caso contrário). Testes que criam Processos usam `seed_partes` para
obter ids válidos no Escritório de quem faz a requisição.
"""

_ENDERECO = {"logradouro": "Rua das Flores", "numero": "45", "bairro": "Aldeota",
             "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"}


def seed_partes(client, cookies=None) -> dict:
    """Cria um Cliente e um Reclamado (pf) e devolve `{"id_cliente", "id_reclamado"}`."""
    r = client.post("/clientes", cookies=cookies, json={
        "nome_completo": "Maria Souza", "cpf": "411.133.456-70",
        "endereco": _ENDERECO, "estado_civil": "Solteiro",
    })
    assert r.status_code == 201, r.text
    id_cliente = r.json()["cliente"]["id"]
    r = client.post("/reclamados", cookies=cookies, json={
        "tipo": "pf", "cpf": "529.982.247-25", "nome": "João Réu", "endereco": _ENDERECO,
    })
    assert r.status_code == 201, r.text
    return {"id_cliente": id_cliente, "id_reclamado": r.json()["reclamado"]["id"]}
