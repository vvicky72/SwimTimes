"""
USA Swimming Data Hub Scraper
Handles web scraping of swimming competition results
"""

import requests
import time
import logging
from bs4 import BeautifulSoup
from typing import List, Dict, Any, Optional
from urllib.parse import urljoin, urlencode
from config import Config
from utils import clean_text, parse_swim_time, validate_event

class USASwimmingScraper:
    """Main scraper class for USA Swimming data hub"""
    
    def __init__(self, delay: float = 1.0):
        self.base_url = Config.BASE_URL
        self.delay = delay
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': Config.USER_AGENT,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1'
        })
        
        self.logger = logging.getLogger(__name__)
    
    def _make_request(self, url: str, params: Optional[Dict] = None, data: Optional[Dict] = None) -> requests.Response:
        """Make HTTP request with error handling and rate limiting"""
        time.sleep(self.delay)
        
        try:
            if data:
                response = self.session.post(url, data=data, params=params, timeout=30)
            else:
                response = self.session.get(url, params=params, timeout=30)
            
            response.raise_for_status()
            return response
            
        except requests.exceptions.RequestException as e:
            self.logger.error(f"Request failed: {str(e)}")
            raise
    
    def _get_form_data(self, soup: BeautifulSoup) -> Dict[str, str]:
        """Extract form data and hidden fields from the search page"""
        form_data = {}
        
        # Find the main search form
        form = soup.find('form')
        if not form:
            raise ValueError("Could not find search form on the page")
        
        # Extract all input fields
        for input_field in form.find_all('input'):
            name = input_field.get('name')
            value = input_field.get('value', '')
            if name:
                form_data[name] = value
        
        # Extract select fields
        for select_field in form.find_all('select'):
            name = select_field.get('name')
            if name:
                # Get the first option value as default
                option = select_field.find('option')
                if option:
                    form_data[name] = option.get('value', '')
        
        return form_data
    
    def _build_search_form_data(self, **search_params) -> Dict[str, str]:
        """Build form data for the search request"""
        # Get the initial page to extract form fields
        response = self._make_request(self.base_url)
        soup = BeautifulSoup(response.content, 'html.parser')
        form_data = self._get_form_data(soup)
        
        # Map search parameters to form field names
        param_mapping = {
            'year': 'CompetitionYear',
            'gender': 'Gender',
            'age_group': 'AgeGroup',
            'event': 'Event',
            'time_standard': 'TimeStandard',
            'course': 'Course',
            'zone': 'Zone',
            'lsc': 'LSC',
            'max_results': 'MaxResults',
            'exclude_foreign': 'ExcludeForeignAthletes',
            'best_times_only': 'DisplayOptions'
        }
        
        # Update form data with search parameters
        for param_key, form_key in param_mapping.items():
            if param_key in search_params:
                value = search_params[param_key]
                
                # Handle boolean parameters
                if isinstance(value, bool):
                    form_data[form_key] = 'Yes' if value else 'No'
                else:
                    form_data[form_key] = str(value)
        
        # Validate event parameter
        if 'event' in search_params:
            if not validate_event(search_params['event']):
                raise ValueError(f"Invalid event: {search_params['event']}")
        
        return form_data
    
    def _parse_results_table(self, soup: BeautifulSoup) -> List[Dict[str, Any]]:
        """Parse the results table from the search results page"""
        results = []
        
        # Find the results table
        table = soup.find('table')
        if not table:
            self.logger.warning("No results table found on the page")
            return results
        
        # Find header row to map column names
        header_row = table.find('tr')
        if not header_row:
            return results
        
        headers = []
        for th in header_row.find_all(['th', 'td']):
            headers.append(clean_text(th.get_text()))
        
        # Parse data rows
        rows = table.find_all('tr')[1:]  # Skip header row
        
        for row in rows:
            cells = row.find_all(['td', 'th'])
            if len(cells) != len(headers):
                continue
            
            result = {}
            for i, cell in enumerate(cells):
                if i < len(headers):
                    header = headers[i]
                    value = clean_text(cell.get_text())
                    
                    # Special handling for specific columns
                    if header.lower() == 'rank':
                        try:
                            result['rank'] = int(value)
                        except ValueError:
                            result['rank'] = value
                    elif header.lower() == 'swim time':
                        result['swim_time'] = value
                        result['swim_time_seconds'] = parse_swim_time(value)
                    elif header.lower() == 'age':
                        try:
                            result['age'] = int(value)
                        except ValueError:
                            result['age'] = value
                    elif header.lower() == 'foreign':
                        result['is_foreign'] = value.lower() == 'yes'
                    else:
                        # Convert header to snake_case
                        key = header.lower().replace(' ', '_').replace('-', '_')
                        result[key] = value
            
            if result:
                results.append(result)
        
        return results
    
    def _get_pagination_urls(self, soup: BeautifulSoup) -> List[str]:
        """Extract pagination URLs from the results page"""
        pagination_urls = []
        
        # Look for pagination links
        pagination_elements = soup.find_all('a', href=True)
        for element in pagination_elements:
            href = element.get('href', '')
            text = clean_text(element.get_text())
            
            # Check if this is a pagination link
            if any(keyword in text.lower() for keyword in ['next', 'page', '>']):
                full_url = urljoin(self.base_url, href)
                pagination_urls.append(full_url)
        
        return pagination_urls
    
    def scrape_event_rankings(self, **search_params) -> List[Dict[str, Any]]:
        """
        Scrape event rankings based on search parameters
        
        Args:
            **search_params: Search parameters including year, gender, age_group, event, etc.
        
        Returns:
            List of dictionaries containing swimmer data
        """
        self.logger.info(f"Starting scrape for event rankings: {search_params}")
        
        all_results = []
        max_results = search_params.get('max_results', 100)
        
        try:
            # Build form data for the search
            form_data = self._build_search_form_data(**search_params)
            
            # Submit the search form
            response = self._make_request(self.base_url, data=form_data)
            soup = BeautifulSoup(response.content, 'html.parser')
            
            # Parse results from the first page
            page_results = self._parse_results_table(soup)
            all_results.extend(page_results)
            
            self.logger.info(f"Found {len(page_results)} results on first page")
            
            # Handle pagination if we need more results
            if len(all_results) < max_results:
                pagination_urls = self._get_pagination_urls(soup)
                
                for page_url in pagination_urls:
                    if len(all_results) >= max_results:
                        break
                    
                    self.logger.info(f"Fetching additional page: {page_url}")
                    
                    try:
                        response = self._make_request(page_url)
                        soup = BeautifulSoup(response.content, 'html.parser')
                        
                        page_results = self._parse_results_table(soup)
                        all_results.extend(page_results)
                        
                        self.logger.info(f"Found {len(page_results)} additional results")
                        
                    except Exception as e:
                        self.logger.warning(f"Failed to fetch page {page_url}: {str(e)}")
                        continue
            
            # Limit results to max_results
            if len(all_results) > max_results:
                all_results = all_results[:max_results]
            
            self.logger.info(f"Total results scraped: {len(all_results)}")
            
        except Exception as e:
            self.logger.error(f"Scraping failed: {str(e)}")
            raise
        
        return all_results
    
    def get_available_events(self) -> List[str]:
        """Get list of available events from the search form"""
        try:
            response = self._make_request(self.base_url)
            soup = BeautifulSoup(response.content, 'html.parser')
            
            events = []
            event_select = soup.find('select', {'name': 'Event'})
            if event_select:
                for option in event_select.find_all('option'):
                    value = option.get('value', '').strip()
                    if value:
                        events.append(value)
            
            return events
            
        except Exception as e:
            self.logger.error(f"Failed to get available events: {str(e)}")
            return []
    
    def get_available_years(self) -> List[str]:
        """Get list of available competition years"""
        try:
            response = self._make_request(self.base_url)
            soup = BeautifulSoup(response.content, 'html.parser')
            
            years = []
            year_select = soup.find('select', {'name': 'CompetitionYear'})
            if year_select:
                for option in year_select.find_all('option'):
                    value = option.get('value', '').strip()
                    if value:
                        years.append(value)
            
            return years
            
        except Exception as e:
            self.logger.error(f"Failed to get available years: {str(e)}")
            return []
