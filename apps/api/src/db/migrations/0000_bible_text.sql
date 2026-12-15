CREATE TABLE "books" (
	"id" text PRIMARY KEY NOT NULL,
	"position" smallint NOT NULL,
	"name" text NOT NULL,
	"testament" text NOT NULL,
	"chapters" smallint NOT NULL,
	CONSTRAINT "books_position_unique" UNIQUE("position"),
	CONSTRAINT "books_position_check" CHECK ("books"."position" BETWEEN 1 AND 66),
	CONSTRAINT "books_testament_check" CHECK ("books"."testament" IN ('OT', 'NT')),
	CONSTRAINT "books_chapters_check" CHECK ("books"."chapters" >= 1)
);
--> statement-breakpoint
CREATE TABLE "chapters" (
	"translation_id" text NOT NULL,
	"book_id" text NOT NULL,
	"chapter" smallint NOT NULL,
	"osis" text NOT NULL,
	"verse_count" smallint NOT NULL,
	"superscription" text,
	CONSTRAINT "chapters_translation_id_book_id_chapter_pk" PRIMARY KEY("translation_id","book_id","chapter"),
	CONSTRAINT "chapters_translation_osis_unique" UNIQUE("translation_id","osis"),
	CONSTRAINT "chapters_chapter_check" CHECK ("chapters"."chapter" >= 1),
	CONSTRAINT "chapters_verse_count_check" CHECK ("chapters"."verse_count" >= 1),
	CONSTRAINT "chapters_osis_check" CHECK ("chapters"."osis" = "chapters"."book_id" || '.' || "chapters"."chapter"::text),
	CONSTRAINT "chapters_superscription_check" CHECK ("chapters"."superscription" <> '')
);
--> statement-breakpoint
CREATE TABLE "translations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"source_provider" text NOT NULL,
	"source_id" text NOT NULL,
	"source_url" text NOT NULL,
	"source_sha256" text NOT NULL,
	CONSTRAINT "translations_id_check" CHECK ("translations"."id" IN ('BSB', 'KJV', 'WEB'))
);
--> statement-breakpoint
CREATE TABLE "verses" (
	"translation_id" text NOT NULL,
	"book_id" text NOT NULL,
	"chapter" smallint NOT NULL,
	"verse" smallint NOT NULL,
	"osis" text NOT NULL,
	"text" text,
	"omitted" boolean NOT NULL,
	CONSTRAINT "verses_translation_id_book_id_chapter_verse_pk" PRIMARY KEY("translation_id","book_id","chapter","verse"),
	CONSTRAINT "verses_translation_osis_unique" UNIQUE("translation_id","osis"),
	CONSTRAINT "verses_verse_check" CHECK ("verses"."verse" >= 1),
	CONSTRAINT "verses_osis_check" CHECK ("verses"."osis" = "verses"."book_id" || '.' || "verses"."chapter"::text || '.' || "verses"."verse"::text),
	CONSTRAINT "verses_text_check" CHECK (("verses"."omitted" AND "verses"."text" IS NULL) OR (NOT "verses"."omitted" AND "verses"."text" IS NOT NULL AND "verses"."text" <> ''))
);
--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_translation_id_translations_id_fk" FOREIGN KEY ("translation_id") REFERENCES "public"."translations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verses" ADD CONSTRAINT "verses_chapter_fk" FOREIGN KEY ("translation_id","book_id","chapter") REFERENCES "public"."chapters"("translation_id","book_id","chapter") ON DELETE no action ON UPDATE no action;