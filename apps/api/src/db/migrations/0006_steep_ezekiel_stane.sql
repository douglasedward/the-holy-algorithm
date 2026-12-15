CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TABLE "counters_daily" (
	"date" text NOT NULL,
	"metric" text NOT NULL,
	"key" text NOT NULL,
	"count" bigint NOT NULL,
	CONSTRAINT "counters_daily_date_metric_key_pk" PRIMARY KEY("date","metric","key"),
	CONSTRAINT "counters_daily_date_check" CHECK ("counters_daily"."date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
	CONSTRAINT "counters_daily_count_check" CHECK ("counters_daily"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "verse_embeddings" (
	"osis" text PRIMARY KEY NOT NULL,
	"model" text NOT NULL,
	"embedding" vector(1536) NOT NULL,
	CONSTRAINT "verse_embeddings_model_check" CHECK ("verse_embeddings"."model" <> '')
);
--> statement-breakpoint
CREATE INDEX "verse_embeddings_cosine_idx" ON "verse_embeddings" USING hnsw ("embedding" vector_cosine_ops);
