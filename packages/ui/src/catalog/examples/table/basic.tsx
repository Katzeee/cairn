// Purpose: Demonstrates a sortable semantic table with badges and compact rows.

import { useState } from "react";
import { Badge, Table, type TableSortDirection } from "@cairn/ui";

const ROWS = [
  { id: "1", name: "Draft specification", status: "In progress", owner: "Ada" },
  { id: "2", name: "Review API contract", status: "Done", owner: "Lin" },
  { id: "3", name: "Prepare release notes", status: "Todo", owner: "Sam" },
] as const;

export default function TableBasic() {
  const [sort, setSort] = useState<TableSortDirection>("asc");
  const rows = [...ROWS].sort((a, b) => (sort === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)));

  return (
    <Table.Root label="Tasks" size="sm">
      <Table.Header>
        <Table.Row>
          <Table.Head onSort={() => setSort((current) => (current === "asc" ? "desc" : "asc"))} sort={sort}>
            Name
          </Table.Head>
          <Table.Head>Status</Table.Head>
          <Table.Head align="end">Owner</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {rows.map((row) => (
          <Table.Row interactive key={row.id}>
            <Table.Cell>{row.name}</Table.Cell>
            <Table.Cell>
              <Badge tone={row.status === "Done" ? "success" : "neutral"}>{row.status}</Badge>
            </Table.Cell>
            <Table.Cell align="end">{row.owner}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  );
}
