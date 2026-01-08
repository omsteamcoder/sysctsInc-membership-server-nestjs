// src/modules/blogs/blog-upload.interceptor.ts
import { FileUploadInterceptor } from '../../common/file-upload.interceptor';

export const BlogImageInterceptor = FileUploadInterceptor('image', 'uploads/blogs');