"""
Data Export Module
Handles exporting scraped data to various formats
"""

import csv
import json
import os
from datetime import datetime
from typing import List, Dict, Any
import logging

class DataExporter:
    """Handles data export to CSV and JSON formats"""
    
    def __init__(self):
        self.logger = logging.getLogger(__name__)
    
    def generate_filename(self, search_params: Dict[str, Any], format: str) -> str:
        """Generate a filename based on search parameters and format"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        
        # Create a descriptive filename
        parts = []
        if 'year' in search_params:
            parts.append(f"year_{search_params['year']}")
        if 'gender' in search_params:
            parts.append(f"gender_{search_params['gender'].lower()}")
        if 'age_group' in search_params:
            parts.append(f"age_{search_params['age_group'].replace(' ', '').replace('-', '_')}")
        if 'event' in search_params:
            event = search_params['event'].replace(' ', '_').replace('/', '_')
            parts.append(f"event_{event}")
        
        filename_base = "_".join(parts) if parts else "usa_swimming_results"
        filename = f"{filename_base}_{timestamp}.{format}"
        
        return filename
    
    def export_to_csv(self, results: List[Dict[str, Any]], filename: str) -> None:
        """Export results to CSV format"""
        if not results:
            self.logger.warning("No results to export")
            return
        
        try:
            # Get all unique field names from all results
            fieldnames = set()
            for result in results:
                fieldnames.update(result.keys())
            
            fieldnames = sorted(list(fieldnames))
            
            # Ensure important fields are first
            priority_fields = ['rank', 'swim_time', 'name', 'age', 'event', 'lsc', 'team', 'meet']
            ordered_fields = []
            
            for field in priority_fields:
                if field in fieldnames:
                    ordered_fields.append(field)
                    fieldnames.remove(field)
            
            # Add remaining fields
            ordered_fields.extend(fieldnames)
            
            with open(filename, 'w', newline='', encoding='utf-8') as csvfile:
                writer = csv.DictWriter(csvfile, fieldnames=ordered_fields)
                writer.writeheader()
                
                for result in results:
                    # Handle missing fields
                    row = {}
                    for field in ordered_fields:
                        row[field] = result.get(field, '')
                    writer.writerow(row)
            
            self.logger.info(f"Successfully exported {len(results)} results to {filename}")
            
        except Exception as e:
            self.logger.error(f"Failed to export to CSV: {str(e)}")
            raise
    
    def export_to_json(self, results: List[Dict[str, Any]], filename: str, 
                      search_params: Dict[str, Any] = None) -> None:
        """Export results to JSON format"""
        if not results:
            self.logger.warning("No results to export")
            return
        
        try:
            export_data = {
                'metadata': {
                    'export_timestamp': datetime.now().isoformat(),
                    'total_results': len(results),
                    'search_parameters': search_params or {}
                },
                'results': results
            }
            
            with open(filename, 'w', encoding='utf-8') as jsonfile:
                json.dump(export_data, jsonfile, indent=2, ensure_ascii=False)
            
            self.logger.info(f"Successfully exported {len(results)} results to {filename}")
            
        except Exception as e:
            self.logger.error(f"Failed to export to JSON: {str(e)}")
            raise
    
    def export_summary(self, results: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Generate a summary of the exported data"""
        if not results:
            return {'total_results': 0}
        
        summary = {
            'total_results': len(results),
            'unique_swimmers': len(set(r.get('name', '') for r in results if r.get('name'))),
            'unique_teams': len(set(r.get('team', '') for r in results if r.get('team'))),
            'unique_lscs': len(set(r.get('lsc', '') for r in results if r.get('lsc'))),
            'age_range': {
                'min': min((r.get('age', 0) for r in results if isinstance(r.get('age'), int)), default=0),
                'max': max((r.get('age', 0) for r in results if isinstance(r.get('age'), int)), default=0)
            }
        }
        
        # Add time statistics if available
        times = []
        for result in results:
            if 'swim_time_seconds' in result and isinstance(result['swim_time_seconds'], (int, float)):
                times.append(result['swim_time_seconds'])
        
        if times:
            summary['time_statistics'] = {
                'fastest_time_seconds': min(times),
                'slowest_time_seconds': max(times),
                'average_time_seconds': sum(times) / len(times)
            }
        
        return summary
    
    def create_export_directory(self, base_dir: str = "exports") -> str:
        """Create export directory if it doesn't exist"""
        if not os.path.exists(base_dir):
            os.makedirs(base_dir)
            self.logger.info(f"Created export directory: {base_dir}")
        return base_dir
