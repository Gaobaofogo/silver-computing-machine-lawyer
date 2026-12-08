---
name: uml-template
description: "Como usar templates/uml-template.md para modelar um sistema jurídico (Entidades, Value Objects, associações, máquinas de estado) e ligá-lo ao fluxo grill-with-docs → domain-modeling → to-spec → to-tickets → implement. Use ao criar ou preencher um modelo UML em modelos/."
---

# Modelagem e Documentação (UML Template)

Este repositório utiliza **templates de modelagem** para produzir definições de negócio consistentes e reutilizáveis. O principal template é o **UML Template** em `templates/uml-template.md`.

### Uso do UML Template

1. **Copiar**: `cp templates/uml-template.md modelos/<sistema>-uml.md`
2. **Personalizar**: substituir marcadores (`{Sistema}`, `{sistemaCore}`) e nomes de classes (`{RaizA}`, `{EntidadeA1}`) pelos nomes reais do domínio jurídico.
3. **Preencher**: substituir cada bloco `[...]` pelo conteúdo real e apagar a orientação.
4. **Seções opcionais**: as marcadas como (opcional) podem ser removidas; renumerar seções subsequentes e referências cruzadas.
5. **Checklist**: antes de publicar, percorrer o checklist no final do arquivo e apagar.

O modelo produz **definições UML completas** para cada sistema jurídico:

- **Conceitos de domínio**: Entidades (`Cliente`, `Processo`, `Reclamado`, etc.) e Agregados (`CadastroProcesso`, `MovimentoProcessual`)
- **Value Objects**: como `NumeroProcesso`, `Cpf`, `Cnpj` e outros tipos de dados jurídicos
- **Associações**: com multiplicidades (`1` → `0..*`, `0..*` → `1`) e regras de cardinalidade
- **MÁquinas de estado**: para fluxos de processo como `EstadoProcesso`, `StatusAndamento`
- **Regras de negócio**: invariantes e condições obrigatórias condicionais

#### Fluxo de trabalho com o template

Use estas skills para construir sistemas a partir do template:

- **`grill-with-docs`**: entrevista para acostar o template no contexto jurídico
- **`domain-modeling`**: construir o modelo de domínio (glossário + ADRs) usando o template como base
- **`to-spec`**: sintetizar a entrevista em um spec que referencia o `modelo/<sistema>-uml.md`
- **`to-tickets`**: dividir o spec em tickets verticais; cada ticket declara suas bordas (ex.: "Definir atributo `cpf` de Cliente")
- **`implement`**/**`implement-spec`**: preencher o template com testes e código (usando `tdd` nos seams)

#### Como usar a pasta `modelos/`

- `modelos/` contém **templates de documentos de negócio** que descrevem o modelo de domínio
- `direito-projeto/` contém **artefatos de implementação** (código, testes)
- `judis-advocacia/` contém **material de referência** (GLOSSARY.md, ADRs)

#### Contexto de negócio ↔ UML

Cada arquivo UML gerado se torna um **contexto de negócio** em execução:

1. **Raiz de agregado** → entidade `Customer` / `Processo`
2. **Entidades** → tabelas `processo`, `cliente`, `reclamado`
3. **Value Objects** → campos complexos (ex.: `cpf`, `endereco`, `movimentos`)
4. **Associações** → relações `Foreign Key` / relacionamentos `One-to-Many`
5. **MÁquinas de estado** → colunas `status` com restrições `CHECK`

Todos os atributos modelados no UML viram **colunas na tabela** (UUID, String, Integer, Currency, Date, DateTime) com as mesmas obrigatórias (`1`) e opcionais (`[0..1]`) que o template define.
