"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, buildQuery } from "./api";
import { replaceToken } from "./session";
import type {
  BusinessReturn,
  CashMovement,
  CashSummary,
  Dashboard,
  KardexDetail,
  Product,
  ProductList,
  Purchase,
  Sale,
  Supplier,
  UserAccount,
} from "./types";

/* ------------------------------------------------------------- Consultas */

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<Dashboard>("/api/dashboard"),
  });
}

export function useProducts(params: {
  search?: string;
  category?: string;
  lowStock?: boolean;
  includeInactive?: boolean;
} = {}) {
  return useQuery({
    queryKey: ["products", params],
    queryFn: () => api.get<ProductList>(`/api/products${buildQuery(params)}`),
  });
}

export function useSuppliers(search?: string) {
  return useQuery({
    queryKey: ["suppliers", search],
    queryFn: () => api.get<Supplier[]>(`/api/suppliers${buildQuery({ search })}`),
  });
}

export function useSales(params: {
  from?: string;
  to?: string;
  search?: string;
  status?: string;
  limit?: number;
} = {}) {
  return useQuery({
    queryKey: ["sales", params],
    queryFn: () => api.get<Sale[]>(`/api/sales${buildQuery(params)}`),
  });
}

export function usePurchases(params: {
  from?: string;
  to?: string;
  search?: string;
  status?: string;
  limit?: number;
} = {}) {
  return useQuery({
    queryKey: ["purchases", params],
    queryFn: () => api.get<Purchase[]>(`/api/purchases${buildQuery(params)}`),
  });
}

export function useReturns(params: { from?: string; to?: string; type?: string } = {}) {
  return useQuery({
    queryKey: ["returns", params],
    queryFn: () => api.get<BusinessReturn[]>(`/api/returns${buildQuery(params)}`),
  });
}

export function useCashMovements(params: {
  from?: string;
  to?: string;
  method?: string;
  kind?: string;
} = {}) {
  return useQuery({
    queryKey: ["cash", params],
    queryFn: () => api.get<CashMovement[]>(`/api/cash${buildQuery(params)}`),
  });
}

export function useCashSummary(params: { from?: string; to?: string } = {}) {
  return useQuery({
    queryKey: ["cash-summary", params],
    queryFn: () => api.get<CashSummary>(`/api/cash/summary${buildQuery(params)}`),
  });
}

export function useKardex(productId: number | null, params: { from?: string; to?: string } = {}) {
  return useQuery({
    queryKey: ["kardex", productId, params],
    queryFn: () => api.get<KardexDetail>(`/api/kardex/${productId}${buildQuery(params)}`),
    enabled: Boolean(productId),
  });
}

export function useUsers() {
  return useQuery({
    queryKey: ["users"],
    queryFn: () => api.get<UserAccount[]>("/api/users"),
  });
}

/* ------------------------------------------------------------ Mutaciones */

function useInvalidateAll() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

export function useCreateProduct() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: unknown) => api.post<Product>("/api/products", body),
    onSuccess: invalidate,
  });
}

export function useUpdateProduct() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: unknown }) =>
      api.patch<Product>(`/api/products/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useAdjustStock() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: { quantity: number; reason: string } }) =>
      api.post<Product>(`/api/products/${id}/adjust`, body),
    onSuccess: invalidate,
  });
}

export function useCreateSupplier() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: unknown) => api.post<Supplier>("/api/suppliers", body),
    onSuccess: invalidate,
  });
}

export function useUpdateSupplier() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: unknown }) =>
      api.patch<Supplier>(`/api/suppliers/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useCreateSale() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: unknown) => api.post<Sale>("/api/sales", body),
    onSuccess: invalidate,
  });
}

export function useCreatePurchase() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: unknown) => api.post<Purchase>("/api/purchases", body),
    onSuccess: invalidate,
  });
}

export function useCreateReturn() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: unknown) => api.post<BusinessReturn>("/api/returns", body),
    onSuccess: invalidate,
  });
}

export function useCreateCashMovement() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: unknown) => api.post<CashMovement>("/api/cash", body),
    onSuccess: invalidate,
  });
}

export function useCreateUser() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: unknown) => api.post<UserAccount>("/api/users", body),
    onSuccess: invalidate,
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: async ({ id, body }: { id: number; body: unknown }) => {
      const saved = await api.patch<UserAccount & { token?: string }>(`/api/users/${id}`, body);
      // Llega cuando cambiaste tu propia contraseña: se guarda antes de volver a consultar.
      if (saved.token) replaceToken(saved.token);
      return saved;
    },
    onSuccess: invalidate,
  });
}
