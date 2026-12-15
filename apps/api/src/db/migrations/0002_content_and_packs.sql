CREATE TABLE "drafts" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "drafts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"group_key" text NOT NULL,
	"item_key" text NOT NULL,
	"position" smallint NOT NULL,
	"osis" text NOT NULL,
	"source" text NOT NULL,
	"rationale" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"run_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "drafts_kind_check" CHECK ("drafts"."kind" IN ('moment_verse', 'votd')),
	CONSTRAINT "drafts_status_check" CHECK ("drafts"."status" IN ('draft', 'approved', 'rejected')),
	CONSTRAINT "drafts_moment_verse_check" CHECK ("drafts"."kind" <> 'moment_verse' OR ("drafts"."group_key" ~ '^[a-z]+(-[a-z]+)*$' AND "drafts"."item_key" = "drafts"."osis" AND "drafts"."position" BETWEEN 1 AND 12)),
	CONSTRAINT "drafts_votd_check" CHECK ("drafts"."kind" <> 'votd' OR ("drafts"."item_key" ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' AND "drafts"."group_key" = left("drafts"."item_key", 2) AND "drafts"."position" = right("drafts"."item_key", 2)::smallint)),
	CONSTRAINT "drafts_osis_check" CHECK ("drafts"."osis" ~ '^[0-9A-Z]{3}\.[0-9]+\.[0-9]+(-[0-9A-Z]{3}\.[0-9]+\.[0-9]+)?$'),
	CONSTRAINT "drafts_rationale_check" CHECK ("drafts"."rationale" <> ''),
	CONSTRAINT "drafts_reviewed_check" CHECK (("drafts"."status" = 'draft') = ("drafts"."reviewed_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "pack_files" (
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"sha256" text NOT NULL,
	"bytes" integer NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "pack_files_version_name_pk" PRIMARY KEY("version","name"),
	CONSTRAINT "pack_files_name_check" CHECK ("pack_files"."name" ~ '^[a-z]+$'),
	CONSTRAINT "pack_files_sha256_check" CHECK ("pack_files"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "pack_files_bytes_check" CHECK ("pack_files"."bytes" = octet_length("pack_files"."body"))
);
--> statement-breakpoint
CREATE TABLE "pack_versions" (
	"version" integer PRIMARY KEY NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"current" boolean DEFAULT false NOT NULL,
	CONSTRAINT "pack_versions_version_check" CHECK ("pack_versions"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "pack_files" ADD CONSTRAINT "pack_files_version_pack_versions_version_fk" FOREIGN KEY ("version") REFERENCES "public"."pack_versions"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "drafts_live_item_unique" ON "drafts" USING btree ("kind","group_key","item_key") WHERE "drafts"."status" <> 'rejected';--> statement-breakpoint
CREATE UNIQUE INDEX "drafts_live_position_unique" ON "drafts" USING btree ("kind","group_key","position") WHERE "drafts"."status" <> 'rejected';--> statement-breakpoint
CREATE UNIQUE INDEX "drafts_live_votd_osis_unique" ON "drafts" USING btree ("osis") WHERE "drafts"."kind" = 'votd' AND "drafts"."status" <> 'rejected';--> statement-breakpoint
CREATE UNIQUE INDEX "pack_versions_one_current" ON "pack_versions" USING btree ("current") WHERE "pack_versions"."current";