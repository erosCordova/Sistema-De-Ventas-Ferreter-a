CREATE TABLE "store_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"store_name" text DEFAULT 'Mi Ferretería' NOT NULL,
	"whatsapp" text DEFAULT '' NOT NULL,
	"yape_number" text DEFAULT '' NOT NULL,
	"plin_number" text DEFAULT '' NOT NULL,
	"payee_name" text DEFAULT '' NOT NULL,
	"bank_account" text DEFAULT '' NOT NULL,
	"cod_enabled" boolean DEFAULT true NOT NULL,
	"delivery_enabled" boolean DEFAULT true NOT NULL,
	"delivery_fee" numeric(14, 2) DEFAULT '8' NOT NULL,
	"free_delivery_from" numeric(14, 2) DEFAULT '150' NOT NULL,
	"delivery_area" text DEFAULT '' NOT NULL,
	"pickup_address" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_listings" (
	"product_id" integer PRIMARY KEY NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"image_url" text,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"percent" integer NOT NULL,
	"min_total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"phone" text,
	"active" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "online_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"status" text DEFAULT 'nuevo' NOT NULL,
	"customer_name" text NOT NULL,
	"customer_phone" text NOT NULL,
	"customer_email" text,
	"customer_doc" text,
	"receipt_type" text DEFAULT 'boleta' NOT NULL,
	"receipt_channel" text DEFAULT 'whatsapp' NOT NULL,
	"delivery_type" text NOT NULL,
	"address" text,
	"reference" text,
	"payment_method" text NOT NULL,
	"payment_ref" text,
	"cash_tendered" numeric(14, 2),
	"notes" text,
	"subtotal" numeric(14, 2) NOT NULL,
	"igv" numeric(14, 2) NOT NULL,
	"items_total" numeric(14, 2) NOT NULL,
	"discount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"delivery_fee" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"promo_code" text,
	"sale_id" integer,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"prepared_at" timestamp with time zone,
	"dispatched_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "online_order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"line_subtotal" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_vouchers" (
	"order_id" integer PRIMARY KEY NOT NULL,
	"data_url" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_listings" ADD CONSTRAINT "product_listings_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "online_order_items" ADD CONSTRAINT "online_order_items_order_id_online_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."online_orders"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "online_order_items" ADD CONSTRAINT "online_order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "order_vouchers" ADD CONSTRAINT "order_vouchers_order_id_online_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."online_orders"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "promotions_code_unique" ON "promotions" USING btree ("code");
--> statement-breakpoint
CREATE UNIQUE INDEX "online_orders_token_unique" ON "online_orders" USING btree ("token");
--> statement-breakpoint
CREATE INDEX "online_orders_status_idx" ON "online_orders" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "online_orders_phone_idx" ON "online_orders" USING btree ("customer_phone");
--> statement-breakpoint
CREATE INDEX "online_order_items_order_idx" ON "online_order_items" USING btree ("order_id");