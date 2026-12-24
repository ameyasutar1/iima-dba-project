"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api, errorMessage, type AdminMe, type Cart, type Me } from "./api";

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/auth/me"), staleTime: 60_000 });
}

export function useAdminMe() {
  return useQuery({
    queryKey: ["admin-me"],
    queryFn: () => api<AdminMe>("/admin/auth/me"),
    retry: false,
    staleTime: 60_000,
  });
}

export function useCart(enabled = true) {
  return useQuery({ queryKey: ["cart"], queryFn: () => api<Cart>("/cart"), enabled });
}

/** Add to cart; keeps the header badge and cart page in sync without refetching. */
export function useAddToCart() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (v: { product_id: number; quantity?: number; name?: string }) =>
      api<Cart>("/cart/items", { body: { product_id: v.product_id, quantity: v.quantity ?? 1 } }),
    onSuccess: (cart, v) => {
      qc.setQueryData(["cart"], cart);
      qc.setQueryData<Me>(["me"], (me) => (me ? { ...me, cart_count: cart.count } : me));
      toast.success(v.name ? `Added "${v.name}"` : "Added to cart", {
        description: `${cart.count} item${cart.count === 1 ? "" : "s"} in your cart`,
        action: { label: "View cart", onClick: () => router.push("/cart", { transitionTypes: ["nav-forward"] }) },
      });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}
