CREATE TABLE "pack_reservations" (
	"version" integer PRIMARY KEY NOT NULL,
	"reserved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pack_reservations_version_check" CHECK ("pack_reservations"."version" >= 1)
);
