"use client";

import { useMemo, useState } from "react";
import { PlusIcon, SearchIcon, UsersIcon, WalletIcon, DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { downloadCsv } from "@/lib/csv";
import { CustomersTable } from "./CustomersTable";
import { CustomerFormModal } from "./CustomerFormModal";
import { deactivateCustomer, type CustomerRow } from "./actions";

type ModalState = { mode: "create" } | { mode: "edit"; customer: CustomerRow } | null;

export function CustomersDashboard({
  initialCustomers,
  canRemove,
}: {
  initialCustomers: CustomerRow[];
  canRemove: boolean;
}) {
  const currency = useCurrency();
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<ModalState>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return customers;
    return customers.filter(
      (customer) =>
        customer.name.toLowerCase().includes(query) ||
        (customer.phone ?? "").includes(query) ||
        (customer.email ?? "").toLowerCase().includes(query) ||
        (customer.gstin ?? "").toLowerCase().includes(query)
    );
  }, [customers, search]);

  const stats = useMemo(() => {
    const totalOutstanding = customers.reduce((sum, c) => sum + c.outstandingBalance, 0);
    return { totalCustomers: customers.length, totalOutstanding };
  }, [customers]);

  function upsertCustomer(customer: CustomerRow) {
    setCustomers((prev) => {
      const exists = prev.some((existing) => existing.id === customer.id);
      const next = exists
        ? prev.map((existing) => (existing.id === customer.id ? customer : existing))
        : [...prev, customer];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  async function handleDeactivate(customer: CustomerRow) {
    if (!window.confirm(`Remove ${customer.name} from your customer list?`)) return;

    setDeactivatingId(customer.id);
    const result = await deactivateCustomer(customer.id);
    setDeactivatingId(null);

    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setCustomers((prev) => prev.filter((existing) => existing.id !== customer.id));
    toast.success(`${customer.name} removed`);
  }

  function handleExport() {
    downloadCsv(
      "customers.csv",
      ["Name", "Phone", "Email", "GSTIN", "City", "State", "Outstanding balance"],
      filteredCustomers.map((c) => [c.name, c.phone, c.email, c.gstin, c.city, c.state, c.outstandingBalance])
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
        <p className="text-sm text-muted-foreground">Manage the people and businesses you bill.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Total customers" value={String(stats.totalCustomers)} icon={UsersIcon} />
        <StatCard
          label="Outstanding balance"
          value={formatCurrency(stats.totalOutstanding, currency)}
          icon={WalletIcon}
          emphasize={stats.totalOutstanding > 0}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All customers</CardTitle>
          <CardDescription>
            {filteredCustomers.length} of {customers.length} shown
          </CardDescription>
          <CardAction className="flex items-center gap-2">
            <InputGroup className="w-64">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search by name, phone, email, or GSTIN…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
            <Button type="button" variant="outline" onClick={handleExport}>
              <DownloadIcon className="size-4" />
              Export CSV
            </Button>
            <Button type="button" onClick={() => setModal({ mode: "create" })}>
              <PlusIcon className="size-4" />
              Add customer
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <CustomersTable
            customers={filteredCustomers}
            deactivatingId={deactivatingId}
            canRemove={canRemove}
            onEditClick={(customer) => setModal({ mode: "edit", customer })}
            onDeactivateClick={handleDeactivate}
          />
        </CardContent>
      </Card>

      {modal?.mode === "create" && (
        <CustomerFormModal mode="create" open onOpenChange={(open) => !open && setModal(null)} onSaved={upsertCustomer} />
      )}
      {modal?.mode === "edit" && (
        <CustomerFormModal
          mode="edit"
          customer={modal.customer}
          open
          onOpenChange={(open) => !open && setModal(null)}
          onSaved={upsertCustomer}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  emphasize,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  emphasize?: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3">
        <div
          className={`flex size-10 items-center justify-center rounded-lg ${
            emphasize ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"
          }`}
        >
          <Icon className="size-5" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`text-xl font-semibold ${emphasize ? "text-destructive" : ""}`}>{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
