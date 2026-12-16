import fs from 'node:fs';
import puppeteer, { type Browser, type Page } from 'puppeteer';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

function resolveBrowserExecutable(): string | undefined {
  if (env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(env.PUPPETEER_EXECUTABLE_PATH)) {
    return env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

export class BoundedPdfQueue {
  private browserPromise: Promise<Browser> | null = null;
  private activeCount = 0;
  private readonly waiters: Array<() => void> = [];
  private renderCount = 0;
  private readonly maxConcurrent: number;
  private readonly timeoutMs: number;
  private readonly recycleAfterRenders = 50;

  constructor(maxConcurrent = env.PDF_RENDER_CONCURRENCY, timeoutMs = env.PDF_RENDER_TIMEOUT_MS) {
    this.maxConcurrent = Math.max(1, Math.min(2, maxConcurrent));
    this.timeoutMs = timeoutMs;
  }

  private async acquireSlot(): Promise<void> {
    if (this.activeCount < this.maxConcurrent) {
      this.activeCount += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waiters.push(() => {
        this.activeCount += 1;
        resolve();
      });
    });
  }

  private releaseSlot(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    const next = this.waiters.shift();
    if (next) {
      next();
    }
  }

  private async getBrowser(): Promise<Browser> {
    if (this.browserPromise) {
      try {
        const existing = await this.browserPromise;
        if (existing.connected) {
          return existing;
        }
      } catch {
        this.browserPromise = null;
      }
    }

    const executablePath = resolveBrowserExecutable();
    this.browserPromise = puppeteer
      .launch({
        headless: true,
        ...(executablePath ? { executablePath } : {}),
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
        ],
      })
      .then((browser) => {
        browser.on('disconnected', () => {
          logger.warn('Puppeteer browser disconnected; will respawn on next render');
          this.browserPromise = null;
        });
        return browser;
      })
      .catch((err) => {
        this.browserPromise = null;
        throw err;
      });

    return this.browserPromise;
  }

  public async runInPage<T>(task: (page: Page) => Promise<T>): Promise<T> {
    await this.acquireSlot();
    let page: Page | null = null;

    try {
      const browser = await this.getBrowser();
      page = await browser.newPage();

      const result = await Promise.race([
        task(page),
        new Promise<never>((_resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error(`PDF render timed out after ${this.timeoutMs}ms`));
          }, this.timeoutMs);
          timer.unref?.();
        }),
      ]);

      this.renderCount += 1;
      return result;
    } catch (err) {
      logger.error({ err }, 'Puppeteer render job failed');
      // If browser hung or crashed, recycle cleanly on next job
      if (err instanceof Error && err.message.includes('timed out')) {
        await this.closeBrowser();
      }
      throw err;
    } finally {
      if (page) {
        try {
          if (!page.isClosed()) {
            await page.close();
          }
        } catch {
          // Ignore close error on disconnected page
        }
      }

      if (this.renderCount >= this.recycleAfterRenders && this.activeCount <= 1) {
        this.renderCount = 0;
        await this.closeBrowser();
      }

      this.releaseSlot();
    }
  }

  public async closeBrowser(): Promise<void> {
    if (!this.browserPromise) return;
    const pending = this.browserPromise;
    this.browserPromise = null;
    try {
      const browser = await pending;
      await browser.close();
    } catch {
      // Ignore already-closed browser
    }
  }
}

export const pdfRenderQueue = new BoundedPdfQueue();
