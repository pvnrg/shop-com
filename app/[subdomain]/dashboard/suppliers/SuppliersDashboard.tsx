"use client";

import { useMemo, useState } from "react";
import { PlusIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SuppliersTable } from "./SuppliersTable";
import { SupplierFormModal } from "./SupplierFormModal";
import { deactivateSupplier, type SupplierRow } from "./actions";

type ModalState = { mode: "create" } | { mode: "edit"; supplier: SupplierRow } | null;

export function SuppliersDashboard({ initialSuppliers }: { initialSuppliers: SupplierRow[] }) {
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<ModalState>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);

  const filteredSuppliers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return suppliers;
    return suppliers.filter(
      (supplier) =>
        supplier.name.toLowerCase().includes(query) ||
        (supplier.phone ?? "").includes(query) ||
        (supplier.email ?? "").toLowerCase().includes(query)
    );
  }, [suppliers, search]);

  function upsertSupplier(supplier: SupplierRow) {
    setSuppliers((prev) => {
      const exists = prev.some((existing) => existing.id === supplier.id);
      const next = exists
        ? prev.map((existing) => (existing.id === supplier.id ? supplier : existing))
        : [...prev, supplier];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  async function handleDeactivate(supplier: SupplierRow) {
    if (!window.confirm(`Remove ${supplier.name} from your supplier list?`)) return;

    setDeactivatingId(supplier.id);
    const result = await deactivateSupplier(supplier.id);
    setDeactivatingId(null);

    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setSuppliers((prev) => prev.filter((existing) => existing.id !== supplier.id));
    toast.success(`${supplier.name} removed`);
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Suppliers</h1>
        <p className="text-sm text-muted-foreground">Who you buy stock from.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All suppliers</CardTitle>
          <CardDescription>
            {filteredSuppliers.length} of {suppliers.length} shown
          </CardDescription>
          <CardAction className="flex items-center gap-2">
            <InputGroup className="w-64">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search by name, phone, or email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
            <Button type="button" onClick={() => setModal({ mode: "create" })}>
              <PlusIcon className="size-4" />
              Add supplier
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <SuppliersTable
            suppliers={filteredSuppliers}
            deactivatingId={deactivatingId}
            onEditClick={(supplier) => setModal({ mode: "edit", supplier })}
            onDeactivateClick={handleDeactivate}
          />
        </CardContent>
      </Card>

      {modal?.mode === "create" && (
        <SupplierFormModal mode="create" open onOpenChange={(open) => !open && setModal(null)} onSaved={upsertSupplier} />
      )}
      {modal?.mode === "edit" && (
        <SupplierFormModal
          mode="edit"
          supplier={modal.supplier}
          open
          onOpenChange={(open) => !open && setModal(null)}
          onSaved={upsertSupplier}
        />
      )}
    </div>
  );
}
