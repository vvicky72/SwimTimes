import { sql } from "drizzle-orm";
import { pgTable, text, varchar, boolean, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const scrapingJobs = pgTable("scraping_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  status: text("status").notNull().default("pending"), // pending, running, completed, failed
  competitionYearId: text("competition_year_id").notNull(),
  gender: text("gender").notNull(),
  ageGroup: text("age_group").notNull(),
  event: text("event").notNull(),
  timeStandard: text("time_standard"),
  course: text("course"),
  zone: text("zone"),
  lsc: text("lsc"),
  maxResults: integer("max_results").notNull().default(100),
  excludeForeign: boolean("exclude_foreign").notNull().default(false),
  bestTimesOnly: boolean("best_times_only").notNull().default(false),
  results: jsonb("results"), // Store scraped results as JSON
  error: text("error"), // Error message if scraping failed
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  completedAt: timestamp("completed_at"),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export const insertScrapingJobSchema = createInsertSchema(scrapingJobs).pick({
  competitionYearId: true,
  gender: true,
  ageGroup: true,
  event: true,
  timeStandard: true,
  course: true,
  zone: true,
  lsc: true,
  maxResults: true,
  excludeForeign: true,
  bestTimesOnly: true,
}).extend({
  maxResults: z.number().min(1).max(1000).default(100),
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type InsertScrapingJob = z.infer<typeof insertScrapingJobSchema>;
export type ScrapingJob = typeof scrapingJobs.$inferSelect;
