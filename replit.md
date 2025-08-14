# USA Swimming Data Scraper & Analysis Platform

## Overview

This is a full-stack web application that combines a Python-based USA Swimming data scraper with a modern React frontend. The system scrapes swimming competition results from the USA Swimming Data Hub, stores them in a PostgreSQL database, and provides a web interface for data analysis and visualization. The backend includes comprehensive data export capabilities and a RESTful API, while the frontend offers an intuitive interface built with React, TypeScript, and shadcn/ui components.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript and Vite for fast development and building
- **UI Components**: shadcn/ui component library with Radix UI primitives for accessibility
- **Styling**: Tailwind CSS with custom design tokens and CSS variables for theming
- **State Management**: React Query (TanStack Query) for server state management and caching
- **Routing**: Wouter for lightweight client-side routing
- **Form Handling**: React Hook Form with Zod validation resolvers

### Backend Architecture
- **Runtime**: Node.js with Express.js framework
- **Language**: TypeScript with ESM modules
- **API Design**: RESTful API structure with centralized route registration
- **Data Layer**: In-memory storage interface with plans for database integration
- **Development**: Hot reload with Vite integration and custom error overlays

### Database & ORM
- **Database**: PostgreSQL with Neon serverless hosting
- **ORM**: Drizzle ORM for type-safe database operations
- **Migrations**: Drizzle Kit for schema management and migrations
- **Schema**: Centralized schema definitions with Zod validation

### Python Scraping System
- **Web Scraping**: Python-based scraper using requests and BeautifulSoup for USA Swimming Data Hub
- **Data Processing**: Comprehensive data cleaning and validation utilities
- **Export Formats**: CSV and JSON export capabilities with timestamped filenames
- **Configuration**: Centralized configuration system for scraping parameters and rate limiting
- **CLI Interface**: Command-line interface with argparse for flexible data extraction

### Development & Build Tools
- **Build System**: Vite for frontend bundling with esbuild for backend compilation
- **TypeScript**: Strict type checking across frontend, backend, and shared modules
- **Path Mapping**: Configured aliases for clean import statements
- **Hot Reload**: Development server with file watching and automatic restarts

### External Dependencies
- **Neon Database**: Serverless PostgreSQL hosting for production scalability
- **Replit Platform**: Development environment with integrated hosting and deployment
- **USA Swimming Data Hub**: Primary data source for swimming competition results
- **Radix UI**: Headless UI components for accessibility and customization
- **Tailwind CSS**: Utility-first CSS framework for rapid UI development