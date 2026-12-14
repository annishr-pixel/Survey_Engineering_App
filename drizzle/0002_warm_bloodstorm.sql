CREATE TABLE "site_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"survey_id" uuid NOT NULL,
	"job_id" text NOT NULL,
	"surveyor_id" uuid NOT NULL,
	"clock_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"clock_in_lat" double precision,
	"clock_in_lng" double precision,
	"clock_in_accuracy_m" real,
	"clock_in_distance_m" real,
	"clock_out_at" timestamp with time zone,
	"clock_out_lat" double precision,
	"clock_out_lng" double precision,
	"clock_out_accuracy_m" real,
	"clock_out_distance_m" real,
	"override_reason" text,
	"flagged" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lat" double precision;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lng" double precision;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "geocoded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "geocode_source" text;--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_surveyor_id_users_id_fk" FOREIGN KEY ("surveyor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_visits_survey_id_idx" ON "site_visits" USING btree ("survey_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_visits_one_open_per_survey" ON "site_visits" USING btree ("survey_id") WHERE "site_visits"."clock_out_at" IS NULL;