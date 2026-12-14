# ADR-0013: Armazenamento de objetos (SeaweedFS via S3)

**Status:** Accepted (2026-12-14)

Arquivos binários do sistema, começando pelo **logo do Escritório**, ficam num **armazenamento de objetos** S3-compatível, não no Postgres nem no disco da API:

- Em desenvolvimento, o serviço `seaweedfs` do Docker Compose (imagem `chrislusf/seaweedfs`, `weed server -s3`: master, volume, filer e gateway S3 num container, dados no volume `seaweedfs_data`).
- O backend fala **só a API S3** (`boto3`), configurada por `S3_ENDPOINT_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` e `S3_BUCKET` (padrão `judis-arquivos`). Trocar para MinIO ou AWS S3 é só configuração.
- O banco guarda a **chave** do objeto (ex.: `escritorios/<id>/logo`), nunca os bytes; o content type fica como metadado do objeto. A chave não é exposta na API: as respostas trazem uma URL da própria API (`logo_url`).
- **O navegador nunca fala com o storage.** A porta S3 não é publicada no host; a API faz o proxy de cada arquivo depois das próprias checagens de auth e tenant (ADR-0008), então não há URL pré-assinada nem bucket público.
- As rotas recebem o store por uma dependency FastAPI (porta estreita put/get/delete). Os testes trocam por um store em memória via `app.dependency_overrides`; nenhum teste precisa do SeaweedFS.
- O bucket é criado na primeira operação, de forma idempotente. A API sobe com o storage fora do ar: as rotas de arquivo respondem **503** `"armazenamento indisponivel"` e o resto do sistema segue funcionando.
- A identidade S3 do compose é só de desenvolvimento (mesmo padrão de `APP_CRYPTO_KEY`); em produção, `S3_ACCESS_KEY`/`S3_SECRET_KEY` vêm do ambiente.

**Opções consideradas:**
- **Bytes no Postgres (`bytea`)**: rejeitada; incha o banco e os backups, e não serve para os próximos arquivos (anexos, PDFs gerados).
- **Disco da API / volume montado** (como o antigo `REPORT_LOGO_PATH`): rejeitada; não escala para mais de uma réplica e mistura dado com o container.
- **URL pré-assinada direto do storage para o navegador**: rejeitada; exporia o storage e tiraria do backend a checagem de tenant.
- **MinIO**: equivalente pela API S3; SeaweedFS escolhido por rodar tudo num container leve. A troca é só de configuração.

**Fora do escopo:** replicação, backups, TLS e gestão de segredos do storage em produção; mover outros arquivos (anexos, PDFs) para o storage.
