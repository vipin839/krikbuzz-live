CREATE TYPE "public"."user_role" AS ENUM('fan', 'admin');--> statement-breakpoint
CREATE TABLE "balls" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"seq" integer NOT NULL,
	"cycle_id" integer NOT NULL,
	"cycle_number" integer NOT NULL,
	"innings_id" integer NOT NULL,
	"innings_number" smallint NOT NULL,
	"batting_team" text NOT NULL,
	"bowling_team" text NOT NULL,
	"over_number" integer NOT NULL,
	"ball_in_over" smallint NOT NULL,
	"delivery_in_over" smallint NOT NULL,
	"batter" text NOT NULL,
	"non_striker" text NOT NULL,
	"bowler" text NOT NULL,
	"batter_runs" smallint NOT NULL,
	"extra_runs" smallint NOT NULL,
	"extra_type" varchar(8),
	"total_runs" smallint NOT NULL,
	"is_legal" boolean NOT NULL,
	"wicket_kind" varchar(16),
	"player_out" text,
	"fielder" text,
	"score_runs" integer NOT NULL,
	"score_wickets" smallint NOT NULL,
	"score_legal_balls" integer NOT NULL,
	"target" integer,
	"commentary" text,
	"commentary_status" varchar(8) DEFAULT 'pending' NOT NULL,
	"commentary_source" varchar(8),
	"commentary_attempts" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "balls_runs_ck" CHECK ("balls"."total_runs" = "balls"."batter_runs" + "balls"."extra_runs" and "balls"."batter_runs" >= 0 and "balls"."extra_runs" >= 0),
	CONSTRAINT "balls_ball_in_over_ck" CHECK ("balls"."ball_in_over" between 0 and 6),
	CONSTRAINT "balls_extra_type_ck" CHECK ("balls"."extra_type" is null or "balls"."extra_type" in ('wide','no_ball','bye','leg_bye')),
	CONSTRAINT "balls_seq_ck" CHECK ("balls"."seq" > 0)
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"moderation" varchar(8) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "innings" (
	"id" serial PRIMARY KEY NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"cycle_id" integer NOT NULL,
	"innings_number" smallint NOT NULL,
	"batting_team" text NOT NULL,
	"bowling_team" text NOT NULL,
	"runs" integer DEFAULT 0 NOT NULL,
	"wickets" integer DEFAULT 0 NOT NULL,
	"legal_balls" integer DEFAULT 0 NOT NULL,
	"extras" integer DEFAULT 0 NOT NULL,
	"target" integer,
	"status" varchar(16) DEFAULT 'in_progress' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "innings_number_ck" CHECK ("innings"."innings_number" in (1, 2)),
	CONSTRAINT "innings_wickets_ck" CHECK ("innings"."wickets" between 0 and 10)
);
--> statement-breakpoint
CREATE TABLE "innings_summaries" (
	"id" serial PRIMARY KEY NOT NULL,
	"innings_id" integer NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"cycle_number" integer NOT NULL,
	"innings_number" smallint NOT NULL,
	"batting_team" text NOT NULL,
	"summary" text NOT NULL,
	"highlights" jsonb NOT NULL,
	"source" varchar(8) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "innings_summaries_innings_id_unique" UNIQUE("innings_id")
);
--> statement-breakpoint
CREATE TABLE "match_cycles" (
	"id" serial PRIMARY KEY NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"cycle_number" integer NOT NULL,
	"status" varchar(16) DEFAULT 'in_progress' NOT NULL,
	"result" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"home_team" text NOT NULL,
	"away_team" text NOT NULL,
	"status" varchar(16) DEFAULT 'live' NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	"current_cycle_id" integer,
	"sim_state" jsonb,
	"last_result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"type" varchar(32) NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "overs" (
	"id" serial PRIMARY KEY NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"cycle_id" integer NOT NULL,
	"innings_id" integer NOT NULL,
	"innings_number" smallint NOT NULL,
	"over_number" integer NOT NULL,
	"bowler" text NOT NULL,
	"runs" integer DEFAULT 0 NOT NULL,
	"legal_balls" integer DEFAULT 0 NOT NULL,
	"status" varchar(16) DEFAULT 'in_progress' NOT NULL,
	"bucket" varchar(8),
	"truncated" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"scored_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"cycle_id" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"innings_number" smallint NOT NULL,
	"over_number" integer NOT NULL,
	"bucket" varchar(8) NOT NULL,
	"status" varchar(8) DEFAULT 'pending' NOT NULL,
	"actual_runs" integer,
	"actual_bucket" varchar(8),
	"points" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"scored_at" timestamp with time zone,
	CONSTRAINT "predictions_bucket_ck" CHECK ("predictions"."bucket" in ('0-5','6-10','11+'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(60) NOT NULL,
	"email" varchar(254) NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" DEFAULT 'fan' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_cycle_id_match_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."match_cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_cycle_id_match_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."match_cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overs" ADD CONSTRAINT "overs_cycle_id_match_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."match_cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overs" ADD CONSTRAINT "overs_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_cycle_id_match_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."match_cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "balls_match_seq_uq" ON "balls" USING btree ("match_id","seq");--> statement-breakpoint
CREATE INDEX "balls_innings_idx" ON "balls" USING btree ("innings_id","seq");--> statement-breakpoint
CREATE INDEX "balls_cycle_idx" ON "balls" USING btree ("cycle_id");--> statement-breakpoint
CREATE INDEX "chat_match_created_idx" ON "chat_messages" USING btree ("match_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "innings_cycle_number_uq" ON "innings" USING btree ("cycle_id","innings_number");--> statement-breakpoint
CREATE UNIQUE INDEX "match_cycles_match_cycle_uq" ON "match_cycles" USING btree ("match_id","cycle_number");--> statement-breakpoint
CREATE INDEX "outbox_unpublished_idx" ON "outbox" USING btree ("id") WHERE "outbox"."published_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "overs_innings_over_uq" ON "overs" USING btree ("innings_id","over_number");--> statement-breakpoint
CREATE INDEX "overs_unscored_idx" ON "overs" USING btree ("status","scored_at");--> statement-breakpoint
CREATE UNIQUE INDEX "predictions_one_per_over_uq" ON "predictions" USING btree ("match_id","cycle_id","user_id","innings_number","over_number");--> statement-breakpoint
CREATE INDEX "predictions_over_idx" ON "predictions" USING btree ("cycle_id","innings_number","over_number","status");--> statement-breakpoint
CREATE INDEX "predictions_leaderboard_idx" ON "predictions" USING btree ("match_id","user_id");