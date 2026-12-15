ALTER TABLE "drafts" DROP CONSTRAINT "drafts_kind_check";--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "payload" jsonb;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_note_context_check" CHECK ("drafts"."kind" NOT IN ('note', 'context') OR ("drafts"."group_key" = "drafts"."item_key" AND "drafts"."item_key" = "drafts"."osis" AND "drafts"."position" = 1));--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_payload_check" CHECK ("drafts"."kind" IN ('note', 'context') OR "drafts"."payload" IS NULL);--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_kind_check" CHECK ("drafts"."kind" IN ('moment_verse', 'votd', 'note', 'context'));