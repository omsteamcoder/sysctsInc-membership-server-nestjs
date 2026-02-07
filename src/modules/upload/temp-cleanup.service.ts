// Create a new file: src/modules/upload/temp-cleanup.service.ts

import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Cron } from '@nestjs/schedule';

@Injectable()
export class TempCleanupService {
  private readonly logger = new Logger(TempCleanupService.name);
  private readonly tempBasePath = path.join(process.cwd(), 'uploads/tour/packages/temp');

  // Run cleanup every 6 hours
  @Cron('0 */6 * * *')
  async cleanupOldTempFiles() {
    try {
      const tempDirs = await fs.readdir(this.tempBasePath);
      
      for (const dir of tempDirs) {
        const dirPath = path.join(this.tempBasePath, dir);
        const stats = await fs.stat(dirPath);
        const ageInHours = (Date.now() - stats.mtimeMs) / (1000 * 60 * 60);
        
        // Delete directories older than 24 hours
        if (ageInHours > 24) {
          await fs.rm(dirPath, { recursive: true, force: true });
          this.logger.log(`Cleaned up old temp directory: ${dir}`);
        }
      }
    } catch (error) {
      this.logger.error('Error during temp cleanup:', error);
    }
  }

  // Manual cleanup method
  async cleanupSpecificTempDir(tempDir: string) {
    try {
      const dirPath = path.join(this.tempBasePath, tempDir);
      await fs.rm(dirPath, { recursive: true, force: true });
      this.logger.log(`Cleaned up temp directory: ${tempDir}`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to cleanup ${tempDir}:`, error);
      return false;
    }
  }
}