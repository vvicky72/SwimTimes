#!/usr/bin/env python3
"""
USA Swimming Data Hub Scraper
Main CLI interface for scraping swimming competition results
"""

import argparse
import logging
import sys
from typing import Dict, Any
from scraper import USASwimmingScraper
from data_exporter import DataExporter
from config import Config

def setup_logging(verbose: bool = False):
    """Setup logging configuration"""
    level = logging.DEBUG if verbose else logging.INFO
    logging.basicConfig(
        level=level,
        format='%(asctime)s - %(levelname)s - %(message)s',
        handlers=[
            logging.StreamHandler(sys.stdout),
            logging.FileHandler('scraper.log')
        ]
    )

def parse_arguments():
    """Parse command line arguments"""
    parser = argparse.ArgumentParser(
        description='USA Swimming Data Hub Scraper',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python main.py --year 2025 --gender Female --age-group "15-16" --event "50 FR SCY"
  python main.py --year 2024 --gender Male --age-group Open --event "100 FR LCM" --output results.csv
  python main.py --batch-file queries.txt --format json
        """
    )
    
    # Search parameters
    parser.add_argument('--year', type=str, default='2025',
                       help='Competition year (default: 2025)')
    parser.add_argument('--gender', choices=['Female', 'Male', 'Mixed'], 
                       default='Female', help='Gender category')
    parser.add_argument('--age-group', type=str, default='Open',
                       help='Age group (e.g., "Open", "15-16", "13-14")')
    parser.add_argument('--event', type=str, required=True,
                       help='Swimming event (e.g., "50 FR SCY", "100 BR LCM")')
    parser.add_argument('--time-standard', type=str, default='',
                       help='Time standard filter')
    parser.add_argument('--course', choices=['SCY', 'SCM', 'LCM'], default='',
                       help='Pool course type')
    parser.add_argument('--zone', type=str, default='',
                       help='Zone filter (Central, Eastern, Southern, Western)')
    parser.add_argument('--lsc', type=str, default='',
                       help='LSC (Local Swimming Committee) filter')
    parser.add_argument('--max-results', type=int, default=100,
                       help='Maximum number of results to fetch (default: 100)')
    parser.add_argument('--exclude-foreign', action='store_true',
                       help='Exclude foreign athletes')
    parser.add_argument('--best-times-only', action='store_true',
                       help='Show best times only')
    
    # Output options
    parser.add_argument('--output', '-o', type=str, default='',
                       help='Output file path (auto-generates if not specified)')
    parser.add_argument('--format', choices=['csv', 'json'], default='csv',
                       help='Output format (default: csv)')
    
    # Batch processing
    parser.add_argument('--batch-file', type=str,
                       help='File containing multiple query configurations')
    
    # Other options
    parser.add_argument('--delay', type=float, default=1.0,
                       help='Delay between requests in seconds (default: 1.0)')
    parser.add_argument('--verbose', '-v', action='store_true',
                       help='Enable verbose logging')
    parser.add_argument('--dry-run', action='store_true',
                       help='Show what would be scraped without executing')
    
    return parser.parse_args()

def build_search_params(args) -> Dict[str, Any]:
    """Build search parameters from command line arguments"""
    params = {
        'year': args.year,
        'gender': args.gender,
        'age_group': args.age_group,
        'event': args.event,
        'max_results': args.max_results,
        'exclude_foreign': args.exclude_foreign,
        'best_times_only': args.best_times_only
    }
    
    # Add optional parameters
    if args.time_standard:
        params['time_standard'] = args.time_standard
    if args.course:
        params['course'] = args.course
    if args.zone:
        params['zone'] = args.zone
    if args.lsc:
        params['lsc'] = args.lsc
    
    return params

def process_single_query(args):
    """Process a single scraping query"""
    search_params = build_search_params(args)
    
    if args.dry_run:
        print("Dry run - would scrape with parameters:")
        for key, value in search_params.items():
            print(f"  {key}: {value}")
        return
    
    logging.info(f"Starting scrape with parameters: {search_params}")
    
    # Initialize scraper
    scraper = USASwimmingScraper(delay=args.delay)
    
    try:
        # Perform the scrape
        results = scraper.scrape_event_rankings(**search_params)
        
        if not results:
            logging.warning("No results found for the given parameters")
            return
        
        logging.info(f"Successfully scraped {len(results)} results")
        
        # Export results
        exporter = DataExporter()
        output_file = args.output or exporter.generate_filename(search_params, args.format)
        
        if args.format == 'csv':
            exporter.export_to_csv(results, output_file)
        else:
            exporter.export_to_json(results, output_file, search_params)
        
        logging.info(f"Results exported to: {output_file}")
        
    except Exception as e:
        logging.error(f"Scraping failed: {str(e)}")
        sys.exit(1)

def process_batch_queries(args):
    """Process multiple queries from a batch file"""
    try:
        with open(args.batch_file, 'r') as f:
            queries = f.read().strip().split('\n')
        
        logging.info(f"Processing {len(queries)} batch queries")
        
        for i, query in enumerate(queries, 1):
            if not query.strip() or query.startswith('#'):
                continue
            
            logging.info(f"Processing batch query {i}: {query}")
            
            # Parse query parameters (simple format: key=value pairs)
            query_params = {}
            for param in query.split():
                if '=' in param:
                    key, value = param.split('=', 1)
                    query_params[key.replace('-', '_')] = value
            
            # Override args with query parameters
            batch_args = argparse.Namespace(**vars(args))
            for key, value in query_params.items():
                setattr(batch_args, key, value)
            
            process_single_query(batch_args)
            
    except FileNotFoundError:
        logging.error(f"Batch file not found: {args.batch_file}")
        sys.exit(1)
    except Exception as e:
        logging.error(f"Error processing batch queries: {str(e)}")
        sys.exit(1)

def main():
    """Main entry point"""
    args = parse_arguments()
    setup_logging(args.verbose)
    
    logging.info("USA Swimming Data Hub Scraper started")
    
    try:
        if args.batch_file:
            process_batch_queries(args)
        else:
            process_single_query(args)
            
    except KeyboardInterrupt:
        logging.info("Scraper interrupted by user")
        sys.exit(0)
    except Exception as e:
        logging.error(f"Unexpected error: {str(e)}")
        sys.exit(1)
    
    logging.info("Scraper completed successfully")

if __name__ == '__main__':
    main()
