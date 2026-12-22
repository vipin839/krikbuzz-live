CREATE TABLE "ai_usage" (
	"day" date NOT NULL,
	"kind" varchar(12) NOT NULL,
	"match_id" varchar(64) NOT NULL,
	"cycle_number" integer NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ai_usage_day_kind_match_id_cycle_number_pk" PRIMARY KEY("day","kind","match_id","cycle_number")
);
