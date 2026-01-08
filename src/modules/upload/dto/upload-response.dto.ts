// src/modules/upload/dto/upload-response.dto.ts
import { Field, ObjectType, Int } from '@nestjs/graphql';

@ObjectType()
export class UploadResponseDto {
  @Field(() => String, { nullable: true })
  url?: string;

  @Field(() => String, { nullable: true })
  fileName?: string;

  @Field(() => Int, { nullable: true })
  fileSize?: number;

  @Field(() => String, { nullable: true })
  mimeType?: string;

  @Field(() => String, { nullable: true })
  originalName?: string;

  @Field(() => String, { nullable: true })
  uploadPath?: string;
}

@ObjectType()
export class DeleteResponseDto {
  @Field(() => Boolean, { nullable: true })
  success?: boolean;

  @Field(() => String, { nullable: true })
  message?: string;
}