# 01: Filtros e colunas do Relatórios na página Processos

**Spec:** `docs/specs/processos-gerar-pdf.md`. Read **Solution** (items 1–2), **Implementation Decisions** (absorbs / pickers bullets) and **Testing Decisions**.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

## What to build

The Processos page (`/processos`) filters and shows Processos the way Relatórios does today. The filter bar has the Cliente and Reclamado search pickers (pick one party of the Escritório by name or document), the Área and Rito selects and the De / Até dates on the data de autuação. Each change applies at once, returns to page 1 and is written to the URL as `id_cliente`, `id_reclamado`, `area`, `rito`, `data_autuacao_de`, `data_autuacao_ate`. A "De" later than "Até" shows the field error and doesn't query. The free-text Cliente/Reclamado inputs and the "Filtrar" button go away.

The table uses the Relatórios columns (Número CNJ, Cliente, Reclamado, Área, Rito, Data de autuação, Valor da causa, Status) with labels, party names, DD/MM/AAAA dates and values in reais. The actions column with each row's "Exportar PDF", row click to the Processo detail and "Novo Processo" (`?novo=1`) keep working.

The Cliente/Reclamado pickers move into the processos feature with the same behaviour. Relatórios keeps working in this ticket and imports them from their new place.

## Acceptance criteria

- [ ] With no filter the page lists the Escritório's Processos with party names, labels, formatted dates/values and the total.
- [ ] Typing in Cliente searches the server by name or CPF; picking one writes `id_cliente` to the URL, returns to page 1 and refetches.
- [ ] Reclamado searches name + razão social, or CPF + CNPJ, and combines with Cliente and Área.
- [ ] Clearing a picker removes the filter and widens the list.
- [ ] Área, Rito, De and Até apply on change and are written to the URL.
- [ ] De later than Até shows "A data "De" não pode ser posterior à data "Até"." and doesn't query.
- [ ] A URL with filters, page and party ids restores them, and the pickers show the party labels. An id from another Escritório shows no label and no data.
- [ ] The empty state reads "Nenhum processo encontrado para os filtros informados.".
- [ ] Row "Exportar PDF", its error alert, row click navigation, status badge and "Novo Processo" behave as before.
- [ ] The `ProcessoList` tests cover the above; the old free-text filter tests are replaced. Relatórios tests still pass.
