CREATE TYPE "public"."video_status" AS ENUM('pending', 'fetched', 'gone', 'failed');--> statement-breakpoint
CREATE TABLE "videos" (
	"id" serial PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"status" "video_status" DEFAULT 'pending' NOT NULL,
	"title" text,
	"channel" text,
	"detail" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"fetched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "videos_url_unique" UNIQUE("url")
);
--> statement-breakpoint
ALTER TABLE "documents" ALTER COLUMN "repo_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "video_id" integer;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_video_idx" ON "documents" USING btree ("video_id");--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_one_owner" CHECK (("documents"."repo_id" is null) <> ("documents"."video_id" is null));