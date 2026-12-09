"use client";

import { useState } from "react";
import { Pencil, Plus, ShieldCheck, Users } from "lucide-react";
import { useCreateUser, useUpdateUser, useUsers } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { date, ROLE_LABELS } from "@/lib/format";
import type { Role, UserAccount } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from "@/components/ui";

type FormState = {
  name: string;
  email: string;
  password: string;
  role: Role;
  active: boolean;
};

const EMPTY: FormState = { name: "", email: "", password: "", role: "vendedor", active: true };

export default function UsuariosPage() {
  const toast = useToast();
  const { data, isLoading } = useUsers();
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<UserAccount | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setOpen(true);
  }

  function openEdit(user: UserAccount) {
    setEditing(user);
    setForm({
      name: user.name,
      email: user.email,
      password: "",
      role: user.role,
      active: user.active,
    });
    setOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.name.trim().length < 3) {
      toast.error("Nombre demasiado corto");
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) {
      toast.error("Correo inválido");
      return;
    }
    if (!editing && form.password.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres");
      return;
    }

    try {
      if (editing) {
        await updateUser.mutateAsync({
          id: editing.id,
          body: {
            name: form.name,
            role: form.role,
            active: form.active,
            ...(form.password ? { password: form.password } : {}),
          },
        });
        toast.success("Usuario actualizado", form.name);
      } else {
        await createUser.mutateAsync({
          name: form.name,
          email: form.email.toLowerCase(),
          password: form.password,
          role: form.role,
          active: form.active,
        });
        toast.success("Usuario creado", form.email);
      }
      setOpen(false);
    } catch (error) {
      toast.error("No se pudo guardar", error instanceof Error ? error.message : undefined);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Usuarios"
        description="Cuentas y roles del sistema. Solo el administrador puede gestionarlas."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            Nuevo usuario
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Cuentas"
          description={`${data?.length ?? 0} usuario(s)`}
          icon={<Users className="h-4 w-4" />}
        />
        <CardBody className="px-0 py-0">
          {isLoading ? (
            <Spinner label="Cargando usuarios…" />
          ) : (data?.length ?? 0) === 0 ? (
            <EmptyState title="Sin usuarios" />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Usuario</TH>
                  <TH>Correo</TH>
                  <TH>Rol</TH>
                  <TH>Estado</TH>
                  <TH>Creado</TH>
                  <TH className="text-right">Acciones</TH>
                </TR>
              </THead>
              <TBody>
                {data?.map((user) => (
                  <TR key={user.id}>
                    <TD>
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">
                          {user.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="text-xs font-medium text-slate-800">{user.name}</span>
                      </div>
                    </TD>
                    <TD className="text-xs text-slate-600">{user.email}</TD>
                    <TD>
                      <Badge
                        tone={
                          user.role === "admin" ? "violet" : user.role === "vendedor" ? "info" : "warning"
                        }
                      >
                        <ShieldCheck className="h-3 w-3" />
                        {ROLE_LABELS[user.role]}
                      </Badge>
                    </TD>
                    <TD>
                      <Badge tone={user.active ? "success" : "danger"}>
                        {user.active ? "Activo" : "Inactivo"}
                      </Badge>
                    </TD>
                    <TD className="text-[11px] text-slate-500">{date(user.createdAt)}</TD>
                    <TD className="text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(user)}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        aria-label="Editar"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardBody>
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Editar ${editing.name}` : "Nuevo usuario"}
        description="Los roles definen qué módulos y acciones están disponibles."
        size="sm"
      >
        <form onSubmit={submit} className="space-y-3">
          <Field label="Nombre completo">
            <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </Field>
          <Field label="Correo">
            <Input
              type="email"
              value={form.email}
              disabled={Boolean(editing)}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </Field>
          <Field
            label={editing ? "Nueva contraseña" : "Contraseña"}
            hint={editing ? "dejar vacío para no cambiar" : "mínimo 6 caracteres"}
          >
            <Input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="••••••••"
            />
          </Field>
          <Field label="Rol">
            <Select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as Role })}>
              <option value="admin">Administrador</option>
              <option value="vendedor">Vendedor</option>
              <option value="almacenero">Almacenero</option>
            </Select>
          </Field>
          <Field label="Estado">
            <Select
              value={form.active ? "activo" : "inactivo"}
              onChange={(event) => setForm({ ...form, active: event.target.value === "activo" })}
            >
              <option value="activo">Activo</option>
              <option value="inactivo">Inactivo</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createUser.isPending || updateUser.isPending}>
              {editing ? "Guardar" : "Crear usuario"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
