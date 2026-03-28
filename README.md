# Doc Crawler

A simple BFS web crawler that converts documentation websites into markdown files for LLM consumption.

## Features

- **BFS Traversal**: Crawls pages breadth-first up to N levels deep
- **Smart Content Extraction**: Automatically finds main content areas (main, article, .content, etc.)
- **Domain Filtering**: Stays within the same domain by default
- **Rate Limiting**: Respects servers with configurable delays
- **Markdown Conversion**: Converts HTML to clean markdown using Turndown
- **Metadata Headers**: Each file includes URL, title, and crawl timestamp

## Installation

```bash
cd doc-crawler
npm install
```

## Usage

### Command Line

```bash
node crawler.js <url> [depth] [maxPages]
```

**Examples:**

```bash
# Crawl 1 level deep, max 50 pages
node crawler.js https://tailwindcss.com/docs 1 50

# Crawl 2 levels deep, max 100 pages
node crawler.js https://docs.python.org 2 100

# Quick test - just 5 pages
node crawler.js https://example.com/docs 1 5
```

### Programmatic Usage

```javascript
import DocCrawler from './crawler.js';

const crawler = new DocCrawler({
  maxDepth: 2,        // How many levels deep to crawl
  maxPages: 100,      // Maximum pages to fetch
  delay: 1000,        // ms between requests (be nice to servers!)
  sameDomainOnly: true, // Only crawl same domain
  outputDir: './output' // Where to save markdown files
});

const results = await crawler.crawl('https://example.com/docs');
console.log(`Crawled ${results.length} pages`);
```

## Options

| Option | Default | Description |
|--------|---------|-------------|
| `maxDepth` | 1 | BFS depth levels to crawl |
| `maxPages` | 100 | Maximum pages to fetch |
| `delay` | 1000 | Milliseconds between requests |
| `sameDomainOnly` | true | Only follow same-domain links |
| `outputDir` | './output' | Output directory for markdown files |

## Output

Each crawled page is saved as a markdown file with:
- **Filename**: Based on URL path (e.g., `/docs/colors` → `docs-colors.md`)
- **Metadata header**: Title, URL, crawl timestamp
- **Clean content**: Main content area extracted, navigation removed

## How It Works

1. **BFS Queue**: Starts with initial URL, tracks depth
2. **Fetch**: Downloads HTML with polite User-Agent
3. **Parse**: Uses Cheerio to extract links and content
4. **Filter**: Removes nav/footer/sidebar elements
5. **Convert**: HTML → Markdown via Turndown
6. **Save**: Writes to disk with metadata

## Tips

- **Start small**: Test with `maxPages: 5` first
- **Respect rate limits**: Keep `delay` at 1000ms or higher
- **Check robots.txt**: Be mindful of website crawling policies
- **Disk space**: Large docs sites can generate 100s of MB
