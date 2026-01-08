// src/scripts/create-upload-dirs.ts
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';

const baseUploadPath = join(process.cwd(), 'uploads');
const directories = ['resumes', 'documents', 'images', 'general'];

directories.forEach(dir => {
  const dirPath = join(baseUploadPath, dir);
  if (!existsSync(dirPath)) {
    mkdirSync(dirPath, { recursive: true });
    console.log(`Created directory: ${dirPath}`);
  }
});

console.log('Upload directories created successfully!');