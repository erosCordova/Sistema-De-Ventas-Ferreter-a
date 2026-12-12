import { describe, expect, it } from "vitest";
import { allowedActions, changeDue, normalizePhone, priceOrder } from "@/core/store";
import { assertWithinLimit, rateLimit } from "@/core/rate-limit";
import { orderCreateSchema } from "@/schemas/store";

const base = { deliveryType: "delivery" as const, deliveryFee: 8, freeDeliveryFrom: 150 };

describe("precio de un pedido en línea", () => {
  it("suma IGV y cobra delivery bajo la meta", () => {
    const price = priceOrder([{ productId: 1, quantity: 3, netPrice: 25 }], base);
    expect(price.itemsTotal).toBe(88.5);
    expect(price.deliveryFee).toBe(8);
    expect(price.total).toBe(96.5);
    expect(price.missingForFreeDelivery).toBe(61.5);
  });

  it("regala el delivery al llegar a la meta y nunca cobra en recojo", () => {
    const lines = [{ productId: 1, quantity: 6, netPrice: 25 }];
    expect(priceOrder(lines, base).deliveryFee).toBe(0);
    expect(priceOrder(lines, { ...base, freeDeliveryFrom: 0 }).deliveryFee).toBe(8);
    expect(priceOrder(lines, { ...base, deliveryType: "recojo", freeDeliveryFrom: 0 }).deliveryFee).toBe(0);
  });

  it("aplica el descuento antes de evaluar el delivery gratis", () => {
    const price = priceOrder([{ productId: 1, quantity: 6, netPrice: 25 }], { ...base, percent: 20 });
    expect(price.itemsTotal).toBe(141.6);
    expect(price.discount).toBe(35.4);
    expect(price.deliveryFee).toBe(8);
  });
});

describe("caja y contacto", () => {
  it("calcula el vuelto o avisa que falta", () => {
    expect(changeDue(96.5, 100)).toBe(3.5);
    expect(changeDue(96.5, 96.5)).toBe(0);
    expect(changeDue(96.5, 90)).toBeNull();
  });

  it("normaliza celulares peruanos", () => {
    expect(normalizePhone("+51 987 654 321")).toBe("987654321");
    expect(normalizePhone("12345")).toBeNull();
  });

  it("solo permite los pasos válidos de un pedido", () => {
    expect(allowedActions("nuevo", "delivery")).toEqual(["confirmar", "cancelar"]);
    expect(allowedActions("preparado", "recojo")).toEqual(["entregar", "cancelar"]);
    expect(allowedActions("entregado", "delivery")).toEqual([]);
  });
});

describe("seguridad", () => {
  it("corta tras demasiados intentos y se libera al pasar la ventana", () => {
    rateLimit("prueba", 2, 1000, 0);
    rateLimit("prueba", 2, 1000, 10);
    expect(() => rateLimit("prueba", 2, 1000, 20)).toThrow(/Demasiados/);
    expect(() => assertWithinLimit("prueba", 2, 2000)).not.toThrow();
  });

  const order = {
    customerName: "Cliente de prueba",
    customerPhone: "987654321",
    deliveryType: "recojo",
    paymentMethod: "yape",
    paymentRef: "001234",
    acceptPrivacy: true,
    items: [{ productId: 1, quantity: 1 }],
  };

  it("rechaza archivos que no son imágenes y pedidos sin prueba de pago", () => {
    expect(orderCreateSchema.safeParse(order).success).toBe(true);
    expect(orderCreateSchema.safeParse({ ...order, paymentRef: "" }).success).toBe(false);
    expect(
      orderCreateSchema.safeParse({ ...order, voucher: "data:image/png;base64,PHNjcmlwdD4=" }).success,
    ).toBe(false);
    expect(
      orderCreateSchema.safeParse({ ...order, voucher: "data:text/html;base64,PHNjcmlwdD4=" }).success,
    ).toBe(false);
  });

  it("exige RUC para factura y dirección para delivery", () => {
    expect(orderCreateSchema.safeParse({ ...order, receiptType: "factura" }).success).toBe(false);
    expect(orderCreateSchema.safeParse({ ...order, deliveryType: "delivery" }).success).toBe(false);
  });
});
