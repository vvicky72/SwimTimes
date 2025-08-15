import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertScrapingJobSchema } from "@shared/schema";
import { exec } from "child_process";
import { promisify } from "util";
import path from "path";

const execAsync = promisify(exec);

export async function registerRoutes(app: Express): Promise<Server> {
  // Get all scraping jobs
  app.get("/api/scraping-jobs", async (req, res) => {
    try {
      const jobs = await storage.getAllScrapingJobs();
      res.json(jobs);
    } catch (error) {
      console.error("Error fetching scraping jobs:", error);
      res.status(500).json({ error: "Failed to fetch scraping jobs" });
    }
  });

  // Get a specific scraping job
  app.get("/api/scraping-jobs/:id", async (req, res) => {
    try {
      const job = await storage.getScrapingJob(req.params.id);
      if (!job) {
        return res.status(404).json({ error: "Job not found" });
      }
      res.json(job);
    } catch (error) {
      console.error("Error fetching scraping job:", error);
      res.status(500).json({ error: "Failed to fetch scraping job" });
    }
  });

  // Create a new scraping job
  app.post("/api/scraping-jobs", async (req, res) => {
    try {
      const validatedData = insertScrapingJobSchema.parse(req.body);
      const job = await storage.createScrapingJob(validatedData);
      
      // Start the scraping process asynchronously
      processScrapingJob(job.id);
      
      res.status(201).json(job);
    } catch (error: any) {
      console.error("Error creating scraping job:", error);
      if (error.name === "ZodError") {
        return res.status(400).json({ error: "Invalid job parameters", details: error.errors });
      }
      res.status(500).json({ error: "Failed to create scraping job" });
    }
  });

  // Download job results
  app.get("/api/scraping-jobs/:id/download", async (req, res) => {
    try {
      const job = await storage.getScrapingJob(req.params.id);
      if (!job) {
        return res.status(404).json({ error: "Job not found" });
      }
      
      if (job.status !== "completed" || !job.results) {
        return res.status(400).json({ error: "Job not completed or has no results" });
      }

      const format = req.query.format || "json";
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      
      if (format === "csv") {
        // Convert JSON results to CSV
        const results = job.results as any[];
        if (results.length === 0) {
          return res.status(400).json({ error: "No results to download" });
        }
        
        const headers = Object.keys(results[0]);
        const csvContent = [
          headers.join(","),
          ...results.map(row => 
            headers.map(header => {
              const value = row[header];
              // Escape commas and quotes in CSV
              if (typeof value === "string" && (value.includes(",") || value.includes('"'))) {
                return `"${value.replace(/"/g, '""')}"`;
              }
              return value || "";
            }).join(",")
          )
        ].join("\n");
        
        const filename = `swimming_results_${job.event.replace(/\s+/g, "_")}_${timestamp}.csv`;
        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.send(csvContent);
      } else {
        // JSON format
        const filename = `swimming_results_${job.event.replace(/\s+/g, "_")}_${timestamp}.json`;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.json({
          metadata: {
            job_id: job.id,
            export_timestamp: new Date().toISOString(),
            search_parameters: {
              competitionYearId: job.competitionYearId,
              gender: job.gender,
              ageGroup: job.ageGroup,
              event: job.event,
              timeStandard: job.timeStandard,
              maxResults: job.maxResults,
            },
            total_results: Array.isArray(job.results) ? job.results.length : 0,
          },
          results: job.results,
        });
      }
    } catch (error) {
      console.error("Error downloading job results:", error);
      res.status(500).json({ error: "Failed to download results" });
    }
  });

  // Process scraping job asynchronously
  async function processScrapingJob(jobId: string) {
    try {
      // Update job status to running
      await storage.updateScrapingJob(jobId, { status: "running" });
      
      const job = await storage.getScrapingJob(jobId);
      if (!job) {
        throw new Error("Job not found");
      }

      // Build command line arguments for the Python scraper
      const args = [
        `--year=${job.competitionYearId}`,
        `--gender=${job.gender}`,
        `--age-group="${job.ageGroup}"`,
        `--event="${job.event}"`,
        `--max-results=${job.maxResults}`,
        `--format=json`,
      ];

      if (job.timeStandard && job.timeStandard !== "none") {
        args.push(`--time-standard="${job.timeStandard}"`);
      }
      if (job.course) {
        args.push(`--course=${job.course}`);
      }
      if (job.zone) {
        args.push(`--zone="${job.zone}"`);
      }
      if (job.lsc) {
        args.push(`--lsc="${job.lsc}"`);
      }
      if (job.excludeForeign) {
        args.push("--exclude-foreign");
      }
      if (job.bestTimesOnly) {
        args.push("--best-times-only");
      }

      // Use sample scraper for now (can switch to main.py later)
      const pythonCommand = `python sample_scraper.py ${args.join(" ")}`;
      console.log(`Running scraper command: ${pythonCommand}`);
      
      const { stdout, stderr } = await execAsync(pythonCommand, {
        cwd: process.cwd(),
        timeout: 300000, // 5 minutes timeout
      });

      if (stderr) {
        console.warn("Scraper stderr:", stderr);
      }

      // Parse the output to get the results file path
      const lines = stdout.split("\n");
      let resultsFilePath = null;
      
      for (const line of lines) {
        if (line.includes("Results exported to:")) {
          resultsFilePath = line.split("Results exported to:")[1].trim();
          break;
        }
      }

      if (!resultsFilePath) {
        throw new Error("Could not find results file path in scraper output");
      }

      // Read the results file
      const fs = await import("fs/promises");
      const resultsContent = await fs.readFile(resultsFilePath, "utf-8");
      const resultsData = JSON.parse(resultsContent);

      // Update job with results
      await storage.updateScrapingJob(jobId, {
        status: "completed",
        results: resultsData.results || [],
        completedAt: new Date(),
      });

      console.log(`Scraping job ${jobId} completed successfully`);

    } catch (error: any) {
      console.error(`Scraping job ${jobId} failed:`, error);
      await storage.updateScrapingJob(jobId, {
        status: "failed",
        error: error.message || "Unknown error occurred",
        completedAt: new Date(),
      });
    }
  }

  const httpServer = createServer(app);

  return httpServer;
}
