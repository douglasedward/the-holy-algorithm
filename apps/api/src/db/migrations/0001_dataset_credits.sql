CREATE TABLE "dataset_files" (
	"dataset_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"sha256" text NOT NULL,
	CONSTRAINT "dataset_files_dataset_id_name_pk" PRIMARY KEY("dataset_id","name"),
	CONSTRAINT "dataset_files_sha256_check" CHECK ("dataset_files"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "datasets" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"creator" text NOT NULL,
	"homepage" text NOT NULL,
	"version" text NOT NULL,
	"doi" text NOT NULL,
	"license" text NOT NULL,
	"license_url" text NOT NULL,
	"credit" text NOT NULL,
	CONSTRAINT "datasets_id_check" CHECK ("datasets"."id" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "datasets_credit_check" CHECK ("datasets"."credit" <> '')
);
--> statement-breakpoint
ALTER TABLE "dataset_files" ADD CONSTRAINT "dataset_files_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE no action ON UPDATE no action;