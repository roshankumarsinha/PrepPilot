CREATE TYPE "public"."agent_event_status" AS ENUM('ok', 'error');--> statement-breakpoint
CREATE TYPE "public"."agent_source" AS ENUM('mcp', 'claude-api');--> statement-breakpoint
CREATE TABLE "agent_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"client" text,
	"source" "agent_source" NOT NULL,
	"tool" text NOT NULL,
	"args" jsonb NOT NULL,
	"result_summary" text,
	"status" "agent_event_status" NOT NULL,
	"error" text,
	"latency_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "changed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "agent_events_created_idx" ON "agent_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "agent_events_session_idx" ON "agent_events" USING btree ("session_id");