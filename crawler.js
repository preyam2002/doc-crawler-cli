import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import TurndownService from 'turndown';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

class DocCrawler {
  constructor(options = {}) {
    this.maxDepth = options.maxDepth || 1;
    this.maxPages = options.maxPages || 100;
    this.delay = options.delay || 1000; // ms between requests
    this.sameDomainOnly = options.sameDomainOnly !== false;
    this.outputDir = options.outputDir || './output';
    this.visited = new Set();
    this.queue = [];
    this.turndownService = new TurndownService({
      headingStyle: 'atx',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced'
    });
    
    // Configure turndown for better output
    this.turndownService.addRule('preserveLineBreaks', {
      filter: 'br',
      replacement: () => '\n'
    });
  }

  normalizeUrl(url, baseUrl) {
    try {
      const parsed = new URL(url, baseUrl);
      // Remove hash and query params for deduplication
      parsed.hash = '';
      return parsed.toString();
    } catch {
      return null;
    }
  }

  getDomain(url) {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }

  async fetchPage(url) {
    try {
      console.log(`Fetching: ${url}`);
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; DocCrawler/1.0)'
        }
      });
      
      if (!response.ok) {
        console.warn(`HTTP ${response.status} for ${url}`);
        return null;
      }
      
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) {
        console.warn(`Skipping non-HTML content: ${url}`);
        return null;
      }
      
      return await response.text();
    } catch (error) {
      console.error(`Error fetching ${url}:`, error.message);
      return null;
    }
  }

  extractLinks(html, baseUrl) {
    const $ = cheerio.load(html);
    const links = new Set();
    const baseDomain = this.getDomain(baseUrl);
    
    $('a[href]').each((_, element) => {
      const href = $(element).attr('href');
      const normalized = this.normalizeUrl(href, baseUrl);
      
      if (!normalized) return;
      
      // Skip anchors, mailto, tel, javascript
      if (normalized.startsWith('mailto:') || 
          normalized.startsWith('tel:') || 
          normalized.startsWith('javascript:')) {
        return;
      }
      
      // Same domain check
      if (this.sameDomainOnly) {
        const linkDomain = this.getDomain(normalized);
        if (linkDomain !== baseDomain) return;
      }
      
      links.add(normalized);
    });
    
    return Array.from(links);
  }

  htmlToMarkdown(html, url) {
    const $ = cheerio.load(html);
    
    // Try to find main content area (common selectors)
    const mainSelectors = [
      'main',
      'article',
      '[role="main"]',
      '.content',
      '.documentation',
      '.docs-content',
      '#content',
      '#main-content',
      '.markdown-body'
    ];
    
    let content = null;
    for (const selector of mainSelectors) {
      content = $(selector).first();
      if (content.length) break;
    }
    
    // Fallback to body if no main content found
    if (!content || !content.length) {
      content = $('body');
    }
    
    // Remove navigation, footer, sidebar elements
    content.find('nav, footer, aside, header, .sidebar, .navigation, .menu, .toc').remove();
    
    // Get title
    const title = $('title').text() || $('h1').first().text() || 'Untitled';
    
    // Convert to markdown
    let markdown = this.turndownService.turndown(content.html() || '');
    
    // Add metadata header
    const header = `---\ntitle: ${title}\nurl: ${url}\ncrawled: ${new Date().toISOString()}\n---\n\n`;
    
    return header + markdown;
  }

  sanitizeFilename(url) {
    try {
      const parsed = new URL(url);
      let pathname = parsed.pathname.replace(/^\//, '').replace(/\/$/, '');
      if (!pathname) pathname = 'index';
      
      // Replace path separators with dashes
      pathname = pathname.replace(/\//g, '-');
      
      // Remove invalid characters
      pathname = pathname.replace(/[^a-zA-Z0-9-_]/g, '_');
      
      return `${pathname}.md`;
    } catch {
      return `page_${Date.now()}.md`;
    }
  }

  async saveMarkdown(url, markdown) {
    if (!existsSync(this.outputDir)) {
      mkdirSync(this.outputDir, { recursive: true });
    }
    
    const filename = this.sanitizeFilename(url);
    const filepath = join(this.outputDir, filename);
    
    writeFileSync(filepath, markdown, 'utf8');
    console.log(`Saved: ${filepath}`);
    return filepath;
  }

  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async crawl(startUrl) {
    console.log(`\nStarting crawl from: ${startUrl}`);
    console.log(`Max depth: ${this.maxDepth}, Max pages: ${this.maxPages}\n`);
    
    // Initialize queue with start URL
    this.queue.push({ url: startUrl, depth: 0 });
    this.visited.add(this.normalizeUrl(startUrl, startUrl));
    
    const results = [];
    
    while (this.queue.length > 0 && results.length < this.maxPages) {
      const { url, depth } = this.queue.shift();
      
      // Fetch page
      const html = await this.fetchPage(url);
      if (!html) continue;
      
      // Convert to markdown
      const markdown = this.htmlToMarkdown(html, url);
      
      // Save to file
      const filepath = await this.saveMarkdown(url, markdown);
      results.push({ url, depth, filepath });
      
      // Extract links if we haven't reached max depth
      if (depth < this.maxDepth) {
        const links = this.extractLinks(html, url);
        
        for (const link of links) {
          if (!this.visited.has(link)) {
            this.visited.add(link);
            this.queue.push({ url: link, depth: depth + 1 });
          }
        }
      }
      
      // Respect rate limiting
      if (this.queue.length > 0) {
        await this.sleep(this.delay);
      }
    }
    
    console.log(`\n✅ Crawl complete!`);
    console.log(`Pages crawled: ${results.length}`);
    console.log(`Output directory: ${this.outputDir}`);
    
    return results;
  }
}

// CLI usage
if (process.argv[2]) {
  const url = process.argv[2];
  const depth = parseInt(process.argv[3]) || 1;
  const maxPages = parseInt(process.argv[4]) || 50;
  
  const crawler = new DocCrawler({
    maxDepth: depth,
    maxPages: maxPages,
    delay: 1000,
    outputDir: './output'
  });
  
  crawler.crawl(url).catch(console.error);
} else {
  console.log(`
Usage: node crawler.js <url> [depth] [maxPages]

Examples:
  node crawler.js https://tailwindcss.com/docs 1 50
  node crawler.js https://example.com/docs 2 100

Parameters:
  url       - Starting URL to crawl
  depth     - BFS depth levels (default: 1)
  maxPages  - Maximum pages to crawl (default: 50)
`);
}

export default DocCrawler;
