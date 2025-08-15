import * as React from "react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Download, Search, Clock, Users, Trophy } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";

const searchSchema = z.object({
  competitionYearId: z.string().min(1, "Competition year is required"),
  gender: z.string().min(1, "Gender is required"),
  ageGroup: z.string().min(1, "Age group is required"),
  event: z.string().min(1, "Event is required"),
  timeStandard: z.string().optional(),
  course: z.string().optional(),
  zone: z.string().optional(),
  lsc: z.string().optional(),
  maxResults: z.string().regex(/^\d+$/, "Max results must be a number").default("100"),
  excludeForeign: z.boolean().default(true),
  bestTimesOnly: z.boolean().default(true),
  // Filters for results
  filterLsc: z.string().optional(),
  filterTeam: z.string().optional(),
});

type SearchFormData = z.infer<typeof searchSchema>;

interface SearchResult {
  rank: number;
  swim_time: string;
  name: string;
  age: number;
  team: string;
  lsc: string;
  meet: string;
  time_standard: string;
  is_foreign?: boolean;
}

interface ScrapingJob {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  competitionYearId: string;
  gender: string;
  ageGroup: string;
  event: string;
  timeStandard?: string | null;
  course?: string | null;
  zone?: string | null;
  lsc?: string | null;
  maxResults: number;
  excludeForeign: boolean;
  bestTimesOnly: boolean;
  results?: SearchResult[] | null;
  error?: string | null;
  createdAt: string;
  completedAt?: string | null;
}

export default function Home() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'search' | 'results' | 'jobs'>('search');
  const [filteredResults, setFilteredResults] = useState<SearchResult[]>([]);
  const [availableLscs, setAvailableLscs] = useState<string[]>([]);
  const [availableTeams, setAvailableTeams] = useState<string[]>([]);

  const form = useForm<SearchFormData>({
    resolver: zodResolver(searchSchema),
    defaultValues: {
      competitionYearId: "2025",
      gender: "Female",
      ageGroup: "Open",
      event: "50 FR SCY",
      lsc: "Pacific Swimming",
      maxResults: "100",
      excludeForeign: true,
      bestTimesOnly: true,
      filterLsc: "all",
      filterTeam: "all",
    },
  });

  // Fetch scraping jobs with automatic refresh
  const { data: jobs = [], isLoading: jobsLoading } = useQuery({
    queryKey: ['/api/scraping-jobs'],
    enabled: activeTab === 'jobs' || activeTab === 'results',
    refetchInterval: 2000, // Refresh every 2 seconds to show job updates
    refetchIntervalInBackground: false,
  });

  // Create scraping job mutation
  const createJobMutation = useMutation({
    mutationFn: async (data: SearchFormData) => {
      // Convert maxResults to number before sending
      const processedData = {
        ...data,
        maxResults: parseInt(data.maxResults, 10)
      };
      
      const response = await fetch('/api/scraping-jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(processedData),
      });
      if (!response.ok) {
        throw new Error('Failed to create scraping job');
      }
      return response.json();
    },
    onSuccess: (data: any) => {
      toast({
        title: "Scraping job started",
        description: `Job ${data.id} has been queued for processing.`,
      });
      queryClient.invalidateQueries({ queryKey: ['/api/scraping-jobs'] });
      setActiveTab('jobs');
    },
    onError: (error: any) => {
      toast({
        title: "Failed to start scraping",
        description: error.message || "An error occurred while starting the scraping job.",
        variant: "destructive",
      });
    },
  });

  // Download results mutation
  const downloadMutation = useMutation({
    mutationFn: async ({ jobId, format }: { jobId: string; format: 'csv' | 'json' }) => {
      const response = await fetch(`/api/scraping-jobs/${jobId}/download?format=${format}`);
      if (!response.ok) {
        throw new Error('Failed to download results');
      }
      return response.text();
    },
    onSuccess: (data: string, variables) => {
      // Create download link
      const blob = new Blob([data], { 
        type: variables.format === 'csv' ? 'text/csv' : 'application/json' 
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `swimming_results_${Date.now()}.${variables.format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      toast({
        title: "Download started",
        description: `Results are being downloaded as ${variables.format.toUpperCase()}.`,
      });
    },
  });

  const onSubmit = (data: SearchFormData) => {
    createJobMutation.mutate(data);
  };

  // Filter results based on LSC and team
  const applyFilters = (results: SearchResult[], lsc: string, team: string) => {
    return results.filter(result => {
      const lscMatch = !lsc || lsc === 'all' || result.lsc === lsc;
      const teamMatch = !team || team === 'all' || result.team.toLowerCase().includes(team.toLowerCase());
      return lscMatch && teamMatch;
    });
  };

  // Update available LSCs and teams when jobs change
  React.useEffect(() => {
    const allResults: SearchResult[] = [];
    (jobs as ScrapingJob[]).forEach((job: ScrapingJob) => {
      if (job.results) {
        allResults.push(...(job.results as SearchResult[]));
      }
    });

    const uniqueLscs = Array.from(new Set(allResults.map(r => r.lsc))).filter(Boolean).sort();
    const uniqueTeams = Array.from(new Set(allResults.map(r => r.team))).filter(Boolean).sort();
    
    // Only update if values actually changed to prevent infinite loops
    if (JSON.stringify(uniqueLscs) !== JSON.stringify(availableLscs)) {
      setAvailableLscs(uniqueLscs);
    }
    if (JSON.stringify(uniqueTeams) !== JSON.stringify(availableTeams)) {
      setAvailableTeams(uniqueTeams);
    }
  }, [jobs, availableLscs, availableTeams]);

  const competitionYears = [
    { value: "2025", display: "2025 (9/1/2024 - 8/31/2025)" },
    { value: "2024", display: "2024 (9/1/2023 - 8/31/2024)" },
    { value: "2023", display: "2023 (9/1/2022 - 8/31/2023)" },
    { value: "2022", display: "2022 (9/1/2021 - 8/31/2022)" },
    { value: "2021", display: "2021 (9/1/2020 - 8/31/2021)" },
    { value: "2020", display: "2020 (9/1/2019 - 8/31/2020)" },
    { value: "2019", display: "2019 (9/1/2018 - 8/31/2019)" },
    { value: "2018", display: "2018 (9/1/2017 - 8/31/2018)" },
    { value: "2017", display: "2017 (9/1/2016 - 8/31/2017)" },
    { value: "2016", display: "2016 (9/1/2015 - 8/31/2016)" },
    { value: "2015", display: "2015 (9/1/2014 - 8/31/2015)" },
    { value: "2014", display: "2014 (9/1/2013 - 8/31/2014)" },
    { value: "2013", display: "2013 (9/1/2012 - 8/31/2013)" },
    { value: "2012", display: "2012 (9/1/2011 - 8/31/2012)" },
    { value: "2011", display: "2011 (9/1/2010 - 8/31/2011)" },
    { value: "2010", display: "2010 (9/1/2009 - 8/31/2010)" },
  ];
  const genders = ['Female', 'Male', 'Mixed'];
  const ageGroups = ['Open', '10 & Under', '11-12', '13-14', '15-16', '17-18', '19 & Over'];
  const courses = ['SCY', 'SCM', 'LCM'];
  const timeStandards = [
    'Olympic Trials', 'Summer Nationals', 'Winter US Open', 
    'Summer Juniors', 'Winter Juniors', 'Futures', 'AAAA', 'AAA', 'AA', 'A', 'BB', 'B'
  ];

  const lscOptions = [
    'Adirondack Swimming', 'Alaska Swimming', 'Allegheny Mountain', 'Arizona Swimming', 
    'Arkansas Swimming', 'Border Swimming', 'Central California', 'Colorado Swimming', 
    'Connecticut Swimming', 'Florida Gold Coast', 'Florida Swimming', 'Georgia Swimming', 
    'Gulf Swimming', 'Hawaiian Swimming', 'Illinois Swimming', 'Indiana Swimming', 
    'Inland Empire Swimming', 'Iowa Swimming', 'Kentucky Swimming', 'Lake Erie Swimming', 
    'Louisiana Swimming', 'Maine Swimming', 'Maryland Swimming', 'Metropolitan Swimming', 
    'Michigan Swimming', 'Middle Atlantic Swimming', 'Midwestern Swimming', 'Minnesota Swimming', 
    'Mississippi Swimming', 'Missouri Valley Swimming', 'Montana Swimming', 'New England Swimming', 
    'New Jersey Swimming', 'New Mexico Swimming', 'Niagara Swimming', 'North Carolina Swimming', 
    'North Dakota Swimming', 'North Texas Swimming', 'Ohio Swimming', 'Oklahoma Swimming', 
    'Oregon Swimming', 'Ozark Swimming', 'Pacific Northwest', 'Pacific Swimming', 
    'Potomac Valley Swimming', 'San Diego-Imperial', 'Sierra Nevada Swimming', 'Snake River Swimming', 
    'South Carolina Swimming', 'South Dakota Swimming', 'South Texas Swimming', 'Southeastern Swimming', 
    'Southern California', 'Utah Swimming', 'Virginia Swimming', 'West Texas Swimming', 
    'West Virginia Swimming', 'Wisconsin Swimming', 'Wyoming Swimming'
  ];

  const commonEvents = [
    '50 FR SCY', '100 FR SCY', '200 FR SCY', '500 FR SCY', '1650 FR SCY',
    '50 BK SCY', '100 BK SCY', '200 BK SCY',
    '50 BR SCY', '100 BR SCY', '200 BR SCY',
    '50 FL SCY', '100 FL SCY', '200 FL SCY',
    '100 IM SCY', '200 IM SCY', '400 IM SCY',
    '50 FR LCM', '100 FR LCM', '200 FR LCM', '400 FR LCM', '800 FR LCM', '1500 FR LCM',
    '100 IM LCM', '200 IM LCM', '400 IM LCM'
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-slate-100 dark:from-slate-900 dark:to-slate-800">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <Trophy className="h-10 w-10 text-blue-600" />
            <h1 className="text-4xl font-bold text-gray-900 dark:text-white">
              USA Swimming Data Scraper
            </h1>
          </div>
          <p className="text-lg text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
            Extract swimming competition results from the USA Swimming Data Hub. 
            Search by event, age group, and competition year to get detailed performance data.
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex justify-center mb-6">
          <div className="bg-white dark:bg-slate-800 rounded-lg p-1 shadow-md">
            <button
              onClick={() => setActiveTab('search')}
              className={`px-4 py-2 rounded-md transition-colors ${
                activeTab === 'search'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700'
              }`}
              data-testid="tab-search"
            >
              <Search className="h-4 w-4 inline mr-2" />
              Search
            </button>
            <button
              onClick={() => setActiveTab('results')}
              className={`px-4 py-2 rounded-md transition-colors ${
                activeTab === 'results'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700'
              }`}
              data-testid="tab-results"
            >
              <Trophy className="h-4 w-4 inline mr-2" />
              Results
            </button>
            <button
              onClick={() => setActiveTab('jobs')}
              className={`px-4 py-2 rounded-md transition-colors ${
                activeTab === 'jobs'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700'
              }`}
              data-testid="tab-jobs"
            >
              <Clock className="h-4 w-4 inline mr-2" />
              Jobs
            </button>
          </div>
        </div>

        {/* Search Tab */}
        {activeTab === 'search' && (
          <div className="max-w-4xl mx-auto">
            <Card>
              <CardHeader>
                <CardTitle>Search Swimming Results</CardTitle>
                <CardDescription>
                  Configure your search parameters to extract swimming competition data
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      <FormField
                        control={form.control}
                        name="competitionYearId"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Competition Year</FormLabel>
                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-competition-year">
                                  <SelectValue placeholder="Select year" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {competitionYears.map((year) => (
                                  <SelectItem key={year.value} value={year.value}>
                                    {year.display}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="gender"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Gender</FormLabel>
                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-gender">
                                  <SelectValue placeholder="Select gender" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {genders.map((gender) => (
                                  <SelectItem key={gender} value={gender}>
                                    {gender}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="ageGroup"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Age Group</FormLabel>
                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-age-group">
                                  <SelectValue placeholder="Select age group" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {ageGroups.map((group) => (
                                  <SelectItem key={group} value={group}>
                                    {group}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="event"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Event</FormLabel>
                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-event">
                                  <SelectValue placeholder="Select event" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {commonEvents.map((event) => (
                                  <SelectItem key={event} value={event}>
                                    {event}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="lsc"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>LSC (Optional)</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-lsc">
                                  <SelectValue placeholder="Any LSC" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="any">Any LSC</SelectItem>
                                {lscOptions.map((lsc) => (
                                  <SelectItem key={lsc} value={lsc}>
                                    {lsc}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="timeStandard"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Time Standard (Optional)</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-time-standard">
                                  <SelectValue placeholder="Any standard" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="none">Any standard</SelectItem>
                                {timeStandards.map((standard) => (
                                  <SelectItem key={standard} value={standard}>
                                    {standard}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="maxResults"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Max Results</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                type="number"
                                min="1"
                                max="1000"
                                placeholder="100"
                                data-testid="input-max-results"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="flex gap-4">
                      <FormField
                        control={form.control}
                        name="excludeForeign"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="checkbox-exclude-foreign"
                              />
                            </FormControl>
                            <div className="space-y-1 leading-none">
                              <FormLabel>Exclude Foreign Athletes</FormLabel>
                            </div>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="bestTimesOnly"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="checkbox-best-times"
                              />
                            </FormControl>
                            <div className="space-y-1 leading-none">
                              <FormLabel>Show Best Times Only</FormLabel>
                            </div>
                          </FormItem>
                        )}
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={createJobMutation.isPending}
                      className="w-full"
                      data-testid="button-start-scraping"
                    >
                      {createJobMutation.isPending ? (
                        <>
                          <Clock className="mr-2 h-4 w-4 animate-spin" />
                          Starting Scraping Job...
                        </>
                      ) : (
                        <>
                          <Search className="mr-2 h-4 w-4" />
                          Start Scraping
                        </>
                      )}
                    </Button>
                  </form>
                </Form>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Jobs Tab */}
        {activeTab === 'results' && (
          <div className="max-w-6xl mx-auto">
            <Card>
              <CardHeader>
                <CardTitle>Results & Filters</CardTitle>
                <CardDescription>
                  Filter results by LSC and team from your completed scraping jobs
                </CardDescription>
              </CardHeader>
              <CardContent>
                {/* Filter Controls */}
                <div className="mb-6 p-4 bg-gray-50 dark:bg-slate-800 rounded-lg">
                  <h3 className="text-lg font-semibold mb-4">Filter Results</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-2">Filter by LSC</label>
                      <Select
                        value={form.watch('filterLsc') || ''}
                        onValueChange={(value) => form.setValue('filterLsc', value)}
                      >
                        <SelectTrigger data-testid="filter-lsc">
                          <SelectValue placeholder="All LSCs" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All LSCs</SelectItem>
                          {availableLscs.map((lsc) => (
                            <SelectItem key={lsc} value={lsc}>
                              {lsc}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-2">Filter by Team</label>
                      <Select
                        value={form.watch('filterTeam') || ''}
                        onValueChange={(value) => form.setValue('filterTeam', value)}
                      >
                        <SelectTrigger data-testid="filter-team">
                          <SelectValue placeholder="All Teams" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Teams</SelectItem>
                          {availableTeams.map((team) => (
                            <SelectItem key={team} value={team}>
                              {team}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Results Display */}
                {(jobs as ScrapingJob[]).length === 0 ? (
                  <div className="text-center py-8">
                    <Trophy className="h-12 w-12 mx-auto mb-4 text-gray-400" />
                    <p className="text-gray-500 mb-4">No results available yet</p>
                    <Button onClick={() => setActiveTab('search')}>
                      Create Your First Scraping Job
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {(jobs as ScrapingJob[]).filter((job: ScrapingJob) => job.status === 'completed' && job.results).map((job: ScrapingJob) => {
                      const filteredResults = applyFilters(
                        (job.results as SearchResult[]) || [], 
                        form.watch('filterLsc') || '', 
                        form.watch('filterTeam') || ''
                      );

                      if (filteredResults.length === 0) return null;

                      return (
                        <div key={job.id} className="border rounded-lg p-4 bg-white dark:bg-slate-800">
                          <h3 className="text-lg font-semibold mb-2">
                            {job.event} - {job.gender} {job.ageGroup} ({job.competitionYearId})
                          </h3>
                          <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                            Showing {filteredResults.length} of {job.results?.length || 0} results
                          </p>
                          
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b">
                                  <th className="text-left p-2">Rank</th>
                                  <th className="text-left p-2">Time</th>
                                  <th className="text-left p-2">Name</th>
                                  <th className="text-left p-2">Age</th>
                                  <th className="text-left p-2">LSC</th>
                                  <th className="text-left p-2">Team</th>
                                  <th className="text-left p-2">Meet</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filteredResults.slice(0, 50).map((result, idx) => (
                                  <tr key={idx} className="border-b hover:bg-gray-50 dark:hover:bg-slate-700">
                                    <td className="p-2">{result.rank}</td>
                                    <td className="p-2 font-mono">{result.swim_time}</td>
                                    <td className="p-2 font-medium">{result.name}</td>
                                    <td className="p-2">{result.age}</td>
                                    <td className="p-2">{result.lsc}</td>
                                    <td className="p-2">{result.team}</td>
                                    <td className="p-2">{result.meet}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {filteredResults.length > 50 && (
                            <p className="text-sm text-gray-500 mt-2">
                              Showing first 50 results. Use filters to narrow down or download full data.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'jobs' && (
          <div className="max-w-6xl mx-auto">
            <Card>
              <CardHeader>
                <CardTitle>Scraping Jobs</CardTitle>
                <CardDescription>
                  View and manage your scraping jobs
                </CardDescription>
              </CardHeader>
              <CardContent>
                {jobsLoading ? (
                  <div className="text-center py-8">
                    <Clock className="h-8 w-8 animate-spin mx-auto mb-4 text-gray-400" />
                    <p className="text-gray-500">Loading jobs...</p>
                  </div>
                ) : (jobs as ScrapingJob[]).length === 0 ? (
                  <div className="text-center py-8">
                    <Users className="h-12 w-12 mx-auto mb-4 text-gray-400" />
                    <p className="text-gray-500 mb-4">No scraping jobs found</p>
                    <Button onClick={() => setActiveTab('search')}>
                      Create Your First Job
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(jobs as ScrapingJob[]).map((job: ScrapingJob) => (
                      <div
                        key={job.id}
                        className="border rounded-lg p-4 bg-white dark:bg-slate-800"
                        data-testid={`job-${job.id}`}
                      >
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <h3 className="font-semibold text-lg">
                              {job.event} - {job.gender} {job.ageGroup}
                            </h3>
                            <p className="text-sm text-gray-600 dark:text-gray-400">
                              Year: {job.competitionYearId} | Max Results: {job.maxResults}
                            </p>
                            <p className="text-xs text-gray-500">
                              Created: {new Date(job.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-medium ${
                                job.status === 'completed'
                                  ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                                  : job.status === 'running'
                                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
                                  : job.status === 'failed'
                                  ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                                  : 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                              }`}
                              data-testid={`status-${job.id}`}
                            >
                              {job.status}
                            </span>
                          </div>
                        </div>

                        {job.status === 'completed' && job.results && (
                          <div className="mt-3 pt-3 border-t">
                            <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                              Found {job.results.length} results
                            </p>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => downloadMutation.mutate({ jobId: job.id, format: 'csv' })}
                                disabled={downloadMutation.isPending}
                                data-testid={`download-csv-${job.id}`}
                              >
                                <Download className="h-4 w-4 mr-1" />
                                CSV
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => downloadMutation.mutate({ jobId: job.id, format: 'json' })}
                                disabled={downloadMutation.isPending}
                                data-testid={`download-json-${job.id}`}
                              >
                                <Download className="h-4 w-4 mr-1" />
                                JSON
                              </Button>
                            </div>
                          </div>
                        )}

                        {job.status === 'failed' && job.error && (
                          <div className="mt-3 pt-3 border-t">
                            <p className="text-sm text-red-600 dark:text-red-400">
                              Error: {job.error}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}